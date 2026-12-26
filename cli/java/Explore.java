import com.fujitsu.vdmj.Settings;
import com.fujitsu.vdmj.ast.modules.ASTModuleList;
import com.fujitsu.vdmj.lex.*;
import com.fujitsu.vdmj.syntax.ModuleReader;
import com.fujitsu.vdmj.syntax.ExpressionReader;
import com.fujitsu.vdmj.tc.expressions.TCExpression;
import com.fujitsu.vdmj.tc.expressions.*;
import com.fujitsu.vdmj.tc.expressions.visitors.TCLeafExpressionVisitor;
import com.fujitsu.vdmj.tc.statements.*;
import com.fujitsu.vdmj.tc.statements.visitors.TCLeafStatementVisitor;
import com.fujitsu.vdmj.tc.definitions.visitors.TCLeafDefinitionVisitor;
import com.fujitsu.vdmj.tc.patterns.visitors.*;
import com.fujitsu.vdmj.tc.types.visitors.TCLeafTypeVisitor;
import com.fujitsu.vdmj.tc.TCVisitorSet;
import com.fujitsu.vdmj.in.definitions.INExplicitFunctionDefinition;
import quickcheck.visitors.FixedRangeCreator;
import com.fujitsu.vdmj.in.INVisitorSet;
import com.fujitsu.vdmj.in.expressions.*;
import com.fujitsu.vdmj.in.expressions.visitors.INExpressionVisitor;
import com.fujitsu.vdmj.in.expressions.visitors.INLeafExpressionVisitor;
import com.fujitsu.vdmj.in.patterns.*;
import com.fujitsu.vdmj.ast.lex.LexToken;
import com.fujitsu.vdmj.mapper.ClassMapper;
import com.fujitsu.vdmj.tc.TCNode;
import com.fujitsu.vdmj.tc.modules.*;
import com.fujitsu.vdmj.tc.definitions.*;
import com.fujitsu.vdmj.tc.patterns.*;
import com.fujitsu.vdmj.tc.types.*;
import com.fujitsu.vdmj.tc.lex.TCNameToken;
import com.fujitsu.vdmj.typechecker.*;
import com.fujitsu.vdmj.po.PONode;
import com.fujitsu.vdmj.po.modules.POModuleList;
import com.fujitsu.vdmj.in.INNode;
import com.fujitsu.vdmj.pog.*;
import com.fujitsu.vdmj.debug.ConsoleExecTimer;
import quickcheck.QuickCheck;
import quickcheck.commands.QCConsole;
import quickcheck.strategies.StrategyResults;
import com.fujitsu.vdmj.in.modules.INModuleList;
import com.fujitsu.vdmj.runtime.*;
import com.fujitsu.vdmj.messages.*;
import com.fujitsu.vdmj.values.*;
import java.io.*;
import java.math.BigInteger;
import java.util.*;
import java.util.function.Function;

