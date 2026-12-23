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
import com.fujitsu.vdmj.in.expressions.INExpression;
import com.fujitsu.vdmj.in.patterns.INPattern;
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

public class Vdm {
  // A small JSON boundary algebra; all compiler data stays in VDMJ's typed models.
  sealed interface J permits Obj, Arr, Str, Num, Bool, Nil, RawJson {}
  record Obj(LinkedHashMap<String,J> fields) implements J {}
  record Arr(List<J> items) implements J {}
  record Str(String value) implements J {}
  record Num(Number value) implements J {}
  record Bool(boolean value) implements J {}
  record Nil() implements J {}
  record RawJson(String raw) implements J {}
  static J s(String x) { return x == null ? new Nil() : new Str(x); }
  static J b(boolean x) { return new Bool(x); }
  static J n(Number x) { return new Num(x); }
  static Obj obj() { return new Obj(new LinkedHashMap<>()); }
  static Obj put(Obj x, String k, J v) { x.fields.put(k,v); return x; }
  static <T> Arr array(Iterable<T> xs, Function<T,J> fn) {
    List<J> out = new ArrayList<>(); for (T x:xs) out.add(fn.apply(x)); return new Arr(out);
  }
  static Obj tagged(String kind) { return put(obj(),"kind",s(kind)); }
  static J loc(LexLocation l) {
    if (l == null) return new Nil();
    Obj x=obj(); put(x,"file",s(l.file.getPath())); put(x,"module",s(l.module));
    put(x,"line",n(l.startLine)); put(x,"col",n(l.startPos));
    put(x,"endLine",n(l.endLine)); put(x,"endCol",n(l.endPos)); return x;
  }
  static J diagnostic(VDMMessage m, String severity) {
    Obj x=obj(); put(x,"severity",s(severity)); put(x,"number",n(m.number)); put(x,"message",s(m.message));
    x.fields.putAll(((Obj)loc(m.location)).fields); return x;
  }
  static J diagnostics(List<? extends VDMMessage> errors, List<? extends VDMMessage> warnings) {
    List<J> ds=new ArrayList<>(); for (var e:errors) ds.add(diagnostic(e,"error"));
    for (var w:warnings) ds.add(diagnostic(w,"warning")); return new Arr(ds);
  }
  static J error(Exception e) {
    Obj x=tagged("error"); put(x,"exception",s(e.getClass().getName()));
    if(e instanceof ContextException c) { put(x,"message",s(c.rawMessage)); put(x,"number",n(c.number)); put(x,"location",loc(c.location)); }
    else { put(x,"message",s(e.getMessage()));
      if(e instanceof NumberedException c) put(x,"number",n(c.number));
      if(e instanceof LocatedException c) put(x,"location",loc(c.location));
      if(e instanceof VDMErrorsException c) {
        put(x,"diagnostics",diagnostics(c.errors,List.of()));
        if(!c.errors.isEmpty()) {
          VDMError first=c.errors.get(0);
          put(x,"number",n(first.number)); put(x,"message",s(first.message)); put(x,"location",loc(first.location));
        }
      }
    }
    return x;
  }
  static J ref(TCNameToken name) {
    Obj x=tagged("ref"); put(x,"module",s(name.getModule())); put(x,"name",s(name.getName())); return x;
  }
  static J fields(TCFieldList fs) { return array(fs,f->{ Obj x=obj(); put(x,"name",s(f.tag)); put(x,"type",type(f.type,false)); return x; }); }
  static J type(TCType t, boolean expand) {
    if(t==null) return new Nil();
    if(t instanceof TCNamedType x) return expand ? type(x.type,false) : ref(x.typename);
    if(t instanceof TCRecordType x) {
      if(!expand) return ref(x.name);
      Obj j=tagged("record"); put(j,"module",s(x.name.getModule())); put(j,"name",s(x.name.getName())); put(j,"fields",fields(x.fields)); return j;
    }
    if(t instanceof TCQuoteType x) return put(tagged("quote"),"value",s(x.value));
    if(t instanceof TCSeqType x) return put(tagged(t instanceof TCSeq1Type ? "seq1":"seq"),"element",type(x.seqof,false));
    if(t instanceof TCSetType x) return put(tagged(t instanceof TCSet1Type ? "set1":"set"),"element",type(x.setof,false));
    if(t instanceof TCMapType x) { Obj j=tagged(t instanceof TCInMapType ? "inmap":"map"); put(j,"from",type(x.from,false)); put(j,"to",type(x.to,false)); return j; }
    if(t instanceof TCOptionalType x) return put(tagged("optional"),"type",type(x.type,false));
    if(t instanceof TCProductType x) return put(tagged("product"),"types",array(x.types,z->type(z,false)));
    if(t instanceof TCUnionType x) return put(tagged("union"),"types",array(x.types,z->type(z,false)));
    if(t instanceof TCFunctionType x) { Obj j=tagged("function"); put(j,"partial",b(x.partial)); put(j,"params",array(x.parameters,z->type(z,false))); put(j,"result",type(x.result,false)); return j; }
    if(t instanceof TCOperationType x) { Obj j=tagged("operation"); put(j,"params",array(x.parameters,z->type(z,false))); put(j,"result",type(x.result,false)); return j; }
    String kind=switch(t) {
      case TCNaturalOneType x -> "nat1"; case TCNaturalType x -> "nat"; case TCIntegerType x -> "int";
      case TCRationalType x -> "rat"; case TCRealType x -> "real"; case TCBooleanType x -> "bool";
      case TCCharacterType x -> "char"; case TCTokenType x -> "token"; case TCVoidType x -> "void";
      case TCParameterType x -> "parameter"; case TCUnknownType x -> "unknown";
      default -> throw new IllegalArgumentException("Unsupported native type class "+t.getClass().getName());
    };
    Obj j=tagged(kind); if(t instanceof TCParameterType x) put(j,"name",s(x.name.getName())); return j;
  }
  static J param(TCPattern p,TCType t) {
    Obj x=obj(); put(x,"name",p instanceof TCIdentifierPattern i ? s(i.name.getName()):new Nil());
    put(x,"pattern",s(p.toString())); put(x,"names",array(p.getVariableNames(),z->s(z.getName()))); put(x,"type",type(t,false)); return x;
  }
  static J implicitParams(TCPatternListTypePairList ps) {
    List<J> out=new ArrayList<>(); for(var group:ps) for(var p:group.patterns) out.add(param(p,group.type)); return new Arr(out);
  }
  static J explicitParams(TCPatternList ps,TCTypeList ts) {
    List<J> out=new ArrayList<>(); for(int i=0;i<ps.size();i++) out.add(param(ps.get(i),ts.get(i))); return new Arr(out);
  }
  static J result(String name,TCType t) { Obj x=obj(); put(x,"name",s(name)); put(x,"type",type(t,false)); return x; }
  static final Set<String> IR_BINARY=Set.of("Plus","Subtract","Times","Div","Rem","Mod","StarStar","Less","LessEqual","Greater","GreaterEqual","Equals","NotEqual","And","Or","Implies","Equivalent","InSet","NotInSet","SetUnion","SetIntersect","SetDifference","Subset","ProperSubset","MapUnion","PlusPlus","DomainResTo","DomainResBy","RangeResTo","RangeResBy","SeqConcat");
  static final Set<String> IR_UNARY=Set.of("Not","UnaryMinus","UnaryPlus","Absolute","Cardinality","Len","MapDomain","MapRange","Indices","Elements","Head","Tail","DistUnion","DistConcat","DistIntersect","DistMerge","Reverse","Floor","PowerSet");
  static String irName(Object node) { String n=node.getClass().getSimpleName(); if(n.startsWith("TC")) n=n.substring(2); return n.endsWith("Expression")?n.substring(0,n.length()-"Expression".length()):n; }
  static J functionSource(TCExplicitFunctionDefinition z) {
    Obj x=obj(); put(x,"curried",b(z.paramPatternList.size()>1));
    put(x,"measure",z.measureExp==null?new Nil():z.measureExp instanceof TCVariableExpression v?put(tagged("variable"),"name",s(v.name.getName())):put(tagged("other"),"text",s(z.measureExp.toString())));
    put(x,"pre",irExpr(z.precondition)); put(x,"body",z.body==null||z.body instanceof TCNotYetSpecifiedExpression?new Nil():irExpr(z.body)); return x;
  }
  static J irTarget(TCDefinition d) {
    while(d instanceof TCImportedDefinition || d instanceof TCRenamedDefinition) d=d instanceof TCImportedDefinition i?i.def:((TCRenamedDefinition)d).def;
    if(d instanceof TCExplicitFunctionDefinition || d instanceof TCImplicitFunctionDefinition) return put(put(tagged("function"),"module",s(d.name.getModule())),"name",s(d.name.getName()));
    return tagged("other");
  }
  static Obj irUnsupported(Object node,String text) { return put(put(tagged("unsupported"),"construct",s(irName(node))),"text",s(text)); }
  static J irExpr(TCExpression e) {
    if(e==null) return new Nil();
    Obj x=switch(e) {
      case TCIntegerLiteralExpression z -> put(tagged("int"),"value",s(Long.toString(z.value.value)));
      case TCBooleanLiteralExpression z -> put(tagged("bool"),"value",b(z.value.value));
      case TCQuoteLiteralExpression z -> put(tagged("quote"),"value",s(z.type.value));
      case TCNilExpression z -> tagged("nil");
      case TCVariableExpression z -> { Obj v=tagged("variable"); put(v,"module",s(z.name.getModule())); put(v,"name",s(z.name.getName())); put(v,"target",irTarget(z.vardef)); yield v; }
      case TCApplyExpression z -> {
        Obj v=tagged("apply"); put(v,"root",irExpr(z.root)); put(v,"args",array(z.args,Vdm::irExpr));
        TCType t=z.type; put(v,"rootKind",s(t==null?"other":t.isMap(z.location)?"map":t.isSeq(z.location)?"seq":t.isFunction(z.location)?"function":"other")); yield v;
      }
      case TCFuncInstantiationExpression z -> put(put(tagged("instantiation"),"function",irExpr(z.function)),"text",s(z.toString()));
      case TCFieldExpression z -> put(put(tagged("field"),"object",irExpr(z.object)),"field",s(z.field.getName()));
      case TCFieldNumberExpression z -> put(put(tagged("tupleField"),"tuple",irExpr(z.tuple)),"index",n(z.field.value));
      case TCMkTypeExpression z -> { Obj v=tagged("record"); put(v,"module",s(z.typename.getModule())); put(v,"name",s(z.typename.getName())); put(v,"args",array(z.args,Vdm::irExpr)); yield v; }
      case TCTupleExpression z -> put(tagged("tuple"),"args",array(z.args,Vdm::irExpr));
      case TCIfExpression z -> {
        Obj v=tagged("if"); put(v,"condition",irExpr(z.ifExp)); put(v,"then",irExpr(z.thenExp));
        put(v,"elseIfs",array(z.elseList,ei->put(put(obj(),"condition",irExpr(ei.elseIfExp)),"then",irExpr(ei.thenExp)))); put(v,"else",irExpr(z.elseExp)); yield v;
      }
      case TCCasesExpression z -> {
        Obj v=tagged("cases"); put(v,"subject",irExpr(z.exp));
        put(v,"alternatives",array(z.cases,a->put(put(obj(),"pattern",irPattern(a.pattern)),"result",irExpr(a.result)))); put(v,"others",irExpr(z.others)); yield v;
      }
      case TCLetDefExpression z -> {
        Obj v=tagged("let");
        put(v,"definitions",array(z.localDefs,d->d instanceof TCValueDefinition vd?put(put(put(tagged("value"),"pattern",irPattern(vd.pattern)),"type",type(vd.getType(),false)),"value",irExpr(vd.exp)):irUnsupported(d,d.toString())));
        put(v,"body",irExpr(z.expression)); yield v;
      }
      case TCMuExpression z -> put(put(tagged("mu"),"record",irExpr(z.record)),"modifiers",array(z.modifiers,m->put(put(obj(),"field",s(m.tag.getName())),"value",irExpr(m.value))));
      case TCSetEnumExpression z -> put(tagged("setEnum"),"members",array(z.members,Vdm::irExpr));
      case TCSeqEnumExpression z -> put(tagged("seqEnum"),"members",array(z.members,Vdm::irExpr));
      case TCMapEnumExpression z -> put(tagged("mapEnum"),"members",array(z.members,m->put(put(obj(),"key",irExpr(m.left)),"value",irExpr(m.right))));
      case TCSetRangeExpression z -> put(put(tagged("setRange"),"first",irExpr(z.first)),"last",irExpr(z.last));
      case TCSeqCompExpression z -> put(put(put(tagged("seqComp"),"element",irExpr(z.first)),"bind",irSingleBind(z.bind)),"predicate",irExpr(z.predicate));
      case TCExists1Expression z -> put(put(tagged("exists1"),"bind",irSingleBind(z.bind)),"predicate",irExpr(z.predicate));
      case TCSetCompExpression z -> put(put(put(tagged("setComp"),"element",irExpr(z.first)),"binds",array(z.bindings,Vdm::irBind)),"predicate",irExpr(z.predicate));
      case TCMapCompExpression z -> put(put(put(put(tagged("mapComp"),"key",irExpr(z.first.left)),"value",irExpr(z.first.right)),"binds",array(z.bindings,Vdm::irBind)),"predicate",irExpr(z.predicate));
      case TCForAllExpression z -> put(put(tagged("forall"),"binds",array(z.bindList,Vdm::irBind)),"predicate",irExpr(z.predicate));
      case TCExistsExpression z -> put(put(tagged("exists"),"binds",array(z.bindList,Vdm::irBind)),"predicate",irExpr(z.predicate));
      case TCBinaryExpression z when IR_BINARY.contains(irName(z)) -> put(put(put(tagged("binary"),"operator",s(irName(z))),"left",irExpr(z.left)),"right",irExpr(z.right));
      case TCUnaryExpression z when IR_UNARY.contains(irName(z)) -> put(put(tagged("unary"),"operator",s(irName(z))),"operand",irExpr(z.exp));
      default -> irUnsupported(e,e.toString());
    };
    put(x,"type",type(e.getType(),false)); return x;
  }
  static J irPattern(TCPattern p) {
    return switch(p) {
      case TCIdentifierPattern z -> put(tagged("identifier"),"name",s(z.name.getName()));
      case TCIgnorePattern z -> tagged("ignore");
      case TCRecordPattern z -> put(put(tagged("record"),"type",type(z.type,false)),"fields",array(z.plist,Vdm::irPattern));
      case TCTuplePattern z -> put(tagged("tuple"),"items",array(z.plist,Vdm::irPattern));
      case TCQuotePattern z -> put(tagged("quote"),"value",s(z.value.value));
      case TCIntegerPattern z -> put(tagged("int"),"value",s(Long.toString(z.value.value)));
      case TCBooleanPattern z -> put(tagged("bool"),"value",b(z.value.value));
      default -> irUnsupported(p,p.toString());
    };
  }
  static J irSingleBind(TCBind b) {
    if(b instanceof TCSetBind z) return put(put(tagged("set"),"pattern",irPattern(z.pattern)),"set",irExpr(z.set));
    if(b instanceof TCSeqBind z) return put(put(tagged("seq"),"pattern",irPattern(z.pattern)),"sequence",irExpr(z.sequence));
    return irUnsupported(b,b.toString());
  }
  static J irBind(TCMultipleBind mb) {
    if(mb instanceof TCMultipleSetBind z) return put(put(tagged("set"),"patterns",array(z.plist,Vdm::irPattern)),"set",irExpr(z.set));
    return irUnsupported(mb,mb.toString());
  }
  static class Facts extends TCVisitorSet<String,List<String>,Boolean> {
    final String module;
    final Set<String> reads=new TreeSet<>(), writes=new TreeSet<>(), fieldReads=new TreeSet<>(), structReads=new TreeSet<>(), references=new TreeSet<>();
    final List<LexLocation> imperative=new ArrayList<>();
    final Set<TCDefinition> components=Collections.newSetFromMap(new IdentityHashMap<>());
    Facts(String module) { this.module=module; }
    void expressions(ExpressionsVisitor visitor) { expressionVisitor=visitor; }
    protected List<String> newCollection() { return new ArrayList<>(); }
    protected void setVisitors() {
      expressionVisitor=new ExpressionsVisitor(this);
      statementVisitor=new StatementsVisitor(this);
      definitionVisitor=new DefinitionsVisitor(this);
      bindVisitor=new TCLeafBindVisitor<String,List<String>,Boolean>() {
        { visitorSet=Facts.this; }
        protected List<String> newCollection() { return new ArrayList<>(); }
        public List<String> caseBind(TCBind node,Boolean post) { return newCollection(); }
        public List<String> caseSetBind(TCSetBind node,Boolean post) { structReadType(node.set.getType()); return super.caseSetBind(node,post); }
        public List<String> caseSeqBind(TCSeqBind node,Boolean post) { structReadType(node.sequence.getType()); return super.caseSeqBind(node,post); }
      };
      multiBindVisitor=new TCLeafMultipleBindVisitor<String,List<String>,Boolean>() {
        { visitorSet=Facts.this; }
        protected List<String> newCollection() { return new ArrayList<>(); }
        public List<String> caseMultipleBind(TCMultipleBind node,Boolean post) { return newCollection(); }
        public List<String> caseMultipleSetBind(TCMultipleSetBind node,Boolean post) { structReadType(node.set.getType()); return super.caseMultipleSetBind(node,post); }
        public List<String> caseMultipleSeqBind(TCMultipleSeqBind node,Boolean post) { structReadType(node.sequence.getType()); return super.caseMultipleSeqBind(node,post); }
      };
      patternVisitor=new TCLeafPatternVisitor<String,List<String>,Boolean>() {
        { visitorSet=Facts.this; }
        protected List<String> newCollection() { return new ArrayList<>(); }
        public List<String> casePattern(TCPattern node,Boolean post) { return newCollection(); }
        public List<String> caseRecordPattern(TCRecordPattern node,Boolean post) { structReadType(node.type); return super.caseRecordPattern(node,post); }
      };
      typeVisitor=new TCLeafTypeVisitor<String,List<String>,Boolean>() {
        final Set<String> visited=new HashSet<>();
        protected List<String> newCollection() { return new ArrayList<>(); }
        public List<String> caseType(TCType node,Boolean post) { return newCollection(); }
        public List<String> caseNamedType(TCNamedType node,Boolean post) { reference(node.typename); return newCollection(); }
        public List<String> caseRecordType(TCRecordType node,Boolean post) {
          reference(node.name);
          String key=node.name.getModule()+"`"+node.name.getName();
          if(!visited.add(key)) return newCollection();
          try { return super.caseRecordType(node,post); }
          finally { visited.remove(key); }
        }
      };
    }
    void reference(TCNameToken name) {
      if(name!=null && !name.getModule().equals(module)) references.add(name.getModule()+"`"+name.getName());
    }
    void structRead(TCNameToken name) {
      if(name!=null && !name.getModule().equals(module)) structReads.add(name.getModule()+"`"+name.getName());
    }
    void structReadType(TCType type) { structReadType(type,new HashSet<>()); }
    void structReadType(TCType type,Set<String> seen) {
      if(type==null) return;
      while(type instanceof TCBracketType b) type=b.type;
      if(type instanceof TCNamedType n) structRead(n.typename);
      else if(type instanceof TCRecordType r) structRead(r.name);
      else if(type instanceof TCOptionalType o) structReadType(o.type,seen);
      else if(type instanceof TCUnionType u) {
        if(!seen.add(u.toString())) return;
        for(TCType member:u.types) structReadType(member,seen);
      }
    }
    TCType unwrapType(TCType type) {
      Set<TCType> seen=Collections.newSetFromMap(new IdentityHashMap<>());
      while(type!=null && seen.add(type)) {
        if(type instanceof TCBracketType b) type=b.type;
        else if(type instanceof TCNamedType n) type=n.type;
        else break;
      }
      return type;
    }
    boolean containsNamed(TCType type,TCNameToken target,Set<TCType> seen) {
      if(type==null) return false;
      while(type instanceof TCBracketType b) type=b.type;
      if(type instanceof TCNamedType nb) {
        if(target.equals(nb.typename)) return true;
        if(nb.typename.getModule().equals(module) && seen.add(nb)) return containsNamed(nb.type,target,seen);
        return false;
      }
      if(type instanceof TCOptionalType o) return containsNamed(o.type,target,seen);
      if(type instanceof TCUnionType u) {
        if(!seen.add(u)) return false;
        for(TCType m:u.types) if(containsNamed(m,target,seen)) return true;
      }
      return false;
    }
    void coerceStructRead(TCType expected,TCType actual) {
      coerceStructRead(expected,actual,Collections.newSetFromMap(new IdentityHashMap<>()));
    }
    void coerceStructRead(TCType expected,TCType actual,Set<TCType> seen) {
      if(expected==null || actual==null) return;
      while(expected instanceof TCBracketType b) expected=b.type;
      while(actual instanceof TCBracketType b) actual=b.type;
      if(actual instanceof TCUnknownType) return;
      if(expected instanceof TCOptionalType eo) {
        if(actual instanceof TCOptionalType ao) coerceStructRead(eo.type,ao.type,seen);
        else coerceStructRead(eo.type,actual,seen);
        return;
      }
      if(expected instanceof TCNamedType na) {
        if(na.typename.getModule().equals(module)) {
          if(seen.add(na)) coerceStructRead(na.type,actual,seen);
          return;
        }
        if(!containsNamed(actual,na.typename,Collections.newSetFromMap(new IdentityHashMap<>())))
          structRead(na.typename);
      }
    }
    void coerceStructReads(TCTypeList expected,TCExpressionList args) {
      if(expected==null || args==null) return;
      int n=Math.min(expected.size(),args.size());
      for(int i=0;i<n;i++) coerceStructRead(expected.get(i),args.get(i).getType());
    }
    void fieldRead(TCType type,String field) { fieldRead(type,field,new HashSet<>()); }
    void fieldRead(TCType type,String field,Set<String> seen) {
      if(type instanceof TCNamedType named) {
        String key=named.typename.getModule()+"`"+named.typename.getName();
        if(!seen.add(key)) return;
        structRead(named.typename);
        fieldRead(named.type,field,seen);
      }
      else if(type instanceof TCBracketType bracket) fieldRead(bracket.type,field,seen);
      else if(type instanceof TCOptionalType optional) fieldRead(optional.type,field,seen);
      else if(type instanceof TCUnionType union) for(TCType member:union.types) fieldRead(member,field,seen);
      else if(type instanceof TCRecordType record && record.fields.stream().anyMatch(f->f.tag.equals(field))) {
        fieldReads.add(record.name.getModule()+"`"+record.name.getName()+"."+field);
        structRead(record.name);
      }
    }
    boolean state(TCDefinition definition) {
      if(definition==null) return false;
      definition=definition.deref();
      if(definition instanceof TCExternalDefinition external) definition=external.state.deref();
      return components.contains(definition);
    }
  }
  static class ExpressionsVisitor extends TCLeafExpressionVisitor<String,List<String>,Boolean> {
    final Facts facts;
    ExpressionsVisitor(Facts facts) { this.facts=facts; visitorSet=facts; }
    protected List<String> newCollection() { return new ArrayList<>(); }
    public List<String> caseExpression(TCExpression node,Boolean post) { return newCollection(); }
    public List<String> caseVariableExpression(TCVariableExpression node,Boolean post) {
      TCDefinition definition=node.getDefinition();
      if(definition!=null) facts.reference(definition.deref().name);
      if(facts.state(definition)) {
        (post && !node.name.isOld() ? facts.writes:facts.reads).add(node.name.getName());
      }
      return newCollection();
    }
    public List<String> caseFieldExpression(TCFieldExpression node,Boolean post) {
      facts.fieldRead(node.object.getType(),node.field.getName());
      return super.caseFieldExpression(node,post);
    }
    public List<String> caseMkTypeExpression(TCMkTypeExpression node,Boolean post) {
      TCType t=node.getType();
      facts.structReadType(t);
      if(facts.unwrapType(t) instanceof TCRecordType record && node.args!=null) {
        int n=Math.min(record.fields.size(),node.args.size());
        for(int i=0;i<n;i++) facts.coerceStructRead(record.fields.get(i).type,node.args.get(i).getType());
      }
      facts.applyTypeVisitor(t,post); return super.caseMkTypeExpression(node,post);
    }
    public List<String> caseMuExpression(TCMuExpression node,Boolean post) {
      facts.structReadType(node.record.getType());
      return super.caseMuExpression(node,post);
    }
    public List<String> caseIsExpression(TCIsExpression node,Boolean post) {
      if(node.typedef!=null) {
        TCNameToken n=node.typedef.deref().name;
        facts.reference(n); facts.structRead(n);
      }
      facts.structReadType(node.test.getType());
      return super.caseIsExpression(node,post);
    }
    public List<String> caseNarrowExpression(TCNarrowExpression node,Boolean post) {
      facts.structReadType(node.getType()); facts.structReadType(node.test.getType());
      facts.applyTypeVisitor(node.getType(),post); return super.caseNarrowExpression(node,post);
    }
    public List<String> caseCasesExpression(TCCasesExpression node,Boolean post) {
      if(node.cases.stream().anyMatch(c->!(c.pattern instanceof TCIdentifierPattern) && !(c.pattern instanceof TCIgnorePattern)))
        facts.structReadType(node.exp.getType());
      return super.caseCasesExpression(node,post);
    }
    public List<String> caseUnaryExpression(TCUnaryExpression node,Boolean post) {
      facts.structReadType(node.exp.getType()); return super.caseUnaryExpression(node,post);
    }
    public List<String> caseElementsExpression(TCElementsExpression node,Boolean post) {
      facts.structReadType(node.exp.getType()); return super.caseElementsExpression(node,post);
    }
    public List<String> caseApplyExpression(TCApplyExpression node,Boolean post) {
      TCType rt=node.root.getType();
      facts.structReadType(rt);
      TCType unwrapped=facts.unwrapType(rt);
      if(unwrapped instanceof TCFunctionType ft) facts.coerceStructReads(ft.parameters,node.args);
      else if(unwrapped instanceof TCOperationType ot) facts.coerceStructReads(ot.parameters,node.args);
      else if(unwrapped instanceof TCMapType mt && node.args!=null && node.args.size()==1) facts.coerceStructRead(mt.from,node.args.get(0).getType());
      return super.caseApplyExpression(node,post);
    }
    public List<String> caseFuncInstantiationExpression(TCFuncInstantiationExpression node,Boolean post) {
      if(node.actualTypes!=null) for(TCType t:node.actualTypes) facts.applyTypeVisitor(t,post);
      return super.caseFuncInstantiationExpression(node,post);
    }
    public List<String> caseSubseqExpression(TCSubseqExpression node,Boolean post) {
      facts.structReadType(node.seq.getType()); return super.caseSubseqExpression(node,post);
    }
    public List<String> caseFieldNumberExpression(TCFieldNumberExpression node,Boolean post) {
      facts.structReadType(node.tuple.getType()); return super.caseFieldNumberExpression(node,post);
    }
    public List<String> caseBinaryExpression(TCBinaryExpression node,Boolean post) {
      if(node instanceof TCEqualsExpression || node instanceof TCNotEqualExpression) {
        TCType lt=node.left.getType(), rt=node.right.getType();
        while(lt instanceof TCBracketType b) lt=b.type;
        while(rt instanceof TCBracketType b) rt=b.type;
        if(lt instanceof TCNamedType na && !(rt instanceof TCNamedType nb && na.typename.equals(nb.typename))) facts.structRead(na.typename);
        if(rt instanceof TCNamedType nb && !(lt instanceof TCNamedType na && na.typename.equals(nb.typename))) facts.structRead(nb.typename);
      } else if(node instanceof TCInSetExpression || node instanceof TCNotInSetExpression) {
        facts.structReadType(node.right.getType());
      } else {
        facts.structReadType(node.left.getType()); facts.structReadType(node.right.getType());
      }
      return super.caseBinaryExpression(node,post);
    }
  }
  static class StatementsVisitor extends TCLeafStatementVisitor<String,List<String>,Boolean> {
    final Facts facts;
    StatementsVisitor(Facts facts) { this.facts=facts; visitorSet=facts; }
    protected List<String> newCollection() { return new ArrayList<>(); }
    public List<String> caseStatement(TCStatement node,Boolean post) { return newCollection(); }
    void target(TCStateDesignator target) {
      if(target instanceof TCIdentifierDesignator identifier) {
        if(facts.state(identifier.getDefinition())) facts.writes.add(identifier.name.getName());
      } else if(target instanceof TCFieldDesignator field) {
        target(field.object);
      } else if(target instanceof TCMapSeqDesignator mapseq) {
        target(mapseq.mapseq); facts.applyExpressionVisitor(mapseq.exp,false);
      }
    }
    public List<String> caseAssignmentStatement(TCAssignmentStatement node,Boolean post) {
      facts.imperative.add(node.location); target(node.target);
      facts.coerceStructRead(node.targetType,node.expType!=null?node.expType:node.exp.getType());
      return super.caseAssignmentStatement(node,post);
    }
    public List<String> caseBlockStatement(TCBlockStatement node,Boolean post) {
      for(TCDefinition definition:node.assignmentDefs) facts.imperative.add(definition.location);
      return super.caseBlockStatement(node,post);
    }
    public List<String> caseCasesStatement(TCCasesStatement node,Boolean post) {
      List<String> found=super.caseCasesStatement(node,post);
      if(node.others!=null) found.addAll(node.others.apply(this,post));
      return found;
    }
    public List<String> caseWhileStatement(TCWhileStatement node,Boolean post) {
      facts.imperative.add(node.location); return super.caseWhileStatement(node,post);
    }
    public List<String> caseForAllStatement(TCForAllStatement node,Boolean post) {
      facts.imperative.add(node.location); return super.caseForAllStatement(node,post);
    }
    public List<String> caseForIndexStatement(TCForIndexStatement node,Boolean post) {
      facts.imperative.add(node.location); return super.caseForIndexStatement(node,post);
    }
    public List<String> caseForPatternBindStatement(TCForPatternBindStatement node,Boolean post) {
      facts.imperative.add(node.location); return super.caseForPatternBindStatement(node,post);
    }
    public List<String> caseCallStatement(TCCallStatement node,Boolean post) {
      TCDefinition definition=node.getDefinition();
      if(definition!=null) {
        facts.reference(definition.deref().name);
        TCType dt=facts.unwrapType(definition.getType());
        if(dt instanceof TCOperationType ot) facts.coerceStructReads(ot.parameters,node.args);
        else if(dt instanceof TCFunctionType ft) facts.coerceStructReads(ft.parameters,node.args);
      }
      return super.caseCallStatement(node,post);
    }
  }
  static class DefinitionsVisitor extends TCLeafDefinitionVisitor<String,List<String>,Boolean> {
    final Facts facts;
    DefinitionsVisitor(Facts facts) { this.facts=facts; visitorSet=facts; }
    protected List<String> newCollection() { return new ArrayList<>(); }
    public List<String> caseDefinition(TCDefinition node,Boolean post) { return newCollection(); }
    public List<String> caseValueDefinition(TCValueDefinition node,Boolean post) {
      if(node.exp!=null) facts.coerceStructRead(node.type,node.exp.getType());
      return super.caseValueDefinition(node,post);
    }
    public List<String> caseExplicitFunctionDefinition(TCExplicitFunctionDefinition node,Boolean post) {
      if(node.type!=null && node.body!=null) {
        TCFunctionType ft=node.type;
        for(int i=1;i<node.paramPatternList.size() && ft.result instanceof TCFunctionType next;i++) ft=next;
        facts.coerceStructRead(ft.result,node.body.getType());
      }
      return super.caseExplicitFunctionDefinition(node,post);
    }
  }
  static J externals(TCExternalClauseList clauses) {
    if(clauses==null) return new Nil();
    Set<String> rd=new TreeSet<>(), wr=new TreeSet<>();
    for(TCExternalClause clause:clauses) for(TCNameToken name:clause.identifiers)
      (clause.mode.is(Token.READ)?rd:wr).add(name.getName());
    return put(put(obj(),"rd",array(rd,Vdm::s)),"wr",array(wr,Vdm::s));
  }
  static Facts stateFacts(String module,TCStateDefinition state) {
    Facts facts=new Facts(module);
    if(state!=null) for(TCDefinition component:state.statedefs)
      if(state.fields.stream().anyMatch(field->field.tag.equals(component.name.getName()))) facts.components.add(component);
    return facts;
  }
  static Set<String> assigned(TCStatement body,String module,TCStateDefinition state) {
    Facts facts=stateFacts(module,state);
    facts.applyStatementVisitor(body,false);
    return facts.writes;
  }
  static void operation(Obj out,TCStatement body,TCExpression post,TCExternalClauseList clauses,String module,TCStateDefinition state) {
    Facts facts=stateFacts(module,state);
    facts.applyStatementVisitor(body,false); facts.applyExpressionVisitor(post,true);
    put(out,"imperative",array(facts.imperative,Vdm::loc));
    put(out,"ext",externals(clauses)); put(out,"reads",array(facts.reads,Vdm::s)); put(out,"writes",array(facts.writes,Vdm::s));
  }
  static J initialValue(Value original) {
    Value value=original.deref();
    return switch(value) {
      case BooleanValue z -> put(tagged("bool"),"v",b(z.value));
      case IntegerValue z -> put(tagged("int"),"v",s(Long.toString(z.intValue(null))));
      case CharacterValue z -> put(tagged("char"),"v",s(String.valueOf(z.unicode)));
      case QuoteValue z -> put(tagged("quote"),"v",s(z.value));
      case NilValue z -> tagged("nil");
      case TokenValue z -> {
        try {
          // VDMJ TokenValue exposes no public accessor for its native payload.
          var payload=TokenValue.class.getDeclaredField("value"); payload.setAccessible(true);
          yield put(tagged("token"),"v",initialValue((Value)payload.get(z)));
        } catch(ReflectiveOperationException e) { throw new IllegalStateException("Cannot project native token payload",e); }
      }
      case SeqValue z -> put(tagged("seq"),"items",array(z.values,Vdm::initialValue));
      case SetValue z -> put(tagged("set"),"items",array(z.values,Vdm::initialValue));
      case TupleValue z -> put(tagged("tuple"),"items",array(z.values,Vdm::initialValue));
      case MapValue z -> put(tagged("map"),"entries",array(z.values.entrySet(),e->new Arr(List.of(initialValue(e.getKey()),initialValue(e.getValue())))));
      case RecordValue z -> {
        Obj out=tagged("record"); put(out,"module",s(z.type.name.getModule())); put(out,"name",s(z.type.name.getName()));
        yield put(out,"fields",array(z.fieldmap,f->put(put(obj(),"name",s(f.name)),"value",initialValue(f.value))));
      }
      default -> throw new IllegalArgumentException("Initial state contains unsupported native value "+value.getClass().getName());
    };
  }
  static J invariantReads(TCStateDefinition state) {
    Set<String> reads=new TreeSet<>();
    if(state.invExpression==null) return array(reads,Vdm::s);
    if(state.invPattern instanceof TCRecordPattern record) {
      var used=state.invExpression.getVariableNames();
      for(int i=0;i<record.plist.size();i++)
        for(TCNameToken name:record.plist.get(i).getVariableNames())
          if(used.contains(name)) reads.add(state.fields.get(i).tag);
    } else if(state.invPattern instanceof TCIdentifierPattern identifier) {
      Facts facts=new Facts(state.name.getModule());
      facts.expressions(new ExpressionsVisitor(facts) {
        public List<String> caseVariableExpression(TCVariableExpression node,Boolean post) {
          if(node.name.equals(identifier.name)) for(TCField field:state.fields) reads.add(field.tag);
          return super.caseVariableExpression(node,post);
        }
        public List<String> caseFieldExpression(TCFieldExpression node,Boolean post) {
          if(node.object instanceof TCVariableExpression variable && variable.name.equals(identifier.name)) {
            reads.add(node.field.getName()); return newCollection();
          }
          return super.caseFieldExpression(node,post);
        }
      });
      facts.applyExpressionVisitor(state.invExpression,false);
    }
    return array(reads,Vdm::s);
  }
  static J definition(TCDefinition d) {
    Obj x=obj(); put(x,"name",d.name==null?new Nil():s(d.name.getName())); put(x,"location",loc(d.location));
    if(d instanceof TCTypeDefinition z) {
      put(x,"category",s("type")); put(x,"type",type(z.type,true)); put(x,"inv",clause(z.invPattern,z.invExpression)); put(x,"invSource",clauseSource(z.invPattern,z.invExpression));
    }
    else if(d instanceof TCStateDefinition z) {
      put(x,"category",s("state")); put(x,"fields",fields(z.fields)); put(x,"inv",clause(z.invPattern,z.invExpression)); put(x,"init",clause(z.initPattern,z.initExpression));
      put(x,"invSource",clauseSource(z.invPattern,z.invExpression)); put(x,"invReads",invariantReads(z));
    }
    else if(d instanceof TCValueDefinition z) { put(x,"category",s("value")); put(x,"pattern",s(z.pattern.toString())); put(x,"names",array(z.pattern.getVariableNames(),a->s(a.getName()))); put(x,"type",type(z.getType(),false)); put(x,"expression",s(z.exp.toString())); put(x,"source",irExpr(z.exp)); }
    else if(d instanceof TCImplicitOperationDefinition z) {
      callable(x,"operation","implicit",implicitParams(z.parameterPatterns),z.result==null?result(null,z.type.result):param(z.result.pattern,z.result.type),z.precondition,z.postcondition);
      put(x,"preType",z.predef==null?new Nil():type(z.predef.type,false)); put(x,"postType",z.postdef==null?new Nil():type(z.postdef.type,false));
      operation(x,z.body,z.postcondition,z.externals,z.name.getModule(),z.stateDefinition);
    }
    else if(d instanceof TCExplicitOperationDefinition z) {
      callable(x,"operation","explicit",explicitParams(z.parameterPatterns,z.type.parameters),result("RESULT",z.type.result),z.precondition,z.postcondition);
      put(x,"body",s(z.body instanceof TCNotYetSpecifiedStatement?"notYetSpecified":"specified")); put(x,"bodyText",s(z.body.toString()));
      put(x,"preType",z.predef==null?new Nil():type(z.predef.type,false)); put(x,"postType",z.postdef==null?new Nil():type(z.postdef.type,false));
      operation(x,z.body,z.postcondition,null,z.name.getModule(),z.stateDefinition);
    }
    else if(d instanceof TCImplicitFunctionDefinition z) {
      callable(x,"function","implicit",implicitParams(z.parameterPatterns),param(z.result.pattern,z.result.type),z.precondition,z.postcondition);
      put(x,"typeParams",typeParams(z.typeParams));
    }
    else if(d instanceof TCExplicitFunctionDefinition z) {
      List<J> groups=new ArrayList<>(); TCFunctionType ft=z.type;
      for(int i=0;i<z.paramPatternList.size();i++) { groups.add(explicitParams(z.paramPatternList.get(i),ft.parameters)); if(i+1<z.paramPatternList.size()) ft=(TCFunctionType)ft.result; }
      List<J> flat=new ArrayList<>(); for(J group:groups) flat.addAll(((Arr)group).items);
      callable(x,"function","explicit",new Arr(flat),result("RESULT",ft.result),z.precondition,z.postcondition); put(x,"paramGroups",new Arr(groups));
      put(x,"typeParams",typeParams(z.typeParams));
      put(x,"body",s(z.body instanceof TCNotYetSpecifiedExpression?"notYetSpecified":"specified")); put(x,"bodyText",s(z.body.toString()));
      put(x,"source",functionSource(z));
    }
    else { put(x,"category",s(d.kind())); put(x,"nativeClass",s(d.getClass().getName())); }
    return x;
  }
  static J typeParams(TCTypeList ps) {
    return ps==null?new Arr(List.of()):array(ps,p->s(p instanceof TCParameterType pt?pt.name.getName():p.toString()));
  }
  /** A pre or post predicate's text as VDMJ prints its checked AST; null when absent. */
  static J predicate(TCExpression expression) {
    return expression==null?new Nil():s(expression.toString());
  }
  /** An inv or init clause `pattern == expression`, both printed from the checked AST; null when absent. */
  static J clause(Object pattern,TCExpression expression) {
    return expression==null?new Nil():put(put(obj(),"pattern",s(pattern.toString())),"expression",s(expression.toString()));
  }
  static J clauseSource(TCPattern pattern,TCExpression expression) {
    return expression==null?new Nil():put(put(obj(),"pattern",irPattern(pattern)),"expression",irExpr(expression));
  }
  static void callable(Obj x,String category,String kind,J params,J result,TCExpression pre,TCExpression post) {
    put(x,"category",s(category)); put(x,"kind",s(kind)); put(x,"params",params); put(x,"result",result); put(x,"pre",predicate(pre)); put(x,"post",predicate(post));
    put(x,"imperative",new Arr(List.of())); put(x,"ext",new Nil());
    put(x,"reads",new Arr(List.of())); put(x,"writes",new Arr(List.of()));
  }
  static J module(TCModule m) {
    Obj x=obj(); put(x,"name",s(m.name.getName())); put(x,"file",s(m.name.getLocation().file.getPath())); put(x,"location",loc(m.name.getLocation()));
    List<J> imports=new ArrayList<>(); if(m.imports!=null) for(var from:m.imports.imports) {
      Obj z=obj(); put(z,"module",s(from.name.getName())); put(z,"items",array(from.signatures,i->{
        String kind=switch(i) { case TCImportAll a -> "all"; case TCImportedType a -> "type"; case TCImportedOperation a -> "operation"; case TCImportedFunction a -> "function"; case TCImportedValue a -> "value"; default -> throw new IllegalArgumentException(i.getClass().getName()); };
        Obj j=tagged(kind); put(j,"name",i instanceof TCImportAll?new Nil():s(i.name.getName())); put(j,"renamed",i.renamed==null?new Nil():s(i.renamed.getName())); return j;
      })); imports.add(z);
    } put(x,"imports",new Arr(imports));
    List<J> exports=new ArrayList<>(); if(m.exports!=null) for(var e:m.exports.exports) {
      if(e instanceof TCExportAll) exports.add(tagged("all"));
      else if(e instanceof TCExportedType t) { Obj j=tagged("type"); put(j,"name",s(t.name.getName())); put(j,"struct",b(t.struct)); exports.add(j); }
      else { var names=switch(e) { case TCExportedFunction z -> z.nameList; case TCExportedOperation z -> z.nameList; case TCExportedValue z -> z.nameList; default -> throw new IllegalArgumentException(e.getClass().getName()); };
        String kind=e instanceof TCExportedFunction?"function":e instanceof TCExportedOperation?"operation":"value";
        for(var name:names) exports.add(put(tagged(kind),"name",s(name.getName())));
      }
    } put(x,"exports",new Arr(exports)); put(x,"definitions",array(m.defs,Vdm::definition));
    Facts facts=new Facts(m.name.getName());
    for(TCDefinition definition:m.defs) {
      facts.applyDefinitionVisitor(definition,false);
      facts.applyTypeVisitor(definition instanceof TCTypeDefinition type && type.type instanceof TCNamedType named?named.type:definition.getType(),false);
    }
    put(x,"fieldReads",array(facts.fieldReads,Vdm::s)); put(x,"structReads",array(facts.structReads,Vdm::s)); put(x,"references",array(facts.references,Vdm::s));
    put(x,"implicitCalls",implicitCalls(m));
    return x;
  }
  static J implicitCalls(TCModule m) {
    Facts facts=new Facts(m.name.getName());
    Map<String,J> found=new LinkedHashMap<>();
    facts.expressions(new ExpressionsVisitor(facts) {
      public List<String> caseApplyExpression(TCApplyExpression node,Boolean post) {
        TCExpression root=node.root;
        while(root instanceof TCFuncInstantiationExpression instantiation) root=instantiation.function;
        if(root instanceof TCVariableExpression variable && variable.getDefinition()!=null
            && variable.getDefinition().deref() instanceof TCImplicitFunctionDefinition target && target.body==null) {
          String key=node.location.toString();
          if(!found.containsKey(key)) {
            Obj j=obj(); put(j,"module",s(target.name.getModule())); put(j,"name",s(target.name.getName())); put(j,"location",loc(node.location));
            found.put(key,j);
          }
        }
        return super.caseApplyExpression(node,post);
      }
    });
    everyExpression(m,facts);
    return new Arr(new ArrayList<>(found.values()));
  }
  static void everyExpression(TCModule m,Facts facts) {
    List<TCExpression> expressions=new ArrayList<>();
    List<TCStatement> statements=new ArrayList<>();
    for(TCDefinition d:m.defs) {
      switch(d) {
        case TCTypeDefinition z -> { expressions.add(z.invExpression); expressions.add(z.eqExpression); expressions.add(z.ordExpression); }
        case TCStateDefinition z -> { expressions.add(z.invExpression); expressions.add(z.initExpression); }
        case TCValueDefinition z -> expressions.add(z.exp);
        case TCExplicitFunctionDefinition z -> { expressions.add(z.body); expressions.add(z.precondition); expressions.add(z.postcondition); expressions.add(z.measureExp); }
        case TCImplicitFunctionDefinition z -> { expressions.add(z.body); expressions.add(z.precondition); expressions.add(z.postcondition); expressions.add(z.measureExp); }
        case TCExplicitOperationDefinition z -> { statements.add(z.body); expressions.add(z.precondition); expressions.add(z.postcondition); }
        case TCImplicitOperationDefinition z -> {
          statements.add(z.body); expressions.add(z.precondition); expressions.add(z.postcondition);
          if(z.errors!=null) for(TCErrorCase errorCase:z.errors) { expressions.add(errorCase.left); expressions.add(errorCase.right); }
        }
        default -> {}
      }
    }
    for(TCExpression e:expressions) if(e!=null) facts.applyExpressionVisitor(e,false);
    for(TCStatement st:statements) if(st!=null) facts.applyStatementVisitor(st,false);
  }
  record Coverage(boolean covered,List<String> missing) {}
  static Map<String,Coverage> casesCoverage(TCModuleList tc) {
    Map<String,Coverage> found=new HashMap<>();
    for(TCModule m:tc) {
      Facts facts=new Facts(m.name.getName());
      facts.expressions(new ExpressionsVisitor(facts) {
        public List<String> caseCasesExpression(TCCasesExpression node,Boolean post) {
          found.put(node.location.file+":"+node.location,coverage(node));
          return super.caseCasesExpression(node,post);
        }
      });
      everyExpression(m,facts);
    }
    return found;
  }
  static Coverage coverage(TCCasesExpression node) {
    if(node.others!=null) return new Coverage(true,List.of());
    List<Optional<TCType>> members=new ArrayList<>();
    members(node.expType!=null?node.expType:node.exp.getType(),members,Collections.newSetFromMap(new IdentityHashMap<>()));
    boolean covered=!members.isEmpty();
    List<String> missing=new ArrayList<>();
    for(Optional<TCType> member:members) {
      if(node.cases.stream().anyMatch(c->covers(c.pattern,member))) continue;
      covered=false;
      if(node.cases.stream().noneMatch(c->mayMatch(c.pattern,member))) missing.add(member.map(Vdm::memberText).orElse("nil"));
    }
    return new Coverage(covered,missing);
  }
  static void members(TCType type,List<Optional<TCType>> out,Set<TCType> seen) {
    if(type==null) return;
    if(type instanceof TCBracketType b) members(b.type,out,seen);
    else if(type instanceof TCNamedType n) { if(seen.add(n)) members(n.type,out,seen); }
    else if(type instanceof TCUnionType u) for(TCType member:u.types) members(member,out,seen);
    else if(type instanceof TCOptionalType o) { out.add(Optional.empty()); members(o.type,out,seen); }
    else out.add(Optional.of(type));
  }
  static String memberText(TCType member) {
    return member instanceof TCRecordType r?r.name.getName():member.toString();
  }
  static boolean anything(TCPattern p) { return p instanceof TCIgnorePattern || p instanceof TCIdentifierPattern; }
  static boolean covers(TCPattern p,Optional<TCType> member) {
    if(anything(p)) return true;
    if(member.isEmpty()) return p instanceof TCNilPattern;
    if(p instanceof TCQuotePattern q) return member.get() instanceof TCQuoteType t && t.value.equals(q.value.value);
    if(p instanceof TCRecordPattern r) return sameRecord(r,member.get()) && r.plist.stream().allMatch(Vdm::anything) && distinctNames(r.plist);
    if(p instanceof TCTuplePattern t) return member.get() instanceof TCProductType product && product.types.size()==t.plist.size() && t.plist.stream().allMatch(Vdm::anything) && distinctNames(t.plist);
    return false;
  }
  static boolean mayMatch(TCPattern p,Optional<TCType> member) {
    if(anything(p)) return true;
    if(member.isEmpty()) return !(p instanceof TCQuotePattern || p instanceof TCRecordPattern || p instanceof TCTuplePattern);
    if(p instanceof TCNilPattern) return false;
    if(p instanceof TCQuotePattern q) return !(member.get() instanceof TCQuoteType t) ? !(member.get() instanceof TCRecordType) : t.value.equals(q.value.value);
    if(p instanceof TCRecordPattern r) return member.get() instanceof TCRecordType ? sameRecord(r,member.get()) : !(member.get() instanceof TCQuoteType);
    return true;
  }
  static boolean sameRecord(TCRecordPattern p,TCType member) {
    TCType type=p.type;
    while(type instanceof TCNamedType n) type=n.type;
    return member instanceof TCRecordType m && type instanceof TCRecordType r && r.name.equals(m.name);
  }
  static boolean distinctNames(TCPatternList patterns) {
    Set<String> names=new HashSet<>();
    return patterns.stream().allMatch(p->!(p instanceof TCIdentifierPattern i) || names.add(i.name.getName()));
  }
  static ModuleInterpreter interpreter(TCModuleList tc,INModuleList in) throws Exception {
    ModuleInterpreter it=new ModuleInterpreter(in,tc); it.init(); return it;
  }
  static INModuleList executable(TCModuleList tc) throws Exception {
    return ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
  }
  static void initials(TCModuleList tc,Obj out) {
    List<J> states=new ArrayList<>();
    try {
      ModuleInterpreter it=interpreter(tc,executable(tc));
      for(TCModule m:tc) for(TCDefinition d:m.defs) if(d instanceof TCStateDefinition z) {
        it.setDefaultName(z.name.getModule());
        try { states.add(put(put(put(obj(),"module",s(z.name.getModule())),"name",s(z.name.getName())),"value",initialValue(it.getStateContext().lookup(z.name)))); }
        catch(IllegalArgumentException | IllegalStateException e) { put(out,"failure",initFailure(0,"Cannot project initialized state: "+e.getMessage(),z.location)); return; }
      }
    } catch(Exception e) {
      ContextException runtime=e instanceof ContextException c?c:null;
      put(out,"failure",initFailure(runtime!=null?runtime.number:0,"Cannot initialize contract state: "+e.getMessage(),runtime!=null?runtime.location:tc.get(0).name.getLocation()));
      return;
    }
    put(out,"failure",new Nil()); put(out,"states",new Arr(states));
  }
  static J initFailure(int cause,String message,LexLocation location) {
    return put(put(obj(),"cause",n(cause)),"diagnostic",diagnostic(new VDMError(0,message,location),"error"));
  }
  static Set<String> checkModules=null;
  static Set<String> checkLaws=null;
  static boolean inSlice(String module) { return checkModules==null || checkModules.contains(module); }
  record Question(ProofObligation po,List<J> errors,Coverage coverage) {}
  static List<Question> questions(TCModuleList tc) throws Exception {
    if(checkModules!=null && checkModules.isEmpty()) return List.of();
    POModuleList modules=ClassMapper.getInstance(PONode.MAPPINGS).init().convert(tc);
    ProofObligationList obligations=modules.getProofObligations();
    obligations.renumber();
    obligations.removeIf(p->!inSlice(p.location.module));
    if(checkLaws!=null) obligations.removeIf(p->p.kind!=POType.FUNC_POST_CONDITION || !checkLaws.contains(p.name.split(";")[0].trim()));
    Set<File> sources=new HashSet<>();
    for(TCModule m:tc) sources.addAll(m.files);
    Map<String,Coverage> coverage=casesCoverage(tc);
    List<Question> out=new ArrayList<>();
    for(ProofObligation p:obligations) out.add(new Question(p,
      !p.isCheckable && ProofObligation.PO_HAS_ERRORS.equals(p.message)?poTypeErrors(modules,p,sources):List.of(),
      p.kind==POType.CASES_EXHAUSTIVE?coverage.get(p.location.file+":"+p.location):null));
    return out;
  }
  static Obj question(Question q) {
    ProofObligation p=q.po();
    Obj x=obj(); put(x,"number",n(p.number)); put(x,"kind",s(p.kind.name())); put(x,"name",s(p.name));
    put(x,"module",s(p.location.module)); put(x,"location",loc(p.location)); put(x,"expression",s(p.getSource()));
    return put(x,"uncovered",array(q.coverage()==null?List.<String>of():q.coverage().missing(),Vdm::s));
  }
  static List<J> poTypeErrors(POModuleList modules, ProofObligation p, Set<File> sources) throws Exception {
    java.lang.reflect.Method check=ProofObligationList.class.getDeclaredMethod("typeCheck",ProofObligation.class,String.class,Environment.class);
    check.setAccessible(true);
    String module=TypeComparator.getCurrentModule(), message=p.message;
    Exception thrown=null;
    TypeChecker.clearErrors();
    try { check.invoke(new ProofObligationList(),p,p.location.module,new com.fujitsu.vdmj.po.modules.MultiModuleEnvironment(modules)); }
    catch(java.lang.reflect.InvocationTargetException e) { thrown=e.getCause() instanceof Exception c?c:e; }
    finally { TypeComparator.setCurrentModule(module); p.message=message; }
    List<J> errors=new ArrayList<>();
    for(VDMError e:TypeChecker.getErrors()) errors.add(poError(e.number,e.message,e.location,sources));
    TypeChecker.clearErrors();
    if(errors.isEmpty() && thrown instanceof LocatedException e) errors.add(poError(e.number,e.getMessage(),e.location,sources));
    else if(errors.isEmpty() && thrown!=null) errors.add(poError(0,thrown.getMessage(),null,sources));
    return errors;
  }
  static J poError(int number, String message, LexLocation l, Set<File> sources) {
    Obj place;
    if(l==null || l==LexLocation.ANY) place=tagged("none");
    else if(sources.contains(l.file)) { place=tagged("source"); put(place,"location",loc(l)); }
    else { place=tagged("expression"); put(place,"line",n(l.startLine)); put(place,"col",n(l.startPos)); }
    Obj x=obj(); put(x,"number",n(number)); put(x,"message",s(message)); put(x,"place",place); return x;
  }
  static J value(Value original) {
    Value v=original.deref(); Obj x=tagged(v.kind()); put(x,"text",s(v.toString()));
    switch(v) {
      case BooleanValue z -> put(x,"value",b(z.value));
      case CharacterValue z -> put(x,"value",s(String.valueOf(z.unicode)));
      case QuoteValue z -> put(x,"value",s(z.value));
      case NumericValue z -> put(x,"decimal",s(z.toString()));
      case SeqValue z -> put(x,"items",array(z.values,Vdm::value));
      case SetValue z -> put(x,"items",array(z.values,Vdm::value));
      case TupleValue z -> put(x,"items",array(z.values,Vdm::value));
      case MapValue z -> put(x,"entries",array(z.values.entrySet(),entry->{ Obj j=obj(); put(j,"key",value(entry.getKey())); put(j,"value",value(entry.getValue())); return j; }));
      case RecordValue z -> { put(x,"module",s(z.type.name.getModule())); put(x,"name",s(z.type.name.getName())); put(x,"fields",array(z.fieldmap,f->{ Obj j=obj(); put(j,"name",s(f.name)); put(j,"value",value(f.value)); return j; })); }
      default -> {} // Token/function/operation/undefined/nil retain native kind and exact value text.
    }
    return x;
  }
  // Strict JSON input: an array of string arrays [module, expression, (name, module, expression, typeModule, typeName)*];
  // no third-party JSON library required. The trailing groups are typed bindings (see Bind).
  static class Expressions {
    final String text; int at=0;
    Expressions(String text) { this.text=text; }
    void ws() { while(at<text.length() && Character.isWhitespace(text.charAt(at))) at++; }
    void expect(char c) { ws(); if(at>=text.length() || text.charAt(at++)!=c) throw new IllegalArgumentException("Expected JSON '"+c+"' at "+at); }
    String string() {
      expect('"'); StringBuilder out=new StringBuilder();
      while(at<text.length()) { char c=text.charAt(at++); if(c=='"') return out.toString();
        if(c=='\\') { if(at>=text.length()) throw new IllegalArgumentException("Truncated escape"); char e=text.charAt(at++);
          switch(e) { case '"','\\','/' -> out.append(e); case 'b' -> out.append('\b'); case 'f' -> out.append('\f'); case 'n' -> out.append('\n'); case 'r' -> out.append('\r'); case 't' -> out.append('\t'); case 'u' -> { if(at+4>text.length()) throw new IllegalArgumentException("Truncated unicode escape"); out.append((char)Integer.parseInt(text.substring(at,at+4),16)); at+=4; } default -> throw new IllegalArgumentException("Invalid JSON escape"); }
        } else { if(c<32) throw new IllegalArgumentException("Unescaped JSON control character"); out.append(c); }
      } throw new IllegalArgumentException("Unterminated JSON string");
    }
    String[] parseStringArray() {
      List<String> out=new ArrayList<>(); expect('['); ws();
      if(at<text.length() && text.charAt(at)==']') at++;
      else while(true) {
        out.add(string()); ws();
        if(at<text.length() && text.charAt(at)==']') { at++; break; } expect(',');
      }
      ws(); if(at!=text.length()) throw new IllegalArgumentException("Trailing JSON input");
      return out.toArray(String[]::new);
    }
    List<String[]> parse() {
      List<String[]> out=new ArrayList<>(); expect('['); ws();
      if(at<text.length() && text.charAt(at)==']') at++;
      else while(true) {
        expect('['); List<String> row=new ArrayList<>(); row.add(string());
        while(true) { ws(); if(at<text.length() && text.charAt(at)==']') { at++; break; } expect(','); row.add(string()); }
        if(row.size()<2 || (row.size()-2)%5!=0) throw new IllegalArgumentException("Bad item arity "+row.size());
        out.add(row.toArray(String[]::new)); ws();
        if(at<text.length() && text.charAt(at)==']') { at++; break; } expect(',');
      }
      ws(); if(at!=text.length()) throw new IllegalArgumentException("Trailing JSON input"); return out;
    }
  }
  /**
   * A value of a type that the evaluating module may only see opaquely: built by evaluating `expr` in `module`
   * (its defining module or the module exporting its constructor), then bound as `name` with the type
   * `typeModule`TypeName as that type is visible in the module where it is used. Nothing in the specification changes.
   */
  record Bind(String name, String module, String expr, String typeModule, String typeName) {}
  /**
   * Type definitions of every module, by qualified name. Replay renders trace values as `mk_M`T(...)`; a value nested in an
   * argument may have a record type the evaluating module never imports (it only imports the enclosing type). Visibility is
   * a property of the specification text, not of a concrete value, so qualified type names resolve against every module.
   */
  static TCDefinitionList allTypes=new TCDefinitionList();
  static class InvalidExpressionException extends Exception {
    final Exception cause;
    InvalidExpressionException(Exception cause) { super(cause.getMessage(),cause); this.cause=cause; }
  }
  /** Parse, typecheck (throwing InvalidExpressionException) and evaluate `source` in `module`, with `binds` declared as typed local names. */
  static Value checked(ModuleInterpreter it, String module, String source, List<Bind> binds, Map<String,Value> values) throws Exception {
    try { it.setDefaultName(module); }
    catch(Exception e) { throw new InvalidExpressionException(e); }
    Environment env=new FlatEnvironment(allTypes,it.getGlobalEnvironment());
    StateContext ctx=new StateContext(LexLocation.ANY,"ssot replay",it.getInitialContext(),it.getStateContext());
    ctx.setThreadState(null);
    TCDefinitionList defs=new TCDefinitionList();
    for(Bind b:binds) {
      TCNameToken name=new TCNameToken(LexLocation.ANY,module,b.name());
      TCDefinition td=env.findType(new TCNameToken(LexLocation.ANY,b.typeModule(),b.typeName()),module);
      if(td==null) throw new InvalidExpressionException(new IllegalArgumentException("Type "+b.typeModule()+"`"+b.typeName()+" is not visible in module "+module));
      TCType type=td.getType();
      defs.add(new TCLocalDefinition(LexLocation.ANY,name,type));
      ctx.put(name,values.get(b.name()).convertTo(type,ctx));
    }
    if(!defs.isEmpty()) env=new FlatEnvironment(defs,env);
    INExpression executable;
    LexTokenReader lexer=new LexTokenReader(source,Dialect.VDM_SL);
    ExpressionReader reader=new ExpressionReader(lexer);
    try {
      reader.setCurrentModule(module);
      var parsed=reader.readExpression();
      if(reader.getErrorCount()>0) throw new VDMErrorsException(reader.getErrors());
      if(!lexer.getLast().is(Token.EOF)) throw new IllegalArgumentException("Trailing expression input");
      TCExpression expression=ClassMapper.getInstance(TCNode.MAPPINGS).convertLocal(parsed);
      it.typeCheck(expression,env);
      executable=ClassMapper.getInstance(INNode.MAPPINGS).convertLocal(expression);
    } catch(Exception e) {
      throw e instanceof InvalidExpressionException ? e : new InvalidExpressionException(e);
    } finally { reader.close(); }
    ctx.threadState.init();
    return executable.eval(ctx);
  }
  static double ms(long start) { return (System.nanoTime()-start)/1_000_000.0; }
  record EvalEnv(TCModuleList tc, ModuleInterpreter interpreter, TCDefinitionList allTypes, PoIndex poIndex) {}
  static final Map<String, EvalEnv> EVAL_ENV_CACHE = new LinkedHashMap<>(16, 0.75f, true) {
    protected boolean removeEldestEntry(Map.Entry<String, EvalEnv> eldest) { return size() > 8; }
  };
  static final class CompiledUnit {
    final List<J> parseDiagnostics;
    final boolean parseFailed;
    final J typecheckDiagnostics;
    final boolean ok;
    final TCModuleList tc;
    PoIndex poIndex;
    Map<String, String> reachHashes;
    CompiledUnit(List<J> parseDiagnostics, boolean parseFailed, J typecheckDiagnostics, boolean ok, TCModuleList tc) {
      this.parseDiagnostics = parseDiagnostics;
      this.parseFailed = parseFailed;
      this.typecheckDiagnostics = typecheckDiagnostics;
      this.ok = ok;
      this.tc = tc;
    }
  }
  static final Map<String, CompiledUnit> TC_CACHE = new LinkedHashMap<>(32, 0.75f, true) {
    protected boolean removeEldestEntry(Map.Entry<String, CompiledUnit> eldest) { return size() > 16; }
  };
  static final Map<String, RawJson> EVAL_VALUE_CACHE = new HashMap<>();