final class Explore extends Vdm {
  static boolean invariantsAssumed=false;
  static long timeoutMillis=0;
  static String samplesFile=null;
  static void reset() {
    invariantsAssumed=false; timeoutMillis=0; samplesFile=null; looseOnly=false; looseDeadlineNs=0; lexedFiles.clear();
  }
  static final int HITS=4_096;
  static final class Tuples {
    final int[] sizes, odometer, drawn; final int[][] bags; final BigInteger space; final long limit; final boolean whole; final Random random;
    final Set<List<Integer>> seen=new HashSet<>(); final List<int[]> hits=new ArrayList<>();
    long count=0, attempts=0;
    Tuples(int[] sizes,long limit,Random random) {
      this.sizes=sizes; this.limit=limit; this.random=random;
      odometer=new int[sizes.length]; drawn=new int[sizes.length]; bags=new int[sizes.length][];
      BigInteger product=BigInteger.ONE;
      for(int size:sizes) product=product.multiply(BigInteger.valueOf(size));
      space=product; whole=product.compareTo(BigInteger.valueOf(limit))<=0;
    }
    int[] next() {
      if(whole) {
        if(BigInteger.valueOf(count).compareTo(space)>=0) return null;
        if(count++>0) for(int i=sizes.length-1;i>=0;i--) { if(++odometer[i]<sizes[i]) break; odometer[i]=0; }
        return odometer.clone();
      }
      while(count<limit && attempts<4*limit) {
        attempts++;
        List<Integer> tuple=new ArrayList<>(sizes.length);
        if(!hits.isEmpty() && (attempts&1)==0) {
          for(int index:hits.get(random.nextInt(hits.size()))) tuple.add(index);
          int varied=random.nextInt(sizes.length);
          tuple.set(varied,random.nextInt(sizes[varied]));
        }
        else for(int i=0;i<sizes.length;i++) tuple.add(draw(i));
        if(seen.add(tuple)) { count++; return tuple.stream().mapToInt(Integer::intValue).toArray(); }
      }
      return null;
    }
    void hit(int[] tuple) { if(hits.size()<HITS) hits.add(tuple); }
    int draw(int i) {
      if(bags[i]==null) { bags[i]=new int[sizes[i]]; for(int k=0;k<sizes[i];k++) bags[i][k]=k; drawn[i]=sizes[i]; }
      if(drawn[i]==sizes[i]) {
        for(int k=sizes[i]-1;k>0;k--) { int j=random.nextInt(k+1), held=bags[i][k]; bags[i][k]=bags[i][j]; bags[i][j]=held; }
        drawn[i]=0;
      }
      return bags[i][drawn[i]++];
    }
  }
  static boolean hasParameterType(TCType t,Set<TCType> seen) {
    if(t==null || !seen.add(t)) return false;
    if(t instanceof TCParameterType) return true;
    if(t instanceof TCBracketType b) return hasParameterType(b.type,seen);
    if(t instanceof TCNamedType n) return hasParameterType(n.type,seen);
    if(t instanceof TCOptionalType o) return hasParameterType(o.type,seen);
    if(t instanceof TCSetType s) return hasParameterType(s.setof,seen);
    if(t instanceof TCSeqType s) return hasParameterType(s.seqof,seen);
    if(t instanceof TCMapType m) return hasParameterType(m.from,seen) || hasParameterType(m.to,seen);
    if(t instanceof TCProductType p) return p.types.stream().anyMatch(x->hasParameterType(x,seen));
    if(t instanceof TCUnionType u) return u.types.stream().anyMatch(x->hasParameterType(x,seen));
    if(t instanceof TCRecordType r) return r.fields.stream().anyMatch(f->hasParameterType(f.type,seen));
    if(t instanceof TCFunctionType f) return f.parameters.stream().anyMatch(x->hasParameterType(x,seen)) || hasParameterType(f.result,seen);
    if(t instanceof TCOperationType o) return o.parameters.stream().anyMatch(x->hasParameterType(x,seen)) || hasParameterType(o.result,seen);
    return false;
  }
  static final Map<String, J> SAMPLE_MEM_CACHE = new HashMap<>();
  static RawJson sampleDiskGet(String dir, String key) {
    if (dir == null) return null;
    java.nio.file.Path path = java.nio.file.Path.of(dir, "vdmsmp-" + key + ".json");
    if (!java.nio.file.Files.exists(path)) return null;
    try {
      return new RawJson(java.nio.file.Files.readString(path, java.nio.charset.StandardCharsets.UTF_8));
    } catch (Exception ignored) {
      return null;
    }
  }
  static void sampleDiskPut(String dir, String key, RawJson raw) {
    if (dir == null) return;
    try {
      java.nio.file.Path root = java.nio.file.Path.of(dir);
      java.nio.file.Files.createDirectories(root);
      java.nio.file.Path tmp = root.resolve(".vdmsmp-" + key + "." + ProcessHandle.current().pid() + "." + System.nanoTime() + ".tmp");
      java.nio.file.Files.writeString(tmp, raw.raw(), java.nio.charset.StandardCharsets.UTF_8);
      try {
        java.nio.file.Files.move(tmp, root.resolve("vdmsmp-" + key + ".json"), java.nio.file.StandardCopyOption.ATOMIC_MOVE, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
      } catch (Exception ignored) {
        java.nio.file.Files.deleteIfExists(tmp);
      }
    } catch (Exception ignored) {
    }
  }
  static Map<String, String> computeModuleReachHashes(TCModuleList tc) throws Exception {
    Map<String, TCModule> byName = new HashMap<>();
    Map<String, String> selfHash = new HashMap<>();
    for (TCModule m : tc) {
      String mn = m.name.getName();
      byName.put(mn, m);
      List<String> defs = new ArrayList<>();
      for (TCDefinition d : m.defs) defs.add(d.getClass().getName() + "\0" + d.toString());
      Collections.sort(defs);
      StringBuilder sb = new StringBuilder();
      sb.append("mod-v1\0").append(mn).append('\0')
        .append(m.imports == null ? "" : m.imports.toString()).append('\0')
        .append(m.exports == null ? "" : m.exports.toString()).append('\0');
      for (String ds : defs) sb.append(ds).append('\0');
      selfHash.put(mn, sha256Hex(sb.toString()));
    }
    Map<String, String> out = new HashMap<>();
    for (TCModule m : tc) {
      String mn = m.name.getName();
      Set<String> reach = new TreeSet<>();
      Deque<String> stack = new ArrayDeque<>();
      stack.push(mn);
      while (!stack.isEmpty()) {
        String cur = stack.pop();
        if (!reach.add(cur)) continue;
        TCModule cm = byName.get(cur);
        if (cm != null && cm.imports != null) {
          for (var from : cm.imports.imports) stack.push(from.name.getName());
        }
      }
      StringBuilder sb = new StringBuilder();
      for (String r : reach) sb.append(r).append(':').append(selfHash.getOrDefault(r, "")).append('\0');
      out.put(mn, sha256Hex(sb.toString()));
    }
    return out;
  }
  static J samples(TCModuleList tc,CompiledUnit unit,String cacheDir) throws Exception {
    if(checkModules!=null && checkModules.isEmpty()) return new Arr(List.of());
    ModuleInterpreter it=interpreter(tc,executable(tc));
    Map<String,String> hashes=Map.of();
    if(cacheDir!=null) {
      hashes=unit!=null && unit.reachHashes!=null?unit.reachHashes:computeModuleReachHashes(tc);
      if(unit!=null) unit.reachHashes=hashes;
    }
    List<J> out=new ArrayList<>();
    for(TCModule m:tc) if(inSlice(m.name.getName())) for(TCDefinition d:m.defs) {
      Map<TCExplicitFunctionDefinition,Boolean> predicates=new LinkedHashMap<>();
      switch(d) {
        case TCTypeDefinition z -> predicates.put(z.invdef,true);
        case TCStateDefinition z -> predicates.put(z.invdef,true);
        case TCImplicitOperationDefinition z -> { predicates.put(z.predef,false); predicates.put(z.postdef,false); }
        case TCExplicitOperationDefinition z -> { predicates.put(z.predef,false); predicates.put(z.postdef,false); }
        case TCImplicitFunctionDefinition z -> { predicates.put(z.predef,false); predicates.put(z.postdef,false); }
        case TCExplicitFunctionDefinition z -> { predicates.put(z.predef,false); predicates.put(z.postdef,false); }
        default -> {}
      }
      for(var e:predicates.entrySet()) {
        TCExplicitFunctionDefinition predicate=e.getKey();
        if(predicate==null || (predicate.typeParams!=null && !predicate.typeParams.isEmpty())) continue;
        out.add(put(put(put(obj(),"module",s(m.name.getName())),"name",s(predicate.name.getName())),"sample",sample(predicate,it,e.getValue(),cacheDir,hashes.get(m.name.getName()))));
      }
    }
    return new Arr(out);
  }
  static J sample(TCExplicitFunctionDefinition predicate,ModuleInterpreter interpreter,boolean invariant,String cacheDir,String moduleHash) throws Exception {
    String sampleKey=moduleHash==null?null:sha256Hex("smp-v2\0"+moduleHash+"\0"+predicate.name.getModule()+"\0"+predicate.name.getName()+"\0"+invariant+"\0"+predicate.toString());
    if(sampleKey!=null) {
      J hit=SAMPLE_MEM_CACHE.get(sampleKey);
      if(hit!=null) return hit;
      RawJson disk=sampleDiskGet(cacheDir,sampleKey);
      if(disk!=null) {
        if(SAMPLE_MEM_CACHE.size()>=8192) SAMPLE_MEM_CACHE.clear();
        SAMPLE_MEM_CACHE.put(sampleKey,disk);
        return disk;
      }
    }
    J[] result=new J[1]; RuntimeException[] failure=new RuntimeException[1];
    Thread worker=new Thread(()->{ try { result[0]=sampleOnThread(predicate,interpreter,invariant); } catch(RuntimeException e) { failure[0]=e; } },"ssot-sample");
    worker.start();
    try { worker.join(); } catch(InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException("Sampling "+predicate.name+" interrupted",e); }
    if(failure[0]!=null) throw failure[0];
    if(sampleKey!=null && result[0]!=null) {
      StringBuilder sb=new StringBuilder();
      json(sb,result[0]);
      RawJson raw=new RawJson(sb.toString());
      if(SAMPLE_MEM_CACHE.size()>=8192) SAMPLE_MEM_CACHE.clear();
      SAMPLE_MEM_CACHE.put(sampleKey,raw);
      sampleDiskPut(cacheDir,sampleKey,raw);
      return raw;
    }
    return result[0];
  }
  static J sampleOnThread(TCExplicitFunctionDefinition predicate,ModuleInterpreter interpreter,boolean invariant) {
    int yes=0,no=0;
    boolean invchecks=Settings.invchecks;
    try {
      interpreter.setDefaultName(predicate.name.getModule());
      Context context=new StateContext(predicate.location,"ssot predicate sample",interpreter.getInitialContext(),interpreter.getStateContext());
      context.setThreadState(null); context.threadState.init();
      INExplicitFunctionDefinition executable=ClassMapper.getInstance(INNode.MAPPINGS).convertLocal(predicate);
      FunctionValue function=new FunctionValue(executable,null,null,null);
      List<ValueSet> ranges=new ArrayList<>();
      List<Integer> groups=new ArrayList<>();
      TCFunctionType groupType=predicate.type;
      for(int group=0;group<predicate.paramPatternList.size();group++) {
        groups.add(groupType.parameters.size());
        for(TCType parameter:groupType.parameters) {
          TCType domain=invariant && parameter instanceof TCNamedType named?named.type:parameter;
          if(hasParameterType(domain,Collections.newSetFromMap(new IdentityHashMap<>()))) return new Nil();
          if(invariant) Settings.invchecks=false;
          ValueSet range=domain.apply(new FixedRangeCreator(context),8);
          if(range.isEmpty()) return new Nil();
          ranges.add(range);
        }
        if(group+1<predicate.paramPatternList.size()) groupType=(TCFunctionType)groupType.result;
      }
      Tuples order=new Tuples(ranges.stream().mapToInt(ValueSet::size).toArray(),128,new Random(predicate.name.toString().hashCode()));
      for(int[] indices=order.next();indices!=null;indices=order.next()) {
        try {
          Value evaluated=function; int offset=0;
          for(int size:groups) {
            ValueList args=new ValueList(size);
            for(int i=0;i<size;i++,offset++) args.add(ranges.get(offset).get(indices[offset]));
            evaluated=evaluated.functionValue(context).eval(predicate.location,args,context);
          }
          if(evaluated.boolValue(context)) yes++; else no++;
        } catch(ContextException | ValueException e) {
        }
      }
    } catch(Exception e) {
      if(!(e instanceof ContextException) && !(e instanceof ValueException) && !(e instanceof UnsupportedOperationException))
        throw new IllegalStateException("Sampling "+predicate.name+" failed",e);
    } finally {
      Settings.invchecks=invchecks;
    }
    return yes+no==0?new Nil():put(put(obj(),"trueCount",n(yes)),"falseCount",n(no));
  }
  static J examples(TCModuleList tc) throws Exception {
    List<J> modules=new ArrayList<>();
    if(checkModules!=null && checkModules.isEmpty()) return new Arr(modules);
    INModuleList in=executable(tc);
    ModuleInterpreter it=interpreter(tc,in);
    boolean invchecks=Settings.invchecks;
    Settings.invchecks=false;
    try { for(TCModule m:tc) if(inSlice(m.name.getName())) modules.add(examples(m,in,it)); }
    finally { Settings.invchecks=invchecks; }
    return new Arr(modules);
  }
  static void loose(TCModuleList tc,Obj out,long started) throws Exception {
    List<J> modules=new ArrayList<>();
    if(checkModules==null || !checkModules.isEmpty()) {
      INModuleList in=executable(tc);
      ModuleInterpreter it=interpreter(tc,in);
      looseOnly=true;
      looseDeadlineNs=timeoutMillis>0?started+timeoutMillis*1_000_000L:0;
      try {
        checkLooseDeadline();
        for(TCModule m:tc) if(inSlice(m.name.getName())) {
          checkLooseDeadline();
          modules.add(examples(m,in,it));
        }
      } catch(DeadlineExceeded d) {
        put(out,"deadline",b(true));
      }
    }
    put(out,"modules",new Arr(modules));
  }
  static final int STATE_TOKENS=2, ARG_TOKENS=3, POOL=3, LIMIT=64, STATES=50_000, SCENARIOS=20_000, SEARCHES=160, FRONTIER=4_000, GROUPS=8, OUTCOMES=6, FACTS=3, OP_RESULTS=8, BRANCHES=8;
  enum Limit { inputs, searches, results }
  record Lexed(List<LexToken> tokens, String[] lines) {}
  static final Map<File,Lexed> lexedFiles=new HashMap<>();
  static Lexed lexed(File file) throws Exception {
    Lexed known=lexedFiles.get(file); if(known!=null) return known;
    List<LexToken> tokens=new ArrayList<>();
    LexTokenReader reader=new LexTokenReader(file,Dialect.VDM_SL);
    try { for(LexToken t=reader.nextToken();;t=reader.nextToken()) { tokens.add(t); if(t.is(Token.EOF)) break; } }
    finally { reader.close(); }
    String[] lines=new String(java.nio.file.Files.readAllBytes(file.toPath()),java.nio.charset.StandardCharsets.UTF_8).split("\n",-1);
    Lexed out=new Lexed(tokens,lines); lexedFiles.put(file,out); return out;
  }
  static boolean before(LexLocation a,LexLocation b) { return a.startLine<b.startLine || (a.startLine==b.startLine && a.startPos<b.startPos); }
  static String at(LexLocation l) { return l.startLine+":"+l.startPos; }
  static int index(String line,int pos) {
    int tab=Math.max(1,com.fujitsu.vdmj.config.Properties.parser_tabstop), visual=1;
    for(int i=0;i<line.length();i++) { if(visual>=pos) return i; visual+=line.charAt(i)=='\t'?tab-((visual-1)%tab):1; }
    return line.length();
  }
  static String slice(Lexed src,LexLocation from,LexLocation to) {
    StringBuilder out=new StringBuilder();
    for(int line=from.startLine;line<=to.startLine;line++) {
      String text=src.lines()[line-1];
      int a=line==from.startLine?index(text,from.startPos):0, z=line==to.startLine?index(text,to.startPos):text.length();
      String part=text.substring(a,Math.max(a,z));
      int comment=part.indexOf("--"); if(comment>=0) part=part.substring(0,comment);
      out.append(part).append(' ');
    }
    return unwrap(out.toString().replaceAll("\\s+"," ").trim());
  }
  static String unwrap(String text) {
    if(!text.startsWith("(") || !text.endsWith(")")) return text;
    int depth=0;
    for(int i=0;i<text.length();i++) {
      char c=text.charAt(i);
      if(c=='(') depth++; else if(c==')' && --depth==0 && i<text.length()-1) return text;
    }
    return unwrap(text.substring(1,text.length()-1).trim());
  }
  static final Set<Token> OPENERS=EnumSet.of(Token.BRA,Token.SEQ_OPEN,Token.SET_OPEN), CLOSERS=EnumSet.of(Token.KET,Token.SEQ_CLOSE,Token.SET_CLOSE);
  static final Set<Token> ENDS=EnumSet.of(Token.SEMICOLON,Token.PRE,Token.POST,Token.ERRS,Token.INIT,Token.END,Token.EOF,Token.OPERATIONS,Token.FUNCTIONS,Token.TYPES,Token.VALUES,Token.STATE,Token.DEFINITIONS,Token.EXTERNAL,Token.MEASURE);
  record Conjunct(INExpression expression,String text,EvalCache cache) {}
  static List<Conjunct> conjuncts(INExpression whole,Token keyword) throws Exception {
    if(whole==null) return List.of();
    Lexed src=lexed(whole.location.file); List<LexToken> ts=src.tokens();
    int anchor=0; while(anchor<ts.size()-1 && before(ts.get(anchor).location,whole.location)) anchor++;
    int k=anchor; while(k>=0 && !ts.get(k).is(keyword)) k--;
    int start=k+1, end=start, depth=0;
    for(;end<ts.size();end++) {
      LexToken t=ts.get(end);
      if(OPENERS.contains(t.type)) depth++; else if(CLOSERS.contains(t.type)) depth--; else if(depth<=0 && ENDS.contains(t.type)) break;
    }
    Set<String> top=new HashSet<>(); depth=0;
    for(int i=start;i<end;i++) {
      LexToken t=ts.get(i);
      if(OPENERS.contains(t.type)) depth++; else if(CLOSERS.contains(t.type)) depth--; else if(depth==0 && t.is(Token.AND)) top.add(at(t.location));
    }
    List<INExpression> parts=new ArrayList<>(); List<LexToken> ops=new ArrayList<>();
    split(whole,top,parts,ops);
    List<Conjunct> out=new ArrayList<>(); int from=start;
    for(int p=0;p<parts.size();p++) {
      int to=end;
      if(p<ops.size()) { to=from; String op=at(ops.get(p).location); while(to<end && !at(ts.get(to).location).equals(op)) to++; }
      out.add(new Conjunct(parts.get(p),to>from?slice(src,ts.get(from).location,ts.get(to).location):parts.get(p).toString(),new EvalCache()));
      from=to+1;
    }
    return out;
  }
  static void split(INExpression e,Set<String> top,List<INExpression> parts,List<LexToken> ops) {
    if(e instanceof com.fujitsu.vdmj.in.expressions.INAndExpression and && top.contains(at(and.op.location))) {
      split(and.left,top,parts,ops); ops.add(and.op); split(and.right,top,parts,ops);
    } else parts.add(e);
  }
  static TCType bare(TCType t) {
    while(true) {
      if(t instanceof TCBracketType b) t=b.type;
      else if(t instanceof TCNamedType n && !(bare(n.type) instanceof TCTokenType)) t=n.type;
      else return t;
    }
  }
  static String typeKey(TCType t) {
    while(t instanceof TCBracketType b) t=b.type;
    if(t instanceof TCNamedType n) return n.typename.getModule()+"`"+n.typename.getName();
    if(t instanceof TCRecordType r) return r.name.getModule()+"`"+r.name.getName();
    return t.toString();
  }
  static String tokenText(TokenValue token) {
    try {
      var payload=TokenValue.class.getDeclaredField("value"); payload.setAccessible(true);
      String text=((Value)payload.get(token)).toString();
      return text.length()>=2 && text.startsWith("\"") && text.endsWith("\"")?text.substring(1,text.length()-1):text;
    } catch(ReflectiveOperationException e) { throw new IllegalStateException("Cannot read token payload",e); }
  }
  static J ex(Value original) {
    Value v=original.deref();
    return switch(v) {
      case TokenValue z -> put(tagged("token"),"text",s(tokenText(z)));
      case QuoteValue z -> put(tagged("quote"),"text",s(z.value));
      case BooleanValue z -> put(tagged("bool"),"text",s(Boolean.toString(z.value)));
      case NilValue z -> put(tagged("nil"),"text",s("nil"));
      case SetValue z -> put(tagged("set"),"items",array(z.values,Explore::ex));
      case SeqValue z -> put(tagged("seq"),"items",array(z.values,Explore::ex));
      case MapValue z -> put(tagged("map"),"entries",array(z.values.entrySet(),e->new Arr(List.of(ex(e.getKey()),ex(e.getValue())))));
      case TupleValue z -> put(tagged("tuple"),"items",array(z.values,Explore::ex));
      case RecordValue z -> put(put(tagged("record"),"name",s(z.type.name.getName())),"fields",array(z.fieldmap,f->put(put(obj(),"name",s(f.name)),"value",ex(f.value))));
      default -> put(tagged("other"),"text",s(v.toString()));
    };
  }
  static int size(Value original) {
    Value v=original.deref();
    return switch(v) {
      case SetValue z -> z.values.size()+total(z.values);
      case SeqValue z -> z.values.size()+total(z.values);
      case MapValue z -> { int n=z.values.size(); for(var e:z.values.entrySet()) n+=size(e.getKey())+size(e.getValue()); yield n; }
      case TupleValue z -> total(z.values);
      case RecordValue z -> { int n=0; for(int i=0;i<z.fieldmap.size();i++) n+=size(z.fieldmap.get(i).value); yield n; }
      default -> 0;
    };
  }
  static int total(List<Value> values) { int n=0; for(int i=0;i<values.size();i++) n+=size(values.get(i)); return n; }
  static <T> void sortBySize(List<T> list,java.util.function.ToIntFunction<T> size) {
    long[] order=new long[list.size()];
    for(int i=0;i<order.length;i++) order[i]=(long)size.applyAsInt(list.get(i))<<32|i;
    Arrays.sort(order);
    List<T> before=new ArrayList<>(list);
    for(int i=0;i<order.length;i++) list.set(i,before.get((int)order[i]));
  }
  static int size(Value[] row) { int n=0; for(Value v:row) n+=size(v); return n; }
  static int diff(Value x,Value y) {
    Value a=x.deref(), b=y.deref();
    if(a instanceof SetValue p && b instanceof SetValue q) {
      int n=0; for(Value v:p.values) if(!q.values.contains(v)) n++; for(Value v:q.values) if(!p.values.contains(v)) n++; return n;
    }
    if(a instanceof MapValue p && b instanceof MapValue q) {
      Set<Value> keys=new HashSet<>(p.values.keySet()); keys.addAll(q.values.keySet()); int n=0;
      for(Value k:keys) if(!Objects.equals(p.values.get(k),q.values.get(k))) n++; return n;
    }
    if(a instanceof SeqValue p && b instanceof SeqValue q) return a.equals(b)?0:1+Math.abs(p.values.size()-q.values.size());
    return a.equals(b)?0:1;
  }
  static void tokens(Value original,Set<String> out) {
    Value v=original.deref();
    switch(v) {
      case TokenValue z -> out.add(z.toString());
      case SetValue z -> z.values.forEach(x->tokens(x,out));
      case SeqValue z -> z.values.forEach(x->tokens(x,out));
      case MapValue z -> z.values.forEach((a,b)->{ tokens(a,out); tokens(b,out); });
      case TupleValue z -> z.values.forEach(x->tokens(x,out));
      case RecordValue z -> z.fieldmap.forEach(f->tokens(f.value,out));
      default -> {}
    }
  }
  static List<Value[]> product(List<List<Value>> pools,int cap) {
    List<Value[]> out=new ArrayList<>(); int n=pools.size();
    int[][] sizes=new int[n][]; int[] least=new int[n+1], most=new int[n+1];
    for(int i=n-1;i>=0;i--) {
      if(pools.get(i).isEmpty()) return out;
      sizes[i]=pools.get(i).stream().mapToInt(Explore::size).toArray();
      least[i]=least[i+1]+Arrays.stream(sizes[i]).min().getAsInt(); most[i]=most[i+1]+Arrays.stream(sizes[i]).max().getAsInt();
    }
    for(int total=least[0];total<=most[0] && out.size()<cap;total++) rows(pools,sizes,least,most,0,total,new Value[n],out,cap);
    return out;
  }
  static void rows(List<List<Value>> pools,int[][] sizes,int[] least,int[] most,int i,int left,Value[] row,List<Value[]> out,int cap) {
    if(i==row.length) { if((out.size()&255)==0) checkLooseDeadline(); out.add(row.clone()); return; }
    for(int k=0;k<sizes[i].length && out.size()<cap;k++) {
      int rest=left-sizes[i][k];
      if(rest<least[i+1] || rest>most[i+1]) continue;
      row[i]=pools.get(i).get(k); rows(pools,sizes,least,most,i+1,rest,row,out,cap);
    }
  }
  static Boolean truth(Conjunct q,Context c) {
    EvalCache.Frame frame=q.cache().open(c);
    Value result=null;
    try {
      if(frame!=null) {
        Value known=frame.find();
        if(known!=null) { frame.hit(); frame=null; return known.boolValue(c); }
        frame.push();
      }
      Value v=q.expression().eval(c);
      boolean truth=v.boolValue(c);
      result=v;
      return truth;
    } catch(Exception x) { return null; }
    finally { if(frame!=null) frame.pop(result,false); }
  }
  static int untrue(Boolean[] truths,int except) { int n=0; for(int i=0;i<truths.length;i++) if(i!=except && !Boolean.TRUE.equals(truths[i])) n++; return n; }
  static boolean allTrue(Boolean[] truths) { return untrue(truths,-1)==0; }
  static J indices(Boolean[] truths,int except) { List<J> out=new ArrayList<>(); for(int i=0;i<truths.length;i++) if(i!=except && !Boolean.TRUE.equals(truths[i])) out.add(n(i)); return new Arr(out); }

  static final class Examples {
    final Context base; final TCFieldList fields; final TCRecordType record; final INPattern invPattern; final List<Conjunct> inv;
    final Map<String,String> prefixes=new HashMap<>(); final Map<String,List<Value>> universes=new HashMap<>(); final Set<String> visiting=new HashSet<>();
    Examples(Context base,TCFieldList fields,TCRecordType record,INPattern invPattern,List<Conjunct> inv) {
      this.base=base; this.fields=fields; this.record=record; this.invPattern=invPattern; this.inv=inv;
    }
    void collect(TCType t,Map<String,String> out,Set<String> seen) {
      if(t==null || !seen.add(t.getClass().getName()+t)) return;
      switch(t) {
        case TCBracketType z -> collect(z.type,out,seen);
        case TCNamedType z -> { if(bare(z.type) instanceof TCTokenType) out.put(typeKey(z),z.typename.getName()); else collect(z.type,out,seen); }
        case TCSetType z -> collect(z.setof,out,seen);
        case TCSeqType z -> collect(z.seqof,out,seen);
        case TCMapType z -> { collect(z.from,out,seen); collect(z.to,out,seen); }
        case TCOptionalType z -> collect(z.type,out,seen);
        case TCProductType z -> z.types.forEach(x->collect(x,out,seen));
        case TCUnionType z -> z.types.forEach(x->collect(x,out,seen));
        case TCRecordType z -> z.fields.forEach(f->collect(f.type,out,seen));
        default -> {}
      }
    }
    void prefixes(Map<String,String> names) {
      Map<String,List<String>> byInitial=new TreeMap<>();
      for(var e:new TreeMap<>(names).entrySet()) byInitial.computeIfAbsent(e.getValue().substring(0,1).toLowerCase(),x->new ArrayList<>()).add(e.getKey());
      for(var group:byInitial.entrySet()) {
        if(group.getValue().size()==1) { prefixes.put(group.getValue().get(0),group.getKey()); continue; }
        Map<String,Long> two=new HashMap<>();
        for(String key:group.getValue()) two.merge(shortName(names.get(key),2),1L,Long::sum);
        for(String key:group.getValue()) { String p=shortName(names.get(key),2); prefixes.put(key,two.get(p)==1?p:names.get(key).toLowerCase()); }
      }
    }
    static String shortName(String name,int n) { return name.substring(0,Math.min(n,name.length())).toLowerCase(); }
    List<Value> universe(TCType type,int width) throws Exception {
      String key=typeKey(type)+"#"+width;
      List<Value> known=universes.get(key); if(known!=null) return known;
      if(!visiting.add(key)) throw new Unenumerable("recursiveType",null,"recursive types cannot be enumerated for examples");
      try {
        List<Value> out=new ArrayList<>();
        TCType t=type; while(t instanceof TCBracketType b) t=b.type;
        if(t instanceof TCNamedType n && bare(n.type) instanceof TCTokenType) {
          String prefix=prefixes.getOrDefault(typeKey(n),"k");
          for(int i=1;i<=width;i++) out.add(new TokenValue(new SeqValue(prefix+i)));
        }
        else if(t instanceof TCNamedType n) {
          for(Value v:universe(n.type,width)) try { v.convertTo(n,base); out.add(v); } catch(Exception e) { }
        }
        else if(t instanceof TCTokenType) for(int i=1;i<=width;i++) out.add(new TokenValue(new SeqValue("k"+i)));
        else if(t instanceof TCBooleanType) { out.add(new BooleanValue(false)); out.add(new BooleanValue(true)); }
        else if(t instanceof TCQuoteType q) out.add(new QuoteValue(q.value));
        else if(t instanceof TCUnionType u) { for(TCType member:u.types) for(Value v:universe(member,width)) if(!out.contains(v)) out.add(v); }
        else if(t instanceof TCOptionalType o) { out.add(new NilValue()); out.addAll(universe(o.type,width)); }
        else if(t instanceof TCNaturalOneType) { out.add(new NaturalOneValue(1)); out.add(new NaturalOneValue(2)); }
        else if(t instanceof TCNaturalType) { for(int i=0;i<3;i++) out.add(new NaturalValue(i)); }
        else if(t instanceof TCIntegerType) { for(int i=0;i<3;i++) out.add(new IntegerValue(i)); }
        else if(t instanceof TCRationalType || t instanceof TCRealType) { out.add(new RealValue(0L)); out.add(new RealValue(1L)); }
        else if(t instanceof TCCharacterType) { out.add(new CharacterValue('a')); out.add(new CharacterValue('b')); }
        else if(t instanceof TCSetType s) {
          List<Value> pool=pool(s.setof,width);
          if(!(t instanceof TCSet1Type)) out.add(new SetValue(new ValueSet()));
          for(Value a:pool) out.add(new SetValue(new ValueSet(a)));
          for(int i=0;i<pool.size();i++) for(int j=i+1;j<pool.size();j++) out.add(new SetValue(new ValueSet(pool.get(i),pool.get(j))));
        }
        else if(t instanceof TCSeqType s) {
          List<Value> pool=pool(s.seqof,width);
          if(!(t instanceof TCSeq1Type)) out.add(new SeqValue(new ValueList()));
          for(Value a:pool) out.add(new SeqValue(new ValueList(a)));
          for(Value a:pool) for(Value b2:pool) out.add(new SeqValue(new ValueList(a,b2)));
        }
        else if(t instanceof TCMapType m) {
          List<Value> keys=pool(m.from,width), values=pool(m.to,width);
          boolean injective=t instanceof TCInMapType;
          out.add(new MapValue(new ValueMap()));
          for(Value k:keys) for(Value v:values) out.add(new MapValue(new ValueMap(k,v)));
          for(int i=0;i<keys.size();i++) for(int j=i+1;j<keys.size();j++) for(Value v1:values) for(Value v2:values) {
            if(injective && v1.equals(v2)) continue;
            ValueMap map=new ValueMap(keys.get(i),v1); map.put(keys.get(j),v2); out.add(new MapValue(map));
          }
        }
        else if(t instanceof TCProductType p) {
          List<List<Value>> pools=new ArrayList<>(); for(TCType member:p.types) pools.add(universe(member,width));
          for(Value[] row:product(pools,LIMIT)) out.add(new TupleValue(new ValueList(row)));
        }
        else if(t instanceof TCRecordType r) {
          List<List<Value>> pools=new ArrayList<>(); for(TCField f:r.fields) pools.add(universe(f.type,width));
          for(Value[] row:product(pools,LIMIT)) try { out.add(new RecordValue(r,new ValueList(row),base)); } catch(Exception e) { }
        }
        else throw new Unenumerable("unenumerableType",String.valueOf(type),"type "+type+" cannot be enumerated for examples");
        sortBySize(out,Explore::size);
        List<Value> kept=out.size()>LIMIT?new ArrayList<>(out.subList(0,LIMIT)):out;
        universes.put(key,kept); return kept;
      } finally {
        visiting.remove(key);
      }
    }
    List<Value> pool(TCType element,int width) throws Exception { List<Value> u=universe(element,width); return quotes(element)?u:u.subList(0,Math.min(POOL,u.size())); }
    static boolean quotes(TCType type) { TCType t=bare(type); return t instanceof TCQuoteType || t instanceof TCUnionType u && u.types.stream().allMatch(Examples::quotes); }
    Boolean[] invariant(Value[] state) {
      Boolean[] out=new Boolean[inv.size()];
      if(inv.isEmpty()) return out;
      boolean checks=Settings.invchecks; Settings.invchecks=false;
      try {
        Context c=new Context(LexLocation.ANY,"ssot example invariant",base);
        c.putList(invPattern.getNamedValues(new RecordValue(record,new ValueList(state),base),c));
        for(int i=0;i<out.length;i++) out[i]=truth(inv.get(i),c);
      } catch(Exception e) { }
      finally { Settings.invchecks=checks; }
      return out;
    }
    List<Value> edits(Value original,TCType type) throws Exception {
      Value v=original.deref(); TCType t=bare(type); List<Value> out=new ArrayList<>();
      if(v instanceof SetValue set && t instanceof TCSetType s) {
        for(Value e:pool(s.setof,ARG_TOKENS)) if(!set.values.contains(e)) { ValueSet x=new ValueSet(set.values); x.add(e); out.add(new SetValue(x)); }
        for(Value e:set.values) { ValueSet x=new ValueSet(set.values); x.remove(e); out.add(new SetValue(x)); }
      }
      else if(v instanceof MapValue map && t instanceof TCMapType m) {
        List<Value> values=pool(m.to,ARG_TOKENS);
        for(Value k:pool(m.from,ARG_TOKENS)) if(!map.values.containsKey(k)) for(Value val:values) { ValueMap x=new ValueMap(map.values); x.put(k,val); out.add(new MapValue(x)); }
        for(Value k:map.values.keySet()) {
          ValueMap removed=new ValueMap(map.values); removed.remove(k); out.add(new MapValue(removed));
          for(Value val:values) if(!val.equals(map.values.get(k))) { ValueMap x=new ValueMap(map.values); x.put(k,val); out.add(new MapValue(x)); }
        }
      }
      else if(v instanceof SeqValue seq && t instanceof TCSeqType s) {
        for(Value e:pool(s.seqof,ARG_TOKENS)) { ValueList x=new ValueList(seq.values); x.add(e); out.add(new SeqValue(x)); }
        for(int i=0;i<seq.values.size();i++) { ValueList x=new ValueList(seq.values); x.remove(i); out.add(new SeqValue(x)); }
      }
      else for(Value u:universe(type,ARG_TOKENS)) if(!u.equals(v) && out.size()<16) out.add(u);
      return out;
    }
  }
  record Param(String name,INPattern pattern,TCType type) {}
  record Candidate(Value result,Value[] state,Boolean[] post,boolean allowed) {}
  record Scenario(int order,Value[] state,Value[] args) {}
  static final class Pairs implements Iterator<int[]> {
    final List<int[]> left, right, order=new ArrayList<>();
    int at=0, i=0, j=0;
    Pairs(int[] leftSizes,int[] rightSizes) {
      left=buckets(leftSizes); right=buckets(rightSizes);
      for(int a=0;a<left.size();a++) for(int b=0;b<right.size();b++) order.add(new int[]{a,b});
      order.sort(Comparator.<int[]>comparingInt(t->left.get(t[0])[0]+right.get(t[1])[0]).thenComparingInt(t->t[0]));
    }
    static List<int[]> buckets(int[] sizes) {
      List<int[]> out=new ArrayList<>();
      for(int k=0;k<sizes.length;k++) {
        if(!out.isEmpty() && out.get(out.size()-1)[0]==sizes[k]) out.get(out.size()-1)[2]=k+1;
        else out.add(new int[]{sizes[k],k,k+1});
      }
      return out;
    }
    public boolean hasNext() { return at<order.size(); }
    public int[] next() {
      int[] t=order.get(at), a=left.get(t[0]), b=right.get(t[1]);
      int[] pair={a[1]+i,b[1]+j};
      if(++j>=b[2]-b[1]) { j=0; if(++i>=a[2]-a[1]) { i=0; at++; } }
      return pair;
    }
  }
  static int[] sizes(List<Value[]> rows) { int[] out=new int[rows.size()]; for(int k=0;k<out.length;k++) out[k]=size(rows.get(k)); return out; }
  static final class Group {
    final List<J> key; final Scenario first; final List<Candidate> outcomes; final List<Set<String>> facts=new ArrayList<>(); int count;
    Group(List<J> key,Scenario first,List<Candidate> outcomes) { this.key=key; this.first=first; this.outcomes=outcomes; }
  }
  static final class Wrong {
    final Scenario scenario; final List<Candidate> allowed; final Candidate wrong; final int others, distance;
    Wrong(Scenario scenario,List<Candidate> allowed,Candidate wrong,int others,int distance) { this.scenario=scenario; this.allowed=allowed; this.wrong=wrong; this.others=others; this.distance=distance; }
  }

  static final class DeadlineExceeded extends RuntimeException {}
  static final class Unenumerable extends UnsupportedOperationException {
    final String code, type;
    Unenumerable(String code,String type,String message) { super(message); this.code=code; this.type=type; }
  }
  static J skip(Exception e) {
    String text=reason(e);
    for(Throwable t=e;t!=null;t=t.getCause())
      if(t instanceof Unenumerable u && text.equals(u.getMessage())) {
        Obj o=put(obj(),"code",s(u.code));
        return u.type==null?o:put(o,"type",s(u.type));
      }
    return put(put(obj(),"code",s("other")),"text",s(text));
  }
  static long looseDeadlineNs=0;
  static void checkLooseDeadline() {
    if(looseDeadlineNs>0 && System.nanoTime()>looseDeadlineNs) throw new DeadlineExceeded();
  }
  static boolean looseOnly=false;
  static J examples(TCModule tm,INModuleList in,ModuleInterpreter interpreter) {
    Obj x=obj(); put(x,"name",s(tm.name.getName()));
    try { examplesInto(x,tm,in,interpreter); put(x,"skipped",new Nil()); }
    catch(DeadlineExceeded d) { throw d; }
    catch(Exception e) { put(x,"skipped",skip(e)); }
    put(x,"functions",functionExamples(tm,in,interpreter));
    return x;
  }
  static final int FN_TOKENS=2, FN_INPUTS=512, FN_RESULTS=24;
  record FnSpec(String name,TCDefinition definition,List<Param> params,INPattern resultPattern,TCType resultType,INExpression pre,INExpression post,INExpression body,boolean implicit) {}
  static String reason(Exception e) { return e.getMessage()==null?e.getClass().getSimpleName():e.getMessage(); }
  static J functionExamples(TCModule tm,INModuleList in,ModuleInterpreter interpreter) {
    boolean checks=Settings.invchecks; Settings.invchecks=true;
    try { return checkedFunctionExamples(tm,in,interpreter); }
    finally { Settings.invchecks=checks; }
  }
  static J checkedFunctionExamples(TCModule tm,INModuleList in,ModuleInterpreter interpreter) {
    String name=tm.name.getName();
    var im=in.stream().filter(m->m.name.getName().equals(name)).findFirst().orElseThrow();
    boolean all=false; Set<String> exported=new HashSet<>();
    if(tm.exports!=null) for(var e:tm.exports.exports) {
      if(e instanceof TCExportAll) all=true;
      else if(e instanceof TCExportedFunction fn) for(var n2:fn.nameList) exported.add(n2.getName());
    }
    List<J> out=new ArrayList<>();
    Context base;
    try {
      interpreter.setDefaultName(name);
      base=new StateContext(LexLocation.ANY,"ssot function examples",interpreter.getInitialContext(),interpreter.getStateContext());
      base.setThreadState(null); base.threadState.init();
    } catch(Exception e) { return new Arr(out); }
    Examples ex=new Examples(base,new TCFieldList(),null,null,List.of());
    List<TCDefinition> chosen=new ArrayList<>();
    for(TCDefinition d:tm.defs) {
      if(!(d instanceof TCExplicitFunctionDefinition || d instanceof TCImplicitFunctionDefinition)) continue;
      String fn=d.name.getName();
      if(fn.startsWith("law_") || !(all || exported.contains(fn))) continue;
      chosen.add(d);
    }
    Map<String,String> names=new HashMap<>(); Set<String> seen=new HashSet<>();
    for(TCDefinition d:chosen) {
      if(d instanceof TCExplicitFunctionDefinition z) { z.type.parameters.forEach(t->ex.collect(t,names,seen)); ex.collect(z.type.result,names,seen); }
      else if(d instanceof TCImplicitFunctionDefinition z) { for(var group:z.parameterPatterns) ex.collect(group.type,names,seen); ex.collect(z.result.type,names,seen); }
    }
    ex.prefixes(names);
    for(TCDefinition d:chosen) {
      checkLooseDeadline();
      Obj o=obj(); put(o,"name",s(d.name.getName())); put(o,"location",loc(d.location));
      try { functionInto(o,ex,fnSpec(d,im)); put(o,"skipped",new Nil()); }
      catch(DeadlineExceeded d2) { throw d2; }
      catch(Exception e) { put(o,"skipped",skip(e)); }
      out.add(o);
    }
    return new Arr(out);
  }
  static FnSpec fnSpec(TCDefinition d,com.fujitsu.vdmj.in.modules.INModule im) {
    String fn=d.name.getName();
    var def=im.defs.stream().filter(x->x.name!=null && x.name.getName().equals(fn) && (x instanceof INExplicitFunctionDefinition || x instanceof com.fujitsu.vdmj.in.definitions.INImplicitFunctionDefinition)).findFirst().orElseThrow();
    List<Param> params=new ArrayList<>();
    if(def instanceof INExplicitFunctionDefinition z) {
      if(z.typeParams!=null && !z.typeParams.isEmpty()) throw new Unenumerable("polymorphic",null,"polymorphic functions cannot be enumerated for examples");
      if(z.paramPatternList.size()>1) throw new Unenumerable("curried",null,"curried functions cannot be enumerated for examples");
      if(z.body instanceof com.fujitsu.vdmj.in.expressions.INNotYetSpecifiedExpression) throw new Unenumerable("notYetSpecified",null,"function body is not yet specified; no computable result");
      var ps=z.paramPatternList.isEmpty()?new com.fujitsu.vdmj.in.patterns.INPatternList():z.paramPatternList.get(0);
      for(int i=0;i<ps.size();i++) params.add(new Param(ps.get(i).toString(),ps.get(i),z.type.parameters.get(i)));
      return new FnSpec(fn,d,params,null,z.type.result,z.precondition,null,z.body,false);
    }
    var z=(com.fujitsu.vdmj.in.definitions.INImplicitFunctionDefinition)def;
    if(z.typeParams!=null && !z.typeParams.isEmpty()) throw new Unenumerable("polymorphic",null,"polymorphic functions cannot be enumerated for examples");
    if(z.body instanceof com.fujitsu.vdmj.in.expressions.INNotYetSpecifiedExpression) throw new Unenumerable("notYetSpecified",null,"function body is not yet specified; no computable result");
    for(var group:z.parameterPatterns) for(var p:group.patterns) params.add(new Param(p.toString(),p,group.type));
    return new FnSpec(fn,d,params,z.result.pattern,z.result.type,z.precondition,z.body==null?z.postcondition:null,z.body,z.body==null);
  }
  static J paramShape(String name) { return put(tagged("param"),"name",s(name)); }
  static J freshShape(boolean fresh) { return put(tagged("fresh"),"fresh",b(fresh)); }
  static J collectionShape(String collection,boolean empty) { return put(put(tagged("collection"),"collection",s(collection)),"empty",b(empty)); }
  static J fnShape(Value original,List<Param> params,Value[] args,Set<String> known) {
    Value v=original.deref();
    for(int i=0;i<params.size();i++) if(args[i].equals(original)) return paramShape(params.get(i).name());
    return switch(v) {
      case QuoteValue z -> put(tagged("quote"),"value",s(z.value));
      case BooleanValue z -> put(tagged("bool"),"value",b(z.value));
      case NilValue z -> tagged("nil");
      case TokenValue z -> freshShape(!known.contains(z.toString()));
      case NumericValue z -> { double d=z.value; yield put(tagged("sign"),"sign",s(d==0?"zero":d>0?"positive":"negative")); }
      case SetValue z -> collectionShape("set",z.values.isEmpty());
      case SeqValue z -> collectionShape("seq",z.values.isEmpty());
      case MapValue z -> collectionShape("map",z.values.isEmpty());
      case TupleValue z -> put(tagged("tuple"),"items",array(z.values,x->fnShape(x,List.of(),new Value[0],known)));
      case RecordValue z -> put(put(tagged("record"),"name",s(z.type.name.getName())),"fields",array(z.fieldmap,f->fnShape(f.value,List.of(),new Value[0],known)));
      default -> put(tagged("other"),"text",s(v.kind()));
    };
  }
  static J outcomeShape(J result,List<J> writes) { Obj x=obj(); put(x,"result",result); put(x,"writes",new Arr(writes)); return x; }
  static String jsonText(J j) { StringBuilder out=new StringBuilder(); json(out,j); return out.toString(); }
  static List<J> shapeKey(Collection<J> shapes) { List<J> out=new ArrayList<>(shapes); out.sort(Comparator.comparing(Explore::jsonText)); return out; }
  static void functionInto(Obj o,Examples ex,FnSpec fn) throws Exception {
    List<Param> params=fn.params();
    List<Conjunct> pre=conjuncts(fn.pre(),Token.PRE), post=fn.implicit()?conjuncts(fn.post(),Token.POST):List.of();
    put(o,"kind",s(fn.implicit()?"implicit":"explicit"));
    put(o,"comment",s(comment(fn.definition().name.getLocation())));
    put(o,"params",array(params,p->s(p.name()))); put(o,"result",s(fn.resultPattern()==null?"RESULT":fn.resultPattern().toString()));
    put(o,"fields",new Arr(List.of())); put(o,"writes",new Arr(List.of()));
    put(o,"resultExhaustive",b(!fn.implicit() || exhaustive(fn.resultType(),new HashSet<>())));
    put(o,"pre",array(pre,c->s(c.text()))); put(o,"post",array(post,c->s(c.text())));
    List<List<Value>> pools=new ArrayList<>(); for(Param p:params) pools.add(ex.universe(p.type(),FN_TOKENS));
    List<Value[]> rows=product(pools,LIMIT*LIMIT);
    EnumSet<Limit> limits=EnumSet.noneOf(Limit.class);
    if(rows.size()>=LIMIT*LIMIT || rows.size()>FN_INPUTS) limits.add(Limit.inputs);
    sortBySize(rows,Explore::size);
    if(rows.size()>FN_INPUTS) rows=new ArrayList<>(rows.subList(0,FN_INPUTS));
    List<Value> results=new ArrayList<>();
    if(fn.implicit()) {
      List<Value> u=ex.universe(fn.resultType(),FN_TOKENS);
      if(u.size()>FN_RESULTS || u.size()>=LIMIT) limits.add(Limit.results);
      results.addAll(u.subList(0,Math.min(FN_RESULTS,u.size())));
    }
    Value[] noState=new Value[0]; List<Integer> none=List.of();
    Refusals refusals=new Refusals(pre.size());
    Map<List<J>,Group> groups=new LinkedHashMap<>(); Wrong[] wrongs=new Wrong[post.size()];
    Loose loose=null; int order=0; int errored=0; Value[] erroredArgs=null;
    for(Value[] args:rows) {
      checkLooseDeadline();
      Scenario sc=new Scenario(order++,noState,args);
      Context c=new Context(LexLocation.ANY,"ssot function example",ex.base);
      Boolean[] truths=new Boolean[pre.size()];
      try {
        for(int i=0;i<params.size();i++) c.putList(params.get(i).pattern().getNamedValues(args[i],c));
        for(int k=0;k<pre.size();k++) truths[k]=truth(pre.get(k),c);
      } catch(Exception e) { errored++; if(erroredArgs==null) erroredArgs=args; continue; }
      refusals.note(truths,sc);
      if(!allTrue(truths)) {
        if(undefined(truths)) { errored++; if(erroredArgs==null) erroredArgs=args; }
        continue;
      }
      Set<String> known=new HashSet<>(); for(Value a:args) tokens(a,known);
      List<Candidate> candidates=new ArrayList<>();
      if(fn.implicit()) {
        int undecided=0;
        for(Value r:results) {
          checkLooseDeadline();
          Boolean[] pt=new Boolean[post.size()];
          try {
            Context rc=new Context(LexLocation.ANY,"ssot function example post",c);
            rc.putList(fn.resultPattern().getNamedValues(r,rc));
            for(int k=0;k<post.size();k++) pt[k]=truth(post.get(k),rc);
          } catch(Exception e) { undecided++; continue; }
          if(undefined(pt)) undecided++;
          candidates.add(new Candidate(r,noState,pt,allTrue(pt)));
        }
        if(!results.isEmpty() && undecided==results.size()) { errored++; if(erroredArgs==null) erroredArgs=args; continue; }
      } else {
        Value r;
        try { r=fn.body().eval(c); r.convertTo(fn.resultType(),c); } catch(Exception e) { errored++; if(erroredArgs==null) erroredArgs=args; continue; }
        candidates.add(new Candidate(r,noState,new Boolean[0],true));
      }
      List<Candidate> allowed=new ArrayList<>(); Set<String> keys=new HashSet<>();
      for(Candidate cand:candidates) if(cand.allowed() && keys.add(canonical(cand,none,known))) allowed.add(cand);
      if(loose==null && allowed.size()>=2) loose=new Loose(sc,allowed.get(0),allowed.get(1));
      if(looseOnly && loose!=null) break;
      if(looseOnly) continue;
      List<J> shapes=new ArrayList<>(); for(Candidate a:allowed) shapes.add(outcomeShape(fnShape(a.result(),params,args,known),List.of()));
      Group g=groups.computeIfAbsent(shapeKey(shapes),k2->new Group(k2,sc,allowed)); g.facts.add(facts(params,args,new TCFieldList(),none,noState)); g.count++;
      if(!allowed.isEmpty()) noteWrongs(wrongs,candidates,allowed,sc,none);
    }
    emit(o,groups,refusals,wrongs,none,none,limits);
    if(errored==0) put(o,"errored",new Nil());
    else { Obj e=obj(); put(e,"count",n(errored)); put(e,"args",array(Arrays.asList(erroredArgs),Explore::ex)); put(o,"errored",e); }
    put(o,"loose",loose==null?new Nil():loose.json(none,none));
  }
  static boolean exhaustive(TCType type,Set<String> open) {
    TCType t=type; while(t instanceof TCBracketType b) t=b.type;
    if(t instanceof TCNamedType n) {
      if(bare(n.type) instanceof TCTokenType) return false;
      String key=typeKey(n); if(!open.add(key)) return false;
      try { return exhaustive(n.type,open); } finally { open.remove(key); }
    }
    if(t instanceof TCBooleanType || t instanceof TCQuoteType) return true;
    if(t instanceof TCOptionalType o) return exhaustive(o.type,open);
    if(t instanceof TCUnionType u) { for(TCType member:u.types) if(!exhaustive(member,open)) return false; return true; }
    if(t instanceof TCProductType p) { for(TCType member:p.types) if(!exhaustive(member,open)) return false; return true; }
    if(t instanceof TCRecordType r) {
      String key=typeKey(r); if(!open.add(key)) return false;
      try { for(TCField f:r.fields) if(!exhaustive(f.type,open)) return false; return true; } finally { open.remove(key); }
    }
    return false;
  }
  static boolean undefined(Boolean[] truths) {
    boolean unknown=false;
    for(Boolean t:truths) { if(Boolean.FALSE.equals(t)) return false; if(t==null) unknown=true; }
    return unknown;
  }
  record Loose(Scenario scenario,Candidate first,Candidate second) {
    J json(List<Integer> ext,List<Integer> wr) {
      Set<String> known=new HashSet<>(); for(Value v:scenario.state()) tokens(v,known); for(Value a:scenario.args()) tokens(a,known);
      Obj x=obj(); put(x,"args",array(Arrays.asList(scenario.args()),Explore::ex)); put(x,"before",array(ext,f->ex(scenario.state()[f])));
      put(x,"outcomes",new Arr(List.of(outcome(first,wr,known),outcome(second,wr,known)))); return x;
    }
  }
  static final class Refusals {
    final Scenario[] onlyFalse, firstFalse; final Boolean[][] onlyTruths, firstTruths;
    Refusals(int n) { onlyFalse=new Scenario[n]; firstFalse=new Scenario[n]; onlyTruths=new Boolean[n][]; firstTruths=new Boolean[n][]; }
    void note(Boolean[] truths,Scenario sc) {
      for(int k=0;k<truths.length;k++) {
        if(!Boolean.FALSE.equals(truths[k])) continue;
        if(onlyFalse[k]==null && untrue(truths,k)==0) { onlyFalse[k]=sc; onlyTruths[k]=truths; }
        boolean first=true; for(int j=0;j<k;j++) if(!Boolean.TRUE.equals(truths[j])) first=false;
        if(first && firstFalse[k]==null) { firstFalse[k]=sc; firstTruths[k]=truths; }
      }
    }
  }
  static void noteWrongs(Wrong[] wrongs,List<Candidate> candidates,List<Candidate> allowed,Scenario sc,List<Integer> wr) {
    for(Candidate cand:candidates) for(int k=0;k<wrongs.length;k++) {
      if(!Boolean.FALSE.equals(cand.post()[k])) continue;
      int others=untrue(cand.post(),k);
      List<Candidate> nearest=new ArrayList<>(); int distance=Integer.MAX_VALUE;
      for(Candidate a:allowed) {
        int d=(Objects.equals(a.result(),cand.result())?0:1); for(int f:wr) d+=diff(a.state()[f],cand.state()[f]);
        if(d<distance) { distance=d; nearest.clear(); }
        if(d==distance) nearest.add(a);
      }
      Wrong w=wrongs[k];
      if(w==null || others<w.others || (others==w.others && distance<w.distance)) wrongs[k]=new Wrong(sc,nearest,cand,others,distance);
    }
  }
  static void examplesInto(Obj x,TCModule tm,INModuleList in,ModuleInterpreter interpreter) throws Exception {
    String name=tm.name.getName();
    var im=in.stream().filter(m->m.name.getName().equals(name)).findFirst().orElseThrow();
    TCStateDefinition tcState=null; for(TCDefinition d:tm.defs) if(d instanceof TCStateDefinition z) tcState=z;
    com.fujitsu.vdmj.in.definitions.INStateDefinition inState=null;
    for(var d:im.defs) if(d instanceof com.fujitsu.vdmj.in.definitions.INStateDefinition z) inState=z;
    interpreter.setDefaultName(name);
    Context base=new StateContext(LexLocation.ANY,"ssot examples",interpreter.getInitialContext(),interpreter.getStateContext());
    base.setThreadState(null); base.threadState.init();
    TCFieldList fields=tcState==null?new TCFieldList():tcState.fields;
    List<Conjunct> inv=inState==null||inState.invExpression==null?List.of():conjuncts(inState.invExpression,Token.EQUALSEQUALS);
    Examples ex=new Examples(base,fields,tcState==null?null:(TCRecordType)tcState.getType(),inState==null?null:inState.invPattern,inv);

    boolean all=false; Set<String> exported=new HashSet<>();
    if(tm.exports!=null) for(var e:tm.exports.exports) {
      if(e instanceof TCExportAll) all=true;
      else if(e instanceof TCExportedOperation op) for(var n2:op.nameList) exported.add(n2.getName());
    }
    List<TCImplicitOperationDefinition> ops=new ArrayList<>();
    for(TCDefinition d:tm.defs) if(d instanceof TCImplicitOperationDefinition op && (all || exported.contains(op.name.getName()))) ops.add(op);

    Map<String,String> names=new HashMap<>(); Set<String> seen=new HashSet<>();
    for(TCField f:fields) ex.collect(f.type,names,seen);
    for(var op:ops) { for(var group:op.parameterPatterns) ex.collect(group.type,names,seen); if(op.result!=null) ex.collect(op.result.type,names,seen); }
    ex.prefixes(names);

    List<List<Value>> fieldPools=new ArrayList<>(); for(TCField f:fields) fieldPools.add(ex.universe(f.type,STATE_TOKENS));
    List<Value[]> states=product(fieldPools,STATES); states.sort(Comparator.comparingInt(Explore::size));
    boolean statesCut=states.size()>=STATES;
    List<Boolean[]> invTruths=new ArrayList<>();
    for(int si=0;si<states.size();si++) {
      if((si&63)==0) checkLooseDeadline();
      invTruths.add(ex.invariant(states.get(si)));
    }
    Map<String,String> binders=new HashMap<>();
    if(tcState!=null && tcState.invPattern instanceof TCRecordPattern rp)
      for(int i=0;i<rp.plist.size() && i<fields.size();i++) if(rp.plist.get(i) instanceof TCIdentifierPattern id) binders.put(id.name.getName(),fields.get(i).tag);
    List<J> invOut=new ArrayList<>();
    for(int k=0;k<inv.size();k++) {
      String text=inv.get(k).text();
      for(var b2:binders.entrySet()) text=text.replaceAll("(?<![\\w`'])"+java.util.regex.Pattern.quote(b2.getKey())+"(?![\\w'])",java.util.regex.Matcher.quoteReplacement(b2.getValue()));
      int best=-1, bestOthers=Integer.MAX_VALUE;
      for(int i=0;i<states.size() && bestOthers>0;i++) {
        Boolean[] t=invTruths.get(i);
        if(Boolean.FALSE.equals(t[k])) { int o=untrue(t,k); if(o<bestOthers) { best=i; bestOthers=o; } }
      }
      Obj j=obj(); put(j,"text",s(text));
      if(best<0) { put(j,"state",new Nil()); put(j,"alsoFalse",new Arr(List.of())); }
      else { put(j,"state",array(Arrays.asList(states.get(best)),Explore::ex)); put(j,"alsoFalse",indices(invTruths.get(best),k)); }
      invOut.add(j);
    }
    List<Value[]> valid=new ArrayList<>(); for(int i=0;i<states.size();i++) if(allTrue(invTruths.get(i))) valid.add(states.get(i));
    put(x,"fields",array(fields,f->s(f.tag))); put(x,"inv",new Arr(invOut));
    put(x,"stateComment",tcState==null?new Nil():s(comment(tcState.location)));
    List<J> opsOut=new ArrayList<>();
    for(var op:ops) {
      checkLooseDeadline();
      var inop=im.defs.stream().filter(d->d instanceof com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition z && z.name.getName().equals(op.name.getName())).map(d->(com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition)d).findFirst().orElseThrow();
      Obj o=obj(); put(o,"name",s(op.name.getName())); put(o,"location",loc(op.location));
      try { operationExamples(o,ex,op,inop,fields,valid,statesCut); put(o,"skipped",new Nil()); }
      catch(DeadlineExceeded d2) { throw d2; }
      catch(Exception e) { put(o,"skipped",skip(e)); }
      opsOut.add(o);
    }
    put(x,"operations",new Arr(opsOut));
  }

  static void operationExamples(Obj o,Examples ex,TCImplicitOperationDefinition op,com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition inop,TCFieldList fields,List<Value[]> states,boolean statesCut) throws Exception {
    List<Param> params=new ArrayList<>();
    for(var group:inop.parameterPatterns) for(var p:group.patterns) params.add(new Param(p.toString(),p,group.type));
    Set<String> rd=new HashSet<>(), wrNames=new HashSet<>();
    if(op.externals!=null) for(var clause:op.externals) for(TCNameToken n2:clause.identifiers) (clause.mode.is(Token.READ)?rd:wrNames).add(n2.getName());
    List<Integer> ext=new ArrayList<>(), wr=new ArrayList<>();
    for(int f=0;f<fields.size();f++) { String tag=fields.get(f).tag; if(rd.contains(tag) || wrNames.contains(tag)) ext.add(f); if(wrNames.contains(tag)) wr.add(f); }
    List<Conjunct> pre=conjuncts(inop.precondition,Token.PRE), post=conjuncts(inop.postcondition,Token.POST);
    put(o,"comment",s(comment(op.name.getLocation())));
    put(o,"params",array(params,p->s(p.name()))); put(o,"result",inop.result==null?new Nil():s(inop.result.pattern.toString()));
    put(o,"fields",array(ext,f->s(fields.get(f).tag))); put(o,"writes",array(wr,f->s(fields.get(f).tag)));
    put(o,"pre",array(pre,c->s(c.text()))); put(o,"post",array(post,c->s(c.text())));

    List<List<Value>> argPools=new ArrayList<>(); for(Param p:params) argPools.add(ex.universe(p.type(),ARG_TOKENS));
    List<Value[]> argRows=product(argPools,LIMIT*LIMIT); argRows.sort(Comparator.comparingInt(Explore::size));
    EnumSet<Limit> limits=EnumSet.noneOf(Limit.class);
    List<Value> results=new ArrayList<>();
    if(inop.result==null) results.add(null);
    else {
      List<Value> u=ex.universe(inop.result.type,ARG_TOKENS);
      if(u.size()>OP_RESULTS) limits.add(Limit.results);
      results.addAll(u.subList(0,Math.min(OP_RESULTS,u.size())));
    }
    Map<String,Integer> targets=new HashMap<>();
    for(int f:wr) targets.put(fields.get(f).tag,f);
    if(inop.result!=null && inop.result.pattern instanceof com.fujitsu.vdmj.in.patterns.INIdentifierPattern id) targets.put(id.name.getName(),-1);
    List<List<Equation>> branches=inop.postcondition==null?List.of():equations(inop.postcondition,targets);

    Pairs pairs=new Pairs(sizes(states),sizes(argRows));
    if(statesCut || argRows.size()>=LIMIT*LIMIT || (long)states.size()*argRows.size()>SCENARIOS) limits.add(Limit.inputs);

    Refusals refusals=new Refusals(pre.size());
    Map<List<J>,Group> groups=new LinkedHashMap<>(); Map<String,Boolean> signatures=new HashMap<>(); Set<String> seenScenarios=new HashSet<>();
    Wrong[] wrongs=new Wrong[post.size()];
    Loose loose=null;
    int searches=0, order=0;
    for(int pi=0;pi<SCENARIOS && pairs.hasNext();pi++) {
      if((pi&15)==0) checkLooseDeadline();
      int[] pair=pairs.next();
      Value[] state=states.get(pair[0]), args=argRows.get(pair[1]);
      StringBuilder visible=new StringBuilder(); for(int f:ext) visible.append(norm(state[f],null)).append('|'); for(Value a:args) visible.append(norm(a,null)).append('|');
      if(!seenScenarios.add(visible.toString())) continue;
      Scenario sc=new Scenario(order++,state,args);
      Boolean[] truths=new Boolean[pre.size()];
      try {
        Context c=new Context(LexLocation.ANY,"ssot example pre",ex.base); bind(c,params,args,null,null,fields,state,null);
        for(int k=0;k<pre.size();k++) truths[k]=truth(pre.get(k),c);
      } catch(Exception e) { continue; }
      refusals.note(truths,sc);
      if(!allTrue(truths)) continue;
      Set<String> facts=facts(params,args,fields,ext,state);
      String signature=String.join("\u0000",new TreeSet<>(facts));
      if(signatures.containsKey(signature)) continue;
      if(searches>=SEARCHES) { limits.add(Limit.searches); continue; }
      signatures.put(signature,true); searches++;
      List<Candidate> candidates=search(ex,params,inop,post,fields,wr,sc,results);
      candidates.addAll(derived(ex,params,inop,post,fields,wr,sc,results,branches));
      List<Candidate> allowed=new ArrayList<>(); Set<String> keys=new HashSet<>();
      Set<String> known=new HashSet<>(); for(Value v:state) tokens(v,known); for(Value a:args) tokens(a,known);
      for(Candidate cand:candidates) if(cand.allowed() && keys.add(canonical(cand,wr,known))) allowed.add(cand);
      if(loose==null && allowed.size()>=2) loose=new Loose(sc,allowed.get(0),allowed.get(1));
      if(looseOnly && loose!=null) break;
      if(looseOnly) continue;
      Set<J> shapes=new LinkedHashSet<>(); for(Candidate a:allowed) shapes.add(shape(a,sc,params,wr,known));
      Group g=groups.computeIfAbsent(shapeKey(shapes),k2->new Group(k2,sc,allowed)); g.facts.add(facts); g.count++;
      if(allowed.isEmpty()) continue;
      noteWrongs(wrongs,candidates,allowed,sc,wr);
    }
    emit(o,groups,refusals,wrongs,ext,wr,limits);
    put(o,"loose",loose==null?new Nil():loose.json(ext,wr));
  }
  record Equation(int target,INExpression value) {}
  static List<List<Equation>> equations(INExpression e,Map<String,Integer> targets) {
    if(e instanceof com.fujitsu.vdmj.in.expressions.INOrExpression or) {
      List<List<Equation>> out=new ArrayList<>(equations(or.left,targets)); out.addAll(equations(or.right,targets));
      return out.size()>BRANCHES?new ArrayList<>(out.subList(0,BRANCHES)):out;
    }
    if(e instanceof com.fujitsu.vdmj.in.expressions.INAndExpression and) {
      List<List<Equation>> out=new ArrayList<>();
      for(List<Equation> a:equations(and.left,targets)) for(List<Equation> b2:equations(and.right,targets)) if(out.size()<BRANCHES) { List<Equation> x=new ArrayList<>(a); x.addAll(b2); out.add(x); }
      return out;
    }
    if(e instanceof com.fujitsu.vdmj.in.expressions.INEqualsExpression eq) {
      Equation q=equation(eq.left,eq.right,targets);
      if(q==null) q=equation(eq.right,eq.left,targets);
      return List.of(q==null?List.of():List.of(q));
    }
    return List.of(List.of());
  }
  static Equation equation(INExpression target,INExpression value,Map<String,Integer> targets) {
    if(target instanceof com.fujitsu.vdmj.in.expressions.INVariableExpression v && !v.name.isOld() && targets.containsKey(v.name.getName())) return new Equation(targets.get(v.name.getName()),value);
    return null;
  }
  static List<Candidate> derived(Examples ex,List<Param> params,com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition op,List<Conjunct> post,TCFieldList fields,List<Integer> wr,Scenario sc,List<Value> results,List<List<Equation>> branches) {
    List<Candidate> out=new ArrayList<>(); Set<String> seen=new HashSet<>();
    INPattern resultPattern=op.result==null?null:op.result.pattern;
    for(List<Equation> branch:branches) {
      if(branch.isEmpty()) continue;
      checkLooseDeadline();
      List<Value> rs=results;
      for(Equation q:branch) if(q.target()<0) {
        try {
          Context c=new Context(LexLocation.ANY,"ssot example derived result",ex.base); bind(c,params,sc.args(),null,null,fields,sc.state(),sc.state());
          Value r=q.value().eval(c); r.convertTo(op.result.type,ex.base); rs=List.of(r);
        } catch(Exception e) { rs=List.of(); }
        break;
      }
      for(Value result:rs) {
        Value[] neu=sc.state().clone(); boolean computed=true;
        for(Equation q:branch) if(q.target()>=0) {
          try {
            Context c=new Context(LexLocation.ANY,"ssot example derived",ex.base); bind(c,params,sc.args(),resultPattern,result,fields,sc.state(),neu);
            neu[q.target()]=q.value().eval(c);
          } catch(Exception e) { computed=false; break; }
        }
        if(!computed || !seen.add((result==null?"":norm(result,null))+"|"+key(neu,wr))) continue;
        Boolean[] truths=new Boolean[post.size()];
        try {
          Context c=new Context(LexLocation.ANY,"ssot example post",ex.base); bind(c,params,sc.args(),resultPattern,result,fields,sc.state(),neu);
          for(int k=0;k<post.size();k++) truths[k]=truth(post.get(k),c);
        } catch(Exception e) { continue; }
        if(allTrue(truths) && allTrue(ex.invariant(neu)) && writesTyped(ex,fields,wr,neu)) out.add(new Candidate(result,neu,truths,true));
      }
    }
    return out;
  }
  static void emit(Obj o,Map<List<J>,Group> groups,Refusals refusals,Wrong[] wrongs,List<Integer> ext,List<Integer> wr,EnumSet<Limit> limits) {
    Set<String> global=null; for(Group g:groups.values()) for(Set<String> f:g.facts) { if(global==null) global=new HashSet<>(f); else global.retainAll(f); }
    Map<Group,Set<String>> common=new LinkedHashMap<>();
    for(Group g:groups.values()) { Set<String> c=null; for(Set<String> f:g.facts) { if(c==null) c=new LinkedHashSet<>(f); else c.retainAll(f); } if(c!=null && global!=null) c.removeAll(global); common.put(g,c==null?Set.of():c); }
    List<Group> ordered=new ArrayList<>(groups.values()); ordered.sort(Comparator.comparingInt(g->g.first.order()));
    List<J> cases=new ArrayList<>();
    for(Group g:ordered.subList(0,Math.min(GROUPS,ordered.size()))) {
      List<String> facts=new ArrayList<>(common.get(g));
      facts.sort(Comparator.comparingLong(f->common.values().stream().filter(c->c.contains(f)).count()));
      Obj c=obj(); put(c,"args",array(Arrays.asList(g.first.args()),Explore::ex)); put(c,"before",array(ext,f->ex(g.first.state()[f])));
      Set<String> known=new HashSet<>(); for(Value v:g.first.state()) tokens(v,known); for(Value a:g.first.args()) tokens(a,known);
      put(c,"outcomes",array(g.outcomes.subList(0,Math.min(OUTCOMES,g.outcomes.size())),a->outcome(a,wr,known)));
      put(c,"more",n(Math.max(0,g.outcomes.size()-OUTCOMES)));
      put(c,"facts",array(facts.subList(0,Math.min(FACTS,facts.size())),Vdm::s));
      put(c,"shape",new Arr(g.key));
      put(c,"scenarios",n(g.count)); cases.add(c);
    }
    put(o,"cases",new Arr(cases)); put(o,"groups",n(groups.size()));
    List<J> refusalsOut=new ArrayList<>();
    for(int k=0;k<refusals.onlyFalse.length;k++) {
      Scenario sc=refusals.onlyFalse[k]!=null?refusals.onlyFalse[k]:refusals.firstFalse[k]; Boolean[] t=refusals.onlyFalse[k]!=null?refusals.onlyTruths[k]:refusals.firstTruths[k];
      Obj r=obj(); put(r,"conjunct",n(k));
      if(sc==null) { put(r,"args",new Nil()); put(r,"before",new Nil()); put(r,"alsoFalse",new Arr(List.of())); }
      else { put(r,"args",array(Arrays.asList(sc.args()),Explore::ex)); put(r,"before",array(ext,f->ex(sc.state()[f]))); put(r,"alsoFalse",indices(t,k)); }
      refusalsOut.add(r);
    }
    put(o,"refusals",new Arr(refusalsOut));
    List<J> wrongOut=new ArrayList<>();
    for(int k=0;k<wrongs.length;k++) {
      Wrong w=wrongs[k]; Obj r=obj(); put(r,"conjunct",n(k));
      if(w==null) { put(r,"args",new Nil()); put(r,"before",new Nil()); put(r,"allowed",new Nil()); put(r,"wrong",new Nil()); put(r,"alsoFalse",new Arr(List.of())); }
      else {
        Set<String> known=new HashSet<>(); for(Value v:w.scenario.state()) tokens(v,known); for(Value a:w.scenario.args()) tokens(a,known);
        put(r,"args",array(Arrays.asList(w.scenario.args()),Explore::ex)); put(r,"before",array(ext,f->ex(w.scenario.state()[f])));
        put(r,"allowed",array(w.allowed,a->outcome(a,wr,known))); put(r,"wrong",outcome(w.wrong,wr,known)); put(r,"alsoFalse",indices(w.wrong.post(),k));
      }
      wrongOut.add(r);
    }
    put(o,"wrongs",new Arr(wrongOut)); put(o,"limits",array(limits,l->s(l.name())));
  }
  static String comment(LexLocation at) throws Exception {
    String[] lines=lexed(at.file).lines(); List<String> out=new ArrayList<>();
    for(int i=at.startLine-2;i>=0 && lines[i].trim().startsWith("--");i--) out.add(0,lines[i].trim().substring(2).trim());
    return String.join(" ",out);
  }
  static void bind(Context c,List<Param> params,Value[] args,INPattern resultPattern,Value result,TCFieldList fields,Value[] old,Value[] neu) throws Exception {
    for(int i=0;i<params.size();i++) c.putList(params.get(i).pattern().getNamedValues(args[i],c));
    if(resultPattern!=null && result!=null) c.putList(resultPattern.getNamedValues(result,c));
    for(int f=0;f<fields.size();f++) {
      TCNameToken tag=fields.get(f).tagname;
      if(neu==null) c.put(tag,old[f]); else { c.put(tag.getOldName(),old[f]); c.put(tag,neu[f]); }
    }
  }
  static boolean writesTyped(Examples ex,TCFieldList fields,List<Integer> wr,Value[] state) {
    if(!Settings.invchecks) return true;
    try { for(int f:wr) state[f].convertTo(fields.get(f).type,ex.base); return true; }
    catch(Exception e) { return false; }
  }
  static List<Candidate> search(Examples ex,List<Param> params,com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition op,List<Conjunct> post,TCFieldList fields,List<Integer> wr,Scenario sc,List<Value> results) throws Exception {
    List<Candidate> out=new ArrayList<>(); List<Value[]> level=new ArrayList<>(); level.add(sc.state().clone());
    Set<String> seen=new HashSet<>(); seen.add(key(sc.state(),wr));
    boolean allowed=false;
    for(int depth=0;depth<=3 && !level.isEmpty();depth++) {
      if(depth==3 && allowed) break;
      for(Value[] neu:level) {
        checkLooseDeadline();
        for(Value result:results) {
          Boolean[] truths=new Boolean[post.size()];
          try {
            Context c=new Context(LexLocation.ANY,"ssot example post",ex.base); bind(c,params,sc.args(),op.result==null?null:op.result.pattern,result,fields,sc.state(),neu);
            for(int k=0;k<post.size();k++) truths[k]=truth(post.get(k),c);
          } catch(Exception e) { continue; }
          boolean ok=allTrue(truths) && allTrue(ex.invariant(neu)) && writesTyped(ex,fields,wr,neu);
          allowed|=ok; out.add(new Candidate(result,neu,truths,ok));
        }
      }
      if(depth==2 && allowed) break;
      List<Value[]> next=new ArrayList<>();
      for(Value[] v:level) {
        checkLooseDeadline();
        for(int f:wr) for(Value e:ex.edits(v[f],fields.get(f).type)) {
          if(next.size()>=FRONTIER) break;
          Value[] w=v.clone(); w[f]=e;
          if(seen.add(key(w,wr))) next.add(w);
        }
      }
      level=next;
    }
    return out;
  }
  static final Map<Integer,String> NORMS=new HashMap<>();
  static String norm(Value original,Set<String> known) {
    Value v=original.deref();
    int id=known==null && EvalCache.isEnabled()?v.contentId():ContentIds.NONE;
    if(id==ContentIds.NONE) return spelled(v,known);
    String done=NORMS.get(id);
    if(done==null) {
      if(NORMS.size()>=1<<18) NORMS.clear();
      NORMS.put(id,done=spelled(v,null));
    }
    return done;
  }
  static String spelled(Value v,Set<String> known) {
    return switch(v) {
      case TokenValue z -> known==null || known.contains(z.toString())?z.toString():"*";
      case SetValue z -> "{"+z.values.stream().map(x->norm(x,known)).sorted().collect(java.util.stream.Collectors.joining(","))+"}";
      case MapValue z -> "{"+z.values.entrySet().stream().map(e->norm(e.getKey(),known)+"|->"+norm(e.getValue(),known)).sorted().collect(java.util.stream.Collectors.joining(","))+"}";
      case SeqValue z -> "["+z.values.stream().map(x->norm(x,known)).collect(java.util.stream.Collectors.joining(","))+"]";
      case TupleValue z -> "("+z.values.stream().map(x->norm(x,known)).collect(java.util.stream.Collectors.joining(","))+")";
      case RecordValue z -> z.type.name.getName()+"("+z.fieldmap.stream().map(f->norm(f.value,known)).collect(java.util.stream.Collectors.joining(","))+")";
      default -> v.toString();
    };
  }
  static String key(Value[] state,List<Integer> wr) { StringBuilder k=new StringBuilder(); for(int f:wr) k.append(norm(state[f],null)).append('|'); return k.toString(); }
  static String canonical(Candidate c,List<Integer> wr,Set<String> known) {
    StringBuilder k=new StringBuilder(c.result()==null?"":norm(c.result(),known)).append('|');
    for(int f:wr) k.append(norm(c.state()[f],known)).append('|');
    return k.toString();
  }
  static J shape(Candidate c,Scenario sc,List<Param> params,List<Integer> wr,Set<String> known) {
    Value r=c.result()==null?null:c.result().deref();
    J result;
    if(r==null) result=new Nil();
    else if(r instanceof QuoteValue q) result=put(tagged("quote"),"value",s(q.value));
    else if(r instanceof BooleanValue z) result=put(tagged("bool"),"value",b(z.value));
    else {
      J same=null; for(int i=0;i<params.size();i++) if(sc.args()[i].equals(c.result())) { same=paramShape(params.get(i).name()); break; }
      Set<String> mine=new HashSet<>(); tokens(r,mine);
      result=same!=null?same:freshShape(!mine.isEmpty() && !known.containsAll(mine));
    }
    List<J> writes=new ArrayList<>();
    for(int f:wr) {
      Value a=sc.state()[f].deref(), b2=c.state()[f].deref(); String kind;
      if(a.equals(b2)) kind="same";
      else if(a instanceof SetValue p && b2 instanceof SetValue q) {
        boolean grew=q.values.stream().anyMatch(v->!p.values.contains(v)), shrank=p.values.stream().anyMatch(v->!q.values.contains(v));
        kind=grew&&shrank?"both":grew?"grew":"shrank";
      } else if(a instanceof MapValue p && b2 instanceof MapValue q) {
        boolean grew=q.values.keySet().stream().anyMatch(k->!p.values.containsKey(k)), shrank=p.values.keySet().stream().anyMatch(k->!q.values.containsKey(k));
        kind=grew&&shrank?"both":grew?"grew":shrank?"shrank":"changed";
      } else kind="changed";
      writes.add(s(kind));
    }
    return outcomeShape(result,writes);
  }
  static J outcome(Candidate c,List<Integer> wr,Set<String> known) {
    Obj x=obj(); put(x,"result",c.result()==null?new Nil():ex(c.result())); put(x,"after",array(wr,f->ex(c.state()[f])));
    Set<String> mine=new HashSet<>(); if(c.result()!=null) tokens(c.result(),mine); for(int f:wr) tokens(c.state()[f],mine);
    put(x,"fresh",b(!known.containsAll(mine))); return x;
  }
  static Set<String> facts(List<Param> params,Value[] args,TCFieldList fields,List<Integer> ext,Value[] state) {
    Set<String> out=new LinkedHashSet<>();
    for(int i=0;i<params.size();i++) {
      String p=params.get(i).name(), key=typeKey(params.get(i).type()); Value v=args[i];
      Value d=v.deref();
      if(d instanceof QuoteValue q) out.add(p+" = "+q.value);
      if(d instanceof BooleanValue z) out.add(z.value?p:"not "+p);
      for(int f:ext) {
        String name=fields.get(f).tag; TCType t=bare(fields.get(f).type); Value fv=state[f].deref();
        if(t instanceof TCSetType s && typeKey(s.setof).equals(key) && fv instanceof SetValue set) out.add(p+(set.values.contains(v)?" ∈ ":" ∉ ")+name);
        if(t instanceof TCMapType m && fv instanceof MapValue map) {
          if(typeKey(m.from).equals(key)) {
            boolean in=map.values.containsKey(v); out.add(p+(in?" ∈ dom ":" ∉ dom ")+name);
            if(in) for(int j=0;j<params.size();j++) if(j!=i && typeKey(params.get(j).type()).equals(typeKey(m.to)))
              out.add(name+"("+p+")"+(map.values.get(v).equals(args[j])?" = ":" ≠ ")+params.get(j).name());
          }
          if(typeKey(m.to).equals(key) && !typeKey(m.from).equals(key)) out.add(p+(map.values.containsValue(v)?" ∈ rng ":" ∉ rng ")+name);
        }
      }
      for(int j=i+1;j<params.size();j++) if(typeKey(params.get(j).type()).equals(key) && !(d instanceof QuoteValue) && !(d instanceof BooleanValue))
        out.add(p+(v.equals(args[j])?" = ":" ≠ ")+params.get(j).name());
      for(int f:ext) for(int g:ext) {
        if(g<=f) continue;
        TCType tf=bare(fields.get(f).type), tg=bare(fields.get(g).type);
        if(tf instanceof TCMapType mf && tg instanceof TCMapType mg && typeKey(mf.from).equals(key) && typeKey(mg.from).equals(key) && typeKey(mf.to).equals(typeKey(mg.to))
          && state[f].deref() instanceof MapValue a && state[g].deref() instanceof MapValue b2 && a.values.containsKey(v) && b2.values.containsKey(v))
          out.add(fields.get(g).tag+"("+p+")"+(a.values.get(v).equals(b2.values.get(v))?" = ":" ≠ ")+fields.get(f).tag+"("+p+")");
      }
    }
    return out;
  }
  static Map<String,Map<String,String>> lawSamples() throws Exception {
    Map<String,Map<String,String>> out=new HashMap<>();
    if(samplesFile==null) return out;
    for(String line:java.nio.file.Files.readAllLines(java.nio.file.Path.of(samplesFile))) {
      if(line.isBlank()) continue;
      String[] f=line.split("\t",3);
      out.computeIfAbsent(f[0],k->new HashMap<>()).put(f[1],f[2]);
    }
    return out;
  }
  static void useLawSamples(ProofObligation p,StrategyResults values,Map<String,Map<String,String>> samples,ModuleInterpreter interpreter) throws Exception {
    if(p.kind!=POType.FUNC_POST_CONDITION) return;
    Map<String,String> byParameter=samples.get(p.name.split(";")[0].trim());
    if(byParameter==null) return;
    for(String key:new ArrayList<>(values.possibleValues.keySet())) {
      String expression=byParameter.get(key.split(":",2)[0]);
      if(expression==null) continue;
      Value set=checked(interpreter,p.location.module,expression,List.of(),Map.of()).deref();
      if(!(set instanceof SetValue sv)) throw new IllegalStateException("Sample for "+key+" is not a set");
      ValueList list=new ValueList();
      list.addAll(sv.values);
      values.possibleValues.put(key,list);
    }
  }
  static String poCacheKey(PoIndex idx, ProofObligation p) throws Exception {
    String modName = p.location.module;
    Set<String> reach = idx.reachByMod().getOrDefault(modName, Set.of(modName));
    List<DefEntry> entries = new ArrayList<>();
    for (String mn : reach) {
      List<DefEntry> list = idx.entriesByMod().get(mn);
      if (list != null) entries.addAll(list);
    }
    Set<String> tokens = new HashSet<>();
    addIdentTokens(p.getSource(), tokens);
    addIdentTokens(p.name, tokens);
    boolean[] included = new boolean[entries.size()];
    boolean changed = true;
    while (changed) {
      changed = false;
      for (int i = 0; i < entries.size(); i++) {
        if (included[i]) continue;
        DefEntry e = entries.get(i);
        boolean match = e.isState() && e.mod().equals(modName);
        if (!match) {
          for (String n : e.names()) {
            if (tokens.contains(n)) { match = true; break; }
          }
        }
        if (match) {
          included[i] = true;
          changed = true;
          addIdentTokens(e.text(), tokens);
        }
      }
    }
    List<String> defs = new ArrayList<>();
    for (int i = 0; i < entries.size(); i++) {
      if (!included[i]) continue;
      DefEntry e = entries.get(i);
      defs.add(e.mod() + "\0" + e.def().getClass().getName() + "\0" + e.text());
    }
    Collections.sort(defs);
    StringBuilder key = new StringBuilder();
    key.append("po-v4\0").append(WHOLE_WORK).append('\0').append(PART_WORK).append('\0').append(modName).append('\0').append(p.kind.name()).append('\0')
       .append(p.name).append('\0').append(invariantsAssumed).append('\0').append(p.getSource()).append('\0');
    for (String d : defs) key.append(d).append('\0');
    return sha256Hex(key.toString());
  }

  static final Map<String,RawJson> PO_MEM_CACHE=new HashMap<>();
  static RawJson poCacheGet(String dir,String key) {
    RawJson known=PO_MEM_CACHE.get(key);
    if(known!=null) return known;
    java.nio.file.Path path=java.nio.file.Path.of(dir,"vdmpo-"+key+".json");
    if(!java.nio.file.Files.exists(path)) return null;
    try {
      RawJson loaded=new RawJson(java.nio.file.Files.readString(path,java.nio.charset.StandardCharsets.UTF_8));
      poRemember(key,loaded);
      return loaded;
    } catch(IOException ignored) {
      return null;
    }
  }
  static void poRemember(String key,RawJson raw) {
    if(PO_MEM_CACHE.size()>=8192) PO_MEM_CACHE.clear();
    PO_MEM_CACHE.put(key,raw);
  }
  static void poCachePut(String dir,String key,RawJson raw) {
    poRemember(key,raw);
    try {
      java.nio.file.Path root=java.nio.file.Path.of(dir);
      java.nio.file.Files.createDirectories(root);
      java.nio.file.Path tmp=root.resolve(".vdmpo-"+key+"."+ProcessHandle.current().pid()+"."+System.nanoTime()+".tmp");
      java.nio.file.Files.writeString(tmp,raw.raw(),java.nio.charset.StandardCharsets.UTF_8);
      try {
        java.nio.file.Files.move(tmp,root.resolve("vdmpo-"+key+".json"),java.nio.file.StandardCopyOption.ATOMIC_MOVE,java.nio.file.StandardCopyOption.REPLACE_EXISTING);
      } catch(IOException ignored) {
        java.nio.file.Files.deleteIfExists(tmp);
      }
    } catch(IOException ignored) {
    }
  }
  static final long WHOLE_WORK=1_000_000L, PART_WORK=100_000L, OUTER_FLOOR=1_000L, OBLIGATION_MILLIS=30_000L;
  static final Set<Integer> UNEVALUABLE=Set.of(4,4024,4051);
  static final class Tally {
    BigInteger total=BigInteger.ONE; long tried=0, effective=0; boolean reached=false, truncated=false; String abort=null;
  }
  static abstract class Probe extends INExpression {
    final INExpression body; final Tally tally;
    Probe(INExpression body,Tally tally) { super(body.location); this.body=body; this.tally=tally; }
    public String toString() { return body.toString(); }
    public <R,S> R apply(INExpressionVisitor<R,S> visitor,S arg) { return body.apply(visitor,arg); }
  }
  static final class Input extends Probe {
    final EvalCache cache=new EvalCache();
    Input(INExpression body,Tally tally) { super(body,tally); }
    public Value eval(Context ctxt) {
      tally.tried++; tally.reached=false;
      EvalCache.Frame frame=cache.open(ctxt);
      if(frame!=null) {
        Value known=frame.find();
        if(known!=null) {
          tally.reached=frame.flag();
          if(tally.reached) tally.effective++;
          frame.hit();
          breakpoint.check(location,ctxt);
          return known;
        }
        frame.push();
      }
      Value result=null;
      try { return result=body.eval(ctxt); }
      catch(ContextException e) { if(UNEVALUABLE.contains(e.number) && tally.abort==null) tally.abort=e.rawMessage; throw e; }
      finally {
        if(tally.reached) tally.effective++;
        if(frame!=null) frame.pop(result instanceof BooleanValue z && !z.value?null:result,tally.reached);
      }
    }
  }
  static final class Claim extends Probe {
    Claim(INExpression body,Tally tally) { super(body,tally); }
    public Value eval(Context ctxt) { tally.reached=true; return body.eval(ctxt); }
  }
  static final class Refuted extends RuntimeException {
    Refuted() { super(null,null,false,false); }
  }
  static final class Covered extends INExpression {
    final INForAllExpression source; final Input input; final Tally tally;
    Covered(INForAllExpression source,Input input,Tally tally) { super(source.location); this.source=source; this.input=input; this.tally=tally; }
    public String toString() { return source.toString(); }
    public <R,S> R apply(INExpressionVisitor<R,S> visitor,S arg) { return visitor.caseForAllExpression(source,arg); }
    public Value eval(Context ctxt) {
      INBindingGlobals globals=INBindingGlobals.getInstance();
      Context counterexample=globals.getCounterexample(), witness=globals.getWitness();
      long tried=tally.tried, effective=tally.effective; String abort=tally.abort;
      EvalCache.Coverage all=EvalCache.isEnabled() && source.bindsUsed?cover(ctxt):null;
      tally.tried=tried; tally.effective=effective; tally.abort=abort;
      if(all!=null && globals.getCounterexample()==counterexample) {
        tally.tried+=all.count; tally.effective+=all.flagged;
        return all.undefined || source.globals!=null && !source.bindList.hasAllValues()?new UndefinedValue():new BooleanValue(true);
      }
      globals.setCounterexample(null); globals.setCounterexample(counterexample);
      globals.setWitness(null); globals.setWitness(witness);
      return source.eval(ctxt);
    }
    EvalCache.Coverage cover(Context ctxt) {
      try {
        List<List<NameValuePairList>> choices=new ArrayList<>();
        for(INMultipleBind bind:source.bindList) {
          ValueList values=bind.getBindValues(ctxt,false);
          for(INPattern p:bind.plist) {
            Quantifier q=new Quantifier(p,values);
            int size=q.size(ctxt,false);
            if(size==0) return null;
            List<NameValuePairList> pairs=new ArrayList<>(size);
            for(int i=0;i<size;i++) pairs.add(q.get(i));
            choices.add(pairs);
          }
        }
        return input.cache.cover(ctxt,choices,choice->{
          Context inner=new Context(location,"forall",ctxt);
          for(int q=0;q<choice.length;q++) for(NameValuePair pair:choices.get(q).get(choice[q])) inner.put(pair.name,pair.value);
          if(input.eval(inner) instanceof BooleanValue z && !z.value) throw new Refuted();
        });
      }
      catch(Refuted | ValueException | PatternMatchException e) { return null; }
      catch(ContextException e) { if(e.isUserCancel()) throw e; return null; }
    }
  }
  record Frame(String before,String after,Set<String> writes) {
    boolean mentioned(INExpression e) {
      Set<String> tokens=new HashSet<>();
      addIdentTokens(e.toString(),tokens);
      return tokens.contains(after);
    }
    static TCNameToken named(INMultipleBindList binds,String name) {
      for(INMultipleBind bind:binds) for(INPattern p:bind.plist) if(p instanceof INIdentifierPattern id && id.name.getName().equals(name)) return id.name;
      return null;
    }
  }
  static Frame frame(TCModuleList tc,ProofObligation p) {
    String module=p.location.module, name=p.name.split(";")[0].trim();
    for(TCModule m:tc) if(m.name.getName().equals(module)) {
      TCStateDefinition state=null;
      for(TCDefinition d:m.defs) if(d instanceof TCStateDefinition z) state=z;
      if(state==null) return null;
      for(TCDefinition d:m.defs) if(d.name!=null && d.name.getName().equals(name)) {
        Set<String> writes=new HashSet<>();
        TCStatement body;
        if(d instanceof TCImplicitOperationDefinition op) {
          body=op.body;
          if(op.externals!=null) for(var clause:op.externals) if(!clause.mode.is(Token.READ)) for(TCNameToken field:clause.identifiers) writes.add(field.getName());
        }
        else if(d instanceof TCExplicitOperationDefinition op) body=op.body;
        else return null;
        writes.addAll(assigned(body,module,state));
        String own=state.name.getName();
        return p.kind==POType.OP_SATISFIABILITY?new Frame("oldstate","newstate",writes):new Frame("old"+own,own,writes);
      }
    }
    return null;
  }
  static final class Framed extends Probe {
    final TCNameToken before, after; final Set<String> writes; final boolean outside;
    Framed(INExpression body,Tally tally,TCNameToken before,TCNameToken after,Set<String> writes,boolean outside) {
      super(body,tally); this.before=before; this.after=after; this.writes=writes; this.outside=outside;
    }
    public Value eval(Context ctxt) {
      RecordValue from=(RecordValue)ctxt.lookup(before).deref(), to=(RecordValue)ctxt.lookup(after).deref();
      FieldMap kept=new FieldMap();
      for(FieldValue f:to.fieldmap) kept.add(f.name,writes.contains(f.name)?f.value:from.fieldmap.get(f.name),f.comparable);
      RecordValue state;
      RecordValue[] sources=new RecordValue[kept.size()];
      for(int i=0;i<sources.length;i++) sources[i]=writes.contains(to.fieldmap.get(i).name)?to:from;
      EvalCache.compose(kept,sources);
      try { state=new RecordValue(to.type,kept,ctxt); }
      catch(ValueException | ContextException e) {
        if(!(e instanceof ValueException v && v.number==4079)) { EvalCache.whole(from); EvalCache.whole(to); }
        return new BooleanValue(outside);
      }
      ctxt.put(after,state);
      return body.eval(ctxt);
    }
  }
  static final class SampledForAll extends INExpression {
    final INForAllExpression source; final INExpression predicate; final long limit; final Random random; final Tally tally;
    SampledForAll(INForAllExpression source,INExpression predicate,long limit,Random random,Tally tally) {
      super(source.location); this.source=source; this.predicate=predicate; this.limit=limit; this.random=random; this.tally=tally;
    }
    public String toString() { return source.toString(); }
    public <R,S> R apply(INExpressionVisitor<R,S> visitor,S arg) { return visitor.caseForAllExpression(source,arg); }
    public Value eval(Context ctxt) {
      breakpoint.check(location,ctxt);
      try {
        List<Quantifier> quantifiers=new ArrayList<>();
        for(INMultipleBind bind:source.bindList) {
          ValueList values=bind.getBindValues(ctxt,false);
          for(INPattern p:bind.plist) quantifiers.add(new Quantifier(p,values));
        }
        int[] sizes=new int[quantifiers.size()];
        for(int i=0;i<sizes.length;i++) if((sizes[i]=quantifiers.get(i).size(ctxt,false))==0) return new UndefinedValue();
        Tuples order=new Tuples(sizes,limit,random);
        for(int[] tuple=order.next();tuple!=null;tuple=order.next()) {
          Context inner=bound(quantifiers,tuple,ctxt);
          if(inner==null) continue;
          long effective=tally.effective;
          Value result=predicate.eval(inner);
          if(tally.effective>effective) order.hit(tuple);
          if(result.isDefined() && !result.boolValue(ctxt)) {
            if(source.globals!=null) source.globals.setCounterexample(inner);
            return new BooleanValue(false);
          }
        }
        return new UndefinedValue();
      } catch(ValueException e) { return abort(e); }
    }
    Context bound(List<Quantifier> quantifiers,int[] tuple,Context outer) {
      Context inner=new Context(location,"forall",outer);
      try {
        for(int i=0;i<tuple.length;i++) for(NameValuePair pair:quantifiers.get(i).get(tuple[i])) {
          Value known=inner.get(pair.name);
          if(known==null) inner.put(pair.name,pair.value);
          else if(!known.equals(pair.value)) return null;
        }
        return inner;
      } catch(PatternMatchException e) { return null; }
    }
  }
  static final class Costs extends INLeafExpressionVisitor<BigInteger,List<BigInteger>,StrategyResults> {
    Costs() {
      super(false);
      visitorSet=new INVisitorSet<>() {
        protected void setVisitors() { expressionVisitor=Costs.this; }
        protected List<BigInteger> newCollection() { return new ArrayList<>(); }
      };
    }
    protected List<BigInteger> newCollection() { return new ArrayList<>(); }
    public List<BigInteger> caseExpression(INExpression node,StrategyResults values) { return newCollection(); }
    public List<BigInteger> caseForAllExpression(INForAllExpression node,StrategyResults values) { return List.of(candidates(node.bindList,node.bindsUsed,values).multiply(work(node.predicate,values))); }
    public List<BigInteger> caseExistsExpression(INExistsExpression node,StrategyResults values) { return List.of(candidates(node.bindList,node.bindsUsed,values).multiply(work(node.predicate,values))); }
  }
  static final class TypeBinds extends INLeafExpressionVisitor<String,List<String>,Object> {
    TypeBinds() {
      super(false);
      visitorSet=new INVisitorSet<>() {
        protected void setVisitors() { expressionVisitor=TypeBinds.this; }
        protected List<String> newCollection() { return new ArrayList<>(); }
      };
    }
    protected List<String> newCollection() { return new ArrayList<>(); }
    public List<String> caseExpression(INExpression node,Object arg) { return newCollection(); }
    public List<String> caseForAllExpression(INForAllExpression node,Object arg) { return within(node.bindList,node.bindsUsed,node.predicate); }
    public List<String> caseExistsExpression(INExistsExpression node,Object arg) { return within(node.bindList,node.bindsUsed,node.predicate); }
    List<String> within(INMultipleBindList binds,boolean used,INExpression predicate) {
      List<String> keys=new ArrayList<>(predicate.apply(this,null));
      if(used) for(INMultipleBind bind:binds) if(bind instanceof INMultipleTypeBind t && t.setter!=null) keys.add(t.setter.toString());
      return keys;
    }
  }
  static final Costs COSTS=new Costs();
  static final TypeBinds TYPE_BINDS=new TypeBinds();
  static BigInteger work(INExpression e,StrategyResults values) {
    BigInteger sum=BigInteger.ZERO;
    for(BigInteger part:e.apply(COSTS,values)) sum=sum.add(part);
    return sum.max(BigInteger.ONE);
  }
  static BigInteger candidates(INMultipleBindList binds,boolean used,StrategyResults values) {
    BigInteger product=BigInteger.ONE;
    if(!used) return product;
    for(INMultipleBind bind:binds) if(bind instanceof INMultipleTypeBind t && t.setter!=null) {
      ValueList list=values.possibleValues.get(t.setter.toString());
      if(list!=null) product=product.multiply(BigInteger.valueOf(list.size()).pow(t.plist.size()));
    }
    return product;
  }
  static final class Plan {
    final StrategyResults values; final Tally tally; final Random random; final Frame frame;
    TCNameToken before=null, after=null;
    Plan(StrategyResults values,Tally tally,Random random,Frame frame) { this.values=values; this.tally=tally; this.random=random; this.frame=frame; }
    void enter(INMultipleBindList binds) {
      if(frame==null) return;
      if(before==null) before=Frame.named(binds,frame.before());
      if(after==null) after=Frame.named(binds,frame.after());
    }
    INExpression inputs(INExpression e,BigInteger allowance) {
      if(e instanceof INForAllExpression f && f.bindList.stream().allMatch(b->b instanceof INMultipleTypeBind)) {
        tally.total=tally.total.multiply(candidates(f.bindList,f.bindsUsed,values));
        return quantified(f,allowance,this::inputs);
      }
      return new Input(claim(e,allowance),tally);
    }
    INExpression claim(INExpression e,BigInteger allowance) {
      if(before!=null && after!=null && !(e instanceof INImpliesExpression i && !frame.mentioned(i.left))) {
        TCNameToken changed=after;
        after=null;
        INExpression body=claimed(e,allowance);
        return new Framed(body,tally,before,changed,frame.writes(),true);
      }
      return claimed(e,allowance);
    }
    INExpression claimed(INExpression e,BigInteger allowance) {
      if(e instanceof INForAllExpression f) return quantified(f,allowance,this::claim);
      if(e instanceof INImpliesExpression i) {
        BigInteger half=allowance.shiftRight(1).max(BigInteger.ONE);
        if(work(i,values).compareTo(allowance)>0) narrow(i.left,half);
        return new INImpliesExpression(i.left,i.op,claim(i.right,allowance.subtract(work(i.left,values)).max(half)));
      }
      narrow(e,allowance);
      if(e instanceof INExistsExpression x) {
        TCNameToken changed=before==null?null:Frame.named(x.bindList,frame.after());
        INExpression predicate=changed==null?x.predicate:new Framed(x.predicate,tally,before,changed,frame.writes(),false);
        INExistsExpression copy=new INExistsExpression(x.location,x.bindList,predicate,x.bindsUsed);
        copy.globals=x.globals;
        return new Claim(copy,tally);
      }
      return new Claim(e,tally);
    }
    INExpression quantified(INForAllExpression f,BigInteger allowance,java.util.function.BiFunction<INExpression,BigInteger,INExpression> within) {
      enter(f.bindList);
      BigInteger space=candidates(f.bindList,f.bindsUsed,values), inner=work(f.predicate,values);
      if(space.signum()==0 || space.multiply(inner).compareTo(allowance)<=0) {
        INForAllExpression copy=new INForAllExpression(f.location,f.bindList,within.apply(f.predicate,space.signum()==0?allowance:allowance.divide(space)),f.bindsUsed);
        copy.globals=f.globals;
        return copy.predicate instanceof Input input?new Covered(copy,input,tally):copy;
      }
      tally.truncated=true;
      BigInteger floor=space.min(BigInteger.valueOf(OUTER_FLOOR)).min(allowance);
      BigInteger share=inner.min(allowance.divide(floor)).max(BigInteger.ONE);
      long limit=space.min(allowance.divide(share)).max(BigInteger.ONE).longValueExact();
      return new SampledForAll(f,within.apply(f.predicate,share),limit,random,tally);
    }
    void narrow(INExpression e,BigInteger allowance) {
      while(work(e,values).compareTo(allowance)>0) {
        String widest=null; int size=1;
        for(String key:e.apply(TYPE_BINDS,null)) {
          ValueList list=values.possibleValues.get(key);
          if(list!=null && list.size()>size) { widest=key; size=list.size(); }
        }
        if(widest==null) return;
        ValueList kept=new ValueList(), list=values.possibleValues.get(widest);
        for(int i=0;i<list.size();i+=2) kept.add(list.get(i));
        values.possibleValues.put(widest,kept);
        tally.truncated=true;
      }
    }
  }
  record Answer(J json,boolean repeatable) {}
  static J notRun(J reason) { return put(tagged("notRun"),"reason",reason); }
  static Obj unsupported(String message) { return put(tagged("unsupported"),"message",s(message)); }
  static J proved(String by,String qualifier) { return put(put(tagged("proved"),"by",s(by)),"qualifier",s(qualifier)); }
  static J coverage(Tally t,long tried) {
    return put(put(put(obj(),"total",s(t.total.toString())),"tried",n(tried)),"effective",n(Math.min(tried,t.effective)));
  }
  static J stopped(Tally t,Obj cause) {
    long finished=Math.max(0,t.tried-1);
    return finished==0?notRun(cause):put(put(tagged("partial"),"cause",cause),"coverage",coverage(t,finished));
  }
  static J obligations(TCModuleList tc,CompiledUnit unit,String cacheDir) throws Exception {
    List<Question> questions=questions(tc);
    String dir=samplesFile==null && timeoutMillis<=0?cacheDir:null;
    PoIndex index=null;
    if(dir!=null && !questions.isEmpty()) {
      index=unit!=null && unit.poIndex!=null?unit.poIndex:buildPoIndex(tc);
      if(unit!=null) unit.poIndex=index;
    }
    Map<ProofObligation,J> answers=new IdentityHashMap<>();
    Map<ProofObligation,String> keys=new IdentityHashMap<>();
    ProofObligationList open=new ProofObligationList();
    for(Question q:questions) {
      ProofObligation p=q.po();
      if(q.coverage()!=null && q.coverage().covered()) { answers.put(p,proved("types",null)); continue; }
      if(!q.errors().isEmpty()) { answers.put(p,notRun(put(tagged("malformed"),"errors",new Arr(q.errors())))); continue; }
      if(!p.isCheckable) { answers.put(p,notRun(unsupported(p.message))); continue; }
      if(dir!=null) {
        String key=poCacheKey(index,p);
        RawJson hit=poCacheGet(dir,key);
        if(hit!=null) { answers.put(p,hit); continue; }
        keys.put(p,key);
      }
      open.add(p);
    }
    if(!open.isEmpty()) for(var e:ask(tc,open).entrySet()) {
      J json=e.getValue().json();
      String key=keys.get(e.getKey());
      if(key!=null && e.getValue().repeatable()) {
        StringBuilder text=new StringBuilder(); json(text,json);
        poCachePut(dir,key,new RawJson(text.toString()));
      }
      answers.put(e.getKey(),json);
    }
    return array(questions,q->put(question(q),"answer",answers.get(q.po())));
  }
  static Map<ProofObligation,Answer> ask(TCModuleList tc,ProofObligationList open) throws Exception {
    Map<ProofObligation,Answer> answers=new IdentityHashMap<>();
    ModuleInterpreter it=interpreter(tc,executable(tc));
    it.setDefaultName(tc.get(0).name.getName());
    QCConsole.setQuiet(true); QCConsole.setVerbose(false);
    boolean invchecks=Settings.invchecks;
    if(invariantsAssumed) Settings.invchecks=false;
    try {
      QuickCheck qc=new QuickCheck();
      List<String> options=new ArrayList<>(List.of("-finite:size","1024","-fixed:size","20"));
      qc.loadStrategies(options);
      if(qc.hasErrors() || !options.isEmpty()) throw new IllegalStateException("QuickCheck strategies failed to load");
      ProofObligationList chosen=qc.getPOs(open,List.of(),List.of(".*"));
      if(qc.hasErrors() || !qc.initStrategies()) throw new IllegalStateException("QuickCheck initialization failed");
      Map<String,Map<String,String>> samples=lawSamples();
      Map<String,Candidates> builders=new HashMap<>();
      for(ProofObligation p:chosen) answers.put(p,answer(qc,p,samples,it,builders,frame(tc,p)));
      for(ProofObligation p:open) if(!answers.containsKey(p)) answers.put(p,new Answer(notRun(unsupported("QuickCheck did not select this obligation")),true));
      return answers;
    } finally { Settings.invchecks=invchecks; }
  }
  record Attempt(Answer answer,boolean settled,long effective) {}
  static Candidates builder(String module,ModuleInterpreter it) throws Exception {
    String home=it.getDefaultName();
    try {
      it.setDefaultName(module);
      Context base=new StateContext(LexLocation.ANY,"ssot candidates",it.getInitialContext(),it.getStateContext());
      base.setThreadState(null); base.threadState.init();
      return new Candidates(base);
    } finally { it.setDefaultName(home); }
  }
  static Set<String> outermost(INExpression whole) {
    Set<String> keys=new HashSet<>();
    for(INExpression e=whole;e instanceof INForAllExpression f;e=f.predicate)
      for(INMultipleBind bind:f.bindList) if(bind instanceof INMultipleTypeBind t && t.setter!=null) keys.add(t.setter.toString());
    return keys;
  }
  static Map<String,ValueList> widened(StrategyResults values,Candidates builder,Set<String> far,Frame frame) {
    Map<String,ValueList> out=new HashMap<>(values.possibleValues);
    for(INBindingOverride bind:values.binds) {
      ValueList given=values.possibleValues.get(bind.toString());
      if(given==null) continue;
      try {
        TCType type=bind.getType(builder.base);
        ValueList list=new ValueList();
        boolean after=frame!=null && bind.toString().split(":",2)[0].equals(frame.after());
        list.addAll(after?builder.after(type,given,frame.writes()):far.contains(bind.toString())?builder.far(type,given):builder.shallow(type,given));
        out.put(bind.toString(),list);
      } catch(Exception e) { }
    }
    return out;
  }
  static Answer answer(QuickCheck qc,ProofObligation p,Map<String,Map<String,String>> samples,ModuleInterpreter it,Map<String,Candidates> builders,Frame frame) throws Exception {
    qc.resetErrors();
    StrategyResults values=qc.getValues(p);
    if(qc.hasErrors()) return new Answer(notRun(unsupported("QuickCheck could not generate bindings")),true);
    if(!p.isCheckable) return new Answer(notRun(unsupported(p.message)),true);
    String home=it.getDefaultName();
    try { useLawSamples(p,values,samples,it); } finally { it.setDefaultName(home); }
    if(values.updater!=null || values.hasAllValues || invariantsAssumed || samplesFile!=null) return attempt(qc,p,values,values.possibleValues,frame).answer();
    Candidates builder=builders.get(p.location.module);
    if(builder==null) builders.put(p.location.module,builder=builder(p.location.module,it));
    Attempt near=attempt(qc,p,values,widened(values,builder,Set.of(),frame),frame);
    if(near.settled() || near.effective()>0) return near.answer();
    Attempt far=attempt(qc,p,values,widened(values,builder,outermost(values.inExpression),frame),frame);
    return far.settled() || far.effective()>0?far.answer():near.answer();
  }
  static Attempt attempt(QuickCheck qc,ProofObligation p,StrategyResults given,Map<String,ValueList> lists,Frame frame) throws Exception {
    Tally tally=new Tally();
    StrategyResults values=given;
    if(given.updater==null) { values=new StrategyResults(new HashMap<>(lists),given.hasAllValues); values.setDetails(given.inExpression,given.binds); }
    List<String> empty=values.possibleValues.entrySet().stream().filter(e->e.getValue().isEmpty()).map(e->e.getKey().split(":",2)[0]).sorted().toList();
    StrategyResults run=values;
    if(values.updater==null) {
      BigInteger work=work(values.inExpression,values);
      BigInteger allowance=BigInteger.valueOf(work.compareTo(BigInteger.valueOf(WHOLE_WORK))<=0?WHOLE_WORK:PART_WORK);
      INExpression planned=new Plan(values,tally,new Random(p.getSource().hashCode()),frame).inputs(values.inExpression,allowance);
      run=new StrategyResults(values.possibleValues,values.hasAllValues && !tally.truncated);
      run.setDetails(planned,values.binds);
    }
    ConsoleExecTimer timer=new ConsoleExecTimer(timeoutMillis>0?timeoutMillis:OBLIGATION_MILLIS);
    timer.start();
    try { qc.checkObligation(p,run); }
    finally { timer.interrupt(); timer.join(); Breakpoint.setExecInterrupt(0); }
    Answer answer=switch(p.status) {
      case PROVABLE -> new Answer(proved("search",p.qualifier),true);
      case FAILED -> new Answer(refuted(p),true);
      case TIMEOUT -> new Answer(stopped(tally,tagged("time")),false);
      case MAYBE -> new Answer(
        tally.abort!=null?stopped(tally,put(tagged("unevaluable"),"message",s(tally.abort)))
        :tally.tried==0 && !empty.isEmpty()?notRun(put(tagged("noCandidates"),"names",array(empty,Vdm::s)))
        :tally.truncated?put(put(tagged("partial"),"cause",tagged("budget")),"coverage",coverage(tally,tally.tried))
        :put(tagged("exhausted"),"coverage",coverage(tally,tally.tried)),true);
      default -> new Answer(notRun(unsupported(p.message)),true);
    };
    return new Attempt(answer,p.status!=POStatus.MAYBE,tally.effective);
  }
  static J refuted(ProofObligation p) {
    Obj bindings=obj();
    if(p.counterexample!=null) p.counterexample.entrySet().stream().sorted(Map.Entry.comparingByKey()).forEach(e->put(bindings,e.getKey().toString(),s(e.getValue().toString())));
    return put(put(tagged("refuted"),"counterexample",bindings),"message",s(p.message!=null?p.message:p.qualifier));
  }
}