  static String filesExactDigest(String[] args, int first) throws Exception {
    var md = java.security.MessageDigest.getInstance("SHA-256");
    md.update("tcunit-v1\0".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    for (int i = first; i < args.length; i++) {
      File f = new File(args[i]);
      md.update((args[i] + "\0").getBytes(java.nio.charset.StandardCharsets.UTF_8));
      md.update(java.nio.file.Files.readAllBytes(f.toPath()));
      md.update((byte) 0);
    }
    byte[] digest = md.digest();
    StringBuilder sb = new StringBuilder(digest.length * 2);
    for (byte b : digest) {
      sb.append(Character.forDigit((b >>> 4) & 0xf, 16));
      sb.append(Character.forDigit(b & 0xf, 16));
    }
    return sb.toString();
  }

  static void addQualifiedModules(String text, Set<String> out) {
    if (text == null) return;
    int idx = text.indexOf('`');
    while (idx > 0) {
      int end = idx;
      int start = end - 1;
      while (start >= 0) {
        char c = text.charAt(start);
        if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_') start--;
        else break;
      }
      if (start + 1 < end) out.add(text.substring(start + 1, end));
      idx = text.indexOf('`', idx + 1);
    }
  }

  static String evalClosureKey(PoIndex idx, String[] item) throws Exception {
    if (!idx.entriesByMod().containsKey(item[0])) return null;
    Set<String> roots = new HashSet<>();
    roots.add(item[0]);
    addQualifiedModules(item[1], roots);
    Set<String> tokens = new HashSet<>();
    addIdentTokens(item[1], tokens);
    for (int i = 2; i < item.length; i += 5) {
      roots.add(item[i + 1]);
      roots.add(item[i + 3]);
      addQualifiedModules(item[i + 2], roots);
      addIdentTokens(item[i + 2], tokens);
      addIdentTokens(item[i + 4], tokens);
    }
    Set<String> reach = new HashSet<>();
    for (String r : roots) {
      Set<String> sub = idx.reachByMod().get(r);
      if (sub != null) reach.addAll(sub);
      else reach.add(r);
    }
    List<DefEntry> entries = new ArrayList<>();
    for (String mn : reach) {
      List<DefEntry> list = idx.entriesByMod().get(mn);
      if (list != null) entries.addAll(list);
    }
    boolean[] included = new boolean[entries.size()];
    boolean changed = true;
    while (changed) {
      changed = false;
      for (int i = 0; i < entries.size(); i++) {
        if (included[i]) continue;
        DefEntry e = entries.get(i);
        boolean match = e.isState() && roots.contains(e.mod());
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
    key.append("ev-v2\0");
    for (String part : item) key.append(part).append('\0');
    for (String d : defs) key.append(d).append('\0');
    return sha256Hex(key.toString());
  }

  static RawJson evalDiskGet(String dir, String key) {
    RawJson mem = EVAL_VALUE_CACHE.get(key);
    if (mem != null) return mem;
    if (dir == null) return null;
    java.nio.file.Path path = java.nio.file.Path.of(dir, "vdmev-" + key + ".json");
    if (!java.nio.file.Files.exists(path)) return null;
    try {
      RawJson loaded = new RawJson(java.nio.file.Files.readString(path, java.nio.charset.StandardCharsets.UTF_8));
      if (EVAL_VALUE_CACHE.size() >= 8192) EVAL_VALUE_CACHE.clear();
      EVAL_VALUE_CACHE.put(key, loaded);
      return loaded;
    } catch (Exception ignored) {
      return null;
    }
  }

  static void evalDiskPut(String dir, String key, RawJson raw) {
    if (EVAL_VALUE_CACHE.size() >= 8192) EVAL_VALUE_CACHE.clear();
    EVAL_VALUE_CACHE.put(key, raw);
    if (dir == null) return;
    try {
      java.nio.file.Path root = java.nio.file.Path.of(dir);
      java.nio.file.Files.createDirectories(root);
      java.nio.file.Path tmp = root.resolve(".vdmev-" + key + "." + ProcessHandle.current().pid() + "." + System.nanoTime() + ".tmp");
      java.nio.file.Files.writeString(tmp, raw.raw(), java.nio.charset.StandardCharsets.UTF_8);
      try {
        java.nio.file.Files.move(tmp, root.resolve("vdmev-" + key + ".json"), java.nio.file.StandardCopyOption.ATOMIC_MOVE, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
      } catch (Exception ignored) {
        java.nio.file.Files.deleteIfExists(tmp);
      }
    } catch (Exception ignored) {
    }
  }

  static String filesContentDigest(String[] args, int first) throws Exception {
    var md = java.security.MessageDigest.getInstance("SHA-256");
    md.update("evalenv-v1\0".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    for (int i = first; i < args.length; i++) {
      File f = new File(args[i]);
      String parent = f.getParentFile() == null ? "" : f.getParentFile().getName();
      md.update((parent + "/" + f.getName() + "\0").getBytes(java.nio.charset.StandardCharsets.UTF_8));
      md.update(java.nio.file.Files.readAllBytes(f.toPath()));
      md.update((byte) 0);
    }
    byte[] digest = md.digest();
    StringBuilder sb = new StringBuilder(digest.length * 2);
    for (byte b : digest) {
      sb.append(Character.forDigit((b >>> 4) & 0xf, 16));
      sb.append(Character.forDigit(b & 0xf, 16));
    }
    return sb.toString();
  }

  static String poCacheDir() {
    if ("1".equals(System.getenv("SSOT_NO_CACHE"))) return null;
    String dir = System.getenv("SSOT_CACHE_DIR");
    return (dir != null && !dir.isBlank()) ? dir.trim() : null;
  }

  static void addIdentTokens(String text, Set<String> out) {
    if (text == null) return;
    int len = text.length();
    int i = 0;
    while (i < len) {
      char c = text.charAt(i);
      if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '_') {
        int s = i++;
        while (i < len) {
          char ch = text.charAt(i);
          if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_') i++;
          else break;
        }
        String tok = text.substring(s, i);
        out.add(tok);
        if (tok.startsWith("mk_") && tok.length() > 3) out.add(tok.substring(3));
        else if (tok.startsWith("pre_") && tok.length() > 4) out.add(tok.substring(4));
        else if (tok.startsWith("post_") && tok.length() > 5) out.add(tok.substring(5));
        else if (tok.startsWith("inv_") && tok.length() > 4) out.add(tok.substring(4));
        else if (tok.startsWith("init_") && tok.length() > 5) out.add(tok.substring(5));
      } else {
        i++;
      }
    }
  }

  static String sha256Hex(String input) throws Exception {
    var md = java.security.MessageDigest.getInstance("SHA-256");
    byte[] digest = md.digest(input.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    StringBuilder sb = new StringBuilder(digest.length * 2);
    for (byte b : digest) {
      sb.append(Character.forDigit((b >>> 4) & 0xf, 16));
      sb.append(Character.forDigit(b & 0xf, 16));
    }
    return sb.toString();
  }

  record DefEntry(String mod, TCDefinition def, Set<String> names, String text, boolean isState) {}
  record PoIndex(Map<String, Set<String>> reachByMod, Map<String, List<DefEntry>> entriesByMod) {}

  static PoIndex buildPoIndex(TCModuleList tc) {
    Map<String, TCModule> byName = new HashMap<>();
    Map<String, List<DefEntry>> entriesByMod = new HashMap<>();
    for (TCModule m : tc) {
      String mn = m.name.getName();
      byName.put(mn, m);
      List<DefEntry> list = new ArrayList<>();
      for (TCDefinition d : m.defs) {
        Set<String> names = new HashSet<>();
        if (d.name != null) names.add(d.name.getName());
        try {
          var vnames = d.getVariableNames();
          if (vnames != null) for (TCNameToken vn : vnames) names.add(vn.getName());
        } catch (Exception ignored) {
        }
        boolean isState = false;
        if (d instanceof TCTypeDefinition td) {
          String tn = td.name.getName();
          names.add(tn);
          names.add("inv_" + tn);
          names.add("mk_" + tn);
          if (td.type instanceof TCRecordType rt) {
            names.add(rt.name.getName());
            names.add("mk_" + rt.name.getName());
          }
        } else if (d instanceof TCStateDefinition sd) {
          isState = true;
          String sn = sd.name.getName();
          names.add(sn);
          names.add("inv_" + sn);
          names.add("init_" + sn);
          names.add("mk_" + sn);
        } else if (d instanceof TCExplicitFunctionDefinition || d instanceof TCImplicitFunctionDefinition
            || d instanceof TCExplicitOperationDefinition || d instanceof TCImplicitOperationDefinition) {
          if (d.name != null) {
            String dn = d.name.getName();
            names.add("pre_" + dn);
            names.add("post_" + dn);
            names.add("measure_" + dn);
          }
        }
        list.add(new DefEntry(mn, d, names, d.toString(), isState));
      }
      entriesByMod.put(mn, list);
    }
    Map<String, Set<String>> reachByMod = new HashMap<>();
    for (TCModule m : tc) {
      String mn = m.name.getName();
      Set<String> reach = new HashSet<>();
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
      reachByMod.put(mn, reach);
    }
    return new PoIndex(reachByMod, entriesByMod);
  }

  static J run(String[] args) throws Exception { return run(args, null); }
  static J run(String[] args, String stdinText) throws Exception {
    checkModules=null; checkLaws=null; allTypes.clear(); Explore.reset(); Breakpoint.setExecInterrupt(0);
    if(args.length<2) throw new IllegalArgumentException("Usage: Vdm.java project|init|questions|obligations|samples|examples|loose [--check=m1,m2] files... OR eval files... < [[module, expression], ...]");
    String cmd=args[0]; if(!Set.of("project","init","questions","obligations","samples","examples","loose","eval").contains(cmd)) throw new IllegalArgumentException("Unknown subcommand "+cmd);
    int first=1;
    while(first<args.length && args[first].startsWith("--")) {
      String flag=args[first];
      if(flag.startsWith("--check=")) {
        String list=flag.substring("--check=".length());
        checkModules=list.isEmpty()?Set.of():Set.of(list.split(","));
      } else if(flag.startsWith("--laws=")) {
        String list=flag.substring("--laws=".length());
        checkLaws=list.isEmpty()?Set.of():Set.of(list.split(","));
      } else if(flag.equals("--assume-invariants")) Explore.invariantsAssumed=true;
      else if(flag.startsWith("--samples=")) Explore.samplesFile=flag.substring("--samples=".length());
      else if(flag.startsWith("--timeout=")) Explore.timeoutMillis=Long.parseLong(flag.substring("--timeout=".length()));
      else throw new IllegalArgumentException("Unknown option "+flag);
      first++;
    }
    long total=System.nanoTime(), parseStart=total;
    Settings.dialect=Dialect.VDM_SL; Settings.prechecks=true; Settings.postchecks=true; Settings.invchecks=true; Settings.dynamictypechecks=true;
    String activeCacheDir=poCacheDir();
    String evalEnvDigest=null;
    if(cmd.equals("eval") && activeCacheDir!=null) {
      evalEnvDigest=filesContentDigest(args,first);
      EvalEnv cachedEnv=EVAL_ENV_CACHE.get(evalEnvDigest);
      if(cachedEnv!=null) {
        Obj out=obj();
        put(out,"command",s(cmd)); put(out,"parseDiagnostics",new Arr(List.of())); put(out,"parseMs",n(0));
        put(out,"typecheckDiagnostics",new Arr(List.of())); put(out,"typecheckMs",n(0)); put(out,"ok",b(true));
        String raw=stdinText!=null?stdinText:new String(System.in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
        List<String[]> items=new Expressions(raw).parse();
        allTypes.addAll(cachedEnv.allTypes());
        put(out,"initMs",n(0)); long evalStart=System.nanoTime();
        put(out,"results",evalItems(cachedEnv.interpreter(),items,cachedEnv.poIndex(),activeCacheDir));
        put(out,"evalMs",n(ms(evalStart))); put(out,"count",n(items.size()));
        put(out,"totalMs",n(ms(total))); return out;
      }
    }
    String unitKey=activeCacheDir!=null?filesExactDigest(args,first):null;
    CompiledUnit unit=unitKey!=null?TC_CACHE.get(unitKey):null;
    Obj out=obj(); put(out,"command",s(cmd));
    TCModuleList tc;
    boolean ok;
    if(unit!=null) {
      put(out,"parseDiagnostics",new Arr(unit.parseDiagnostics)); put(out,"parseMs",n(0));
      if(unit.parseFailed) { put(out,"ok",b(false)); put(out,"typecheckDiagnostics",new Arr(List.of())); put(out,"typecheckSkipped",b(true)); return out; }
      put(out,"typecheckDiagnostics",unit.typecheckDiagnostics); put(out,"typecheckMs",n(0));
      ok=unit.ok; put(out,"ok",b(ok));
      tc=unit.tc;
    } else {
      ASTModuleList ast=new ASTModuleList(); List<J> parseMessages=new ArrayList<>(); boolean parseFailed=false;
      for(int i=first;i<args.length;i++) {
        ModuleReader reader=new ModuleReader(new LexTokenReader(new File(args[i]),Dialect.VDM_SL));
        try { ast.addAll(reader.readModules()); parseMessages.addAll(((Arr)diagnostics(reader.getErrors(),reader.getWarnings())).items); parseFailed|=reader.getErrorCount()>0; }
        finally { reader.close(); }
      }
      put(out,"parseDiagnostics",new Arr(parseMessages)); put(out,"parseMs",n(ms(parseStart)));
      if(parseFailed) {
        if(unitKey!=null) TC_CACHE.put(unitKey,new CompiledUnit(parseMessages,true,new Arr(List.of()),false,null));
        put(out,"ok",b(false)); put(out,"typecheckDiagnostics",new Arr(List.of())); put(out,"typecheckSkipped",b(true)); return out;
      }
      long checkStart=System.nanoTime(); TypeChecker.clearErrors();
      tc=ClassMapper.getInstance(TCNode.MAPPINGS).init().convert(ast); tc.combineDefaults(); new ModuleTypeChecker(tc).typeCheck();
      J tcDiags=diagnostics(TypeChecker.getErrors(),TypeChecker.getWarnings());
      put(out,"typecheckDiagnostics",tcDiags); put(out,"typecheckMs",n(ms(checkStart)));
      ok=TypeChecker.getErrorCount()==0; put(out,"ok",b(ok));
      if(unitKey!=null) {
        unit=new CompiledUnit(parseMessages,false,tcDiags,ok,tc);
        TC_CACHE.put(unitKey,unit);
      }
    }
    if(ok) switch(cmd) {
      case "project" -> put(out,"modules",array(tc,Vdm::module));
      case "init" -> initials(tc,out);
      case "questions" -> put(out,"questions",array(questions(tc),Vdm::question));
      case "obligations" -> put(out,"proofObligations",Explore.obligations(tc,unit,activeCacheDir));
      case "samples" -> put(out,"samples",Explore.samples(tc,unit,activeCacheDir));
      case "examples" -> put(out,"modules",Explore.examples(tc));
      case "loose" -> Explore.loose(tc,out,total);
      default -> {}
    }
    if(ok && cmd.equals("eval")) {
      String raw=stdinText!=null?stdinText:new String(System.in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
      List<String[]> items=new Expressions(raw).parse();
      long initStart=System.nanoTime(); INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
      ModuleInterpreter interpreter=new ModuleInterpreter(in,tc); interpreter.init();
      TCDefinitionList typesSnapshot=new TCDefinitionList();
      for(TCModule m:tc) for(TCDefinition d:m.defs) if(d instanceof TCTypeDefinition || d instanceof TCStateDefinition) { allTypes.add(d); typesSnapshot.add(d); }
      PoIndex evalIndex=null;
      if(activeCacheDir!=null) {
        evalIndex=unit!=null && unit.poIndex!=null?unit.poIndex:buildPoIndex(tc);
        if(unit!=null && unit.poIndex==null) unit.poIndex=evalIndex;
      }
      if(evalEnvDigest!=null && evalIndex!=null) EVAL_ENV_CACHE.put(evalEnvDigest,new EvalEnv(tc,interpreter,typesSnapshot,evalIndex));
      put(out,"initMs",n(ms(initStart))); long evalStart=System.nanoTime();
      put(out,"results",evalItems(interpreter,items,evalIndex,activeCacheDir));
      put(out,"evalMs",n(ms(evalStart))); put(out,"count",n(items.size()));
    }
    put(out,"totalMs",n(ms(total))); return out;
  }
  static Arr evalItems(ModuleInterpreter interpreter,List<String[]> items,PoIndex poIndex,String cacheDir) throws Exception {
    Map<String,Value> cache=new HashMap<>();
    List<J> results=new ArrayList<>();
    for(String[] item:items) {
      String exprKey=poIndex!=null?evalClosureKey(poIndex,item):null;
      if(exprKey!=null) {
        RawJson hit=evalDiskGet(cacheDir,exprKey);
        if(hit!=null) { results.add(hit); continue; }
      }
      Obj x=obj(); put(x,"module",s(item[0])); put(x,"expression",s(item[1])); long one=System.nanoTime();
      boolean isValue=false;
      try {
        List<Bind> binds=new ArrayList<>(); Map<String,Value> values=new HashMap<>();
        for(int i=2;i<item.length;i+=5) {
          Bind b=new Bind(item[i],item[i+1],item[i+2],item[i+3],item[i+4]);
          String key=b.module()+"\u0000"+b.expr();
          Value v=cache.get(key);
          if(v==null) { v=checked(interpreter,b.module(),b.expr(),binds,values); cache.put(key,v); }
          values.put(b.name(),v); binds.add(b);
        }
        Value v=checked(interpreter,item[0],item[1],binds,values);
        put(x,"kind",s("value")); put(x,"text",s(v.toString())); put(x,"value",value(v));
        isValue=true;
      }
      catch(InvalidExpressionException e) {
        Obj err=(Obj)error(e.cause); put(err,"kind",s("invalidExpression"));
        x.fields.putAll(err.fields);
      }
      catch(Exception e) { x.fields.putAll(((Obj)error(e)).fields); }
      put(x,"ms",n(ms(one)));
      if(exprKey!=null && isValue) {
        Obj saved=obj();
        saved.fields.putAll(x.fields);
        put(saved,"ms",n(0));
        StringBuilder sb=new StringBuilder();
        json(sb,saved);
        evalDiskPut(cacheDir,exprKey,new RawJson(sb.toString()));
      }
      results.add(x);
    }
    return new Arr(results);
  }
  static void quote(StringBuilder out,String text) {
    out.append('"'); for(int i=0;i<text.length();i++) { char c=text.charAt(i); switch(c) {
      case '"' -> out.append("\\\""); case '\\' -> out.append("\\\\"); case '\n' -> out.append("\\n"); case '\r' -> out.append("\\r"); case '\t' -> out.append("\\t");
      default -> { if(c<32) out.append(String.format("\\u%04x",(int)c)); else out.append(c); }
    }} out.append('"');
  }
  static void json(StringBuilder out,J j) {
    switch(j) {
      case Nil x -> out.append("null"); case Str x -> quote(out,x.value); case Num x -> out.append(x.value); case Bool x -> out.append(x.value);
      case RawJson x -> out.append(x.raw);
      case Arr x -> { out.append('['); boolean first=true; for(J a:x.items) { if(!first) out.append(','); first=false; json(out,a); } out.append(']'); }
      case Obj x -> { out.append('{'); boolean first=true; for(var e:x.fields.entrySet()) { if(!first) out.append(','); first=false; quote(out,e.getKey()); out.append(':'); json(out,e.getValue()); } out.append('}'); }
    }
  }
  public static void main(String[] args) {
    PrintStream stdout=new PrintStream(new FileOutputStream(FileDescriptor.out), true, java.nio.charset.StandardCharsets.UTF_8); System.setOut(System.err);
    if(args.length==1 && args[0].equals("server")) {
      try(BufferedReader reader=new BufferedReader(new InputStreamReader(System.in,java.nio.charset.StandardCharsets.UTF_8))) {
        String line;
        while((line=reader.readLine())!=null) {
          if(line.isEmpty()) continue;
          J result;
          try {
            String[] row=new Expressions(line).parseStringArray();
            if(row.length<2) throw new IllegalArgumentException("Empty server request");
            String[] reqArgs=Arrays.copyOfRange(row,1,row.length);
            result=run(reqArgs,row[0]);
          } catch(Exception e) { result=error(e); }
          StringBuilder out=new StringBuilder(); json(out,result); stdout.println(out); stdout.flush();
        }
      } catch(Exception e) {
        StringBuilder out=new StringBuilder(); json(out,error(e)); stdout.println(out); stdout.flush();
      }
      return;
    }
    J result; try { result=run(args); } catch(Exception e) { result=error(e); }
    StringBuilder out=new StringBuilder(); json(out,result); stdout.println(out);
  }
}
