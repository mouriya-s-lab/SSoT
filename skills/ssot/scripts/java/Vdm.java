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
  static void operation(Obj out,TCStatement body,TCExpression post,TCExternalClauseList clauses,String module,TCStateDefinition state) {
    Facts facts=new Facts(module);
    if(state!=null) for(TCDefinition component:state.statedefs)
      if(state.fields.stream().anyMatch(field->field.tag.equals(component.name.getName()))) facts.components.add(component);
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
  // Sampling evaluates predicates on generated values, and those evaluations abort (partial predicates). Run on
  // this thread, later QuickCheck reported FAILED with the bindings of a recursive measured function (B2 PO #14/#61;
  // fixture po-after-sampling). VDMJ's FunctionValue keys its measure state by thread id, so sampling runs on its own thread.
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
  static Map<String, String> currentModuleHashes = null;
  static String currentSampleCacheDir = null;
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
  static J sample(TCExplicitFunctionDefinition predicate,ModuleInterpreter interpreter,boolean invariant) {
    if(predicate==null || interpreter==null || !inSlice(predicate.name.getModule()) || (predicate.typeParams!=null && !predicate.typeParams.isEmpty())) return new Nil();
    String sampleKey=null;
    if(currentModuleHashes!=null) {
      String mh=currentModuleHashes.get(predicate.name.getModule());
      if(mh!=null) {
        try {
          sampleKey=sha256Hex("smp-v1\0"+mh+"\0"+predicate.name.getModule()+"\0"+predicate.name.getName()+"\0"+invariant+"\0"+predicate.toString());
        } catch(Exception ignored) {
          sampleKey=null;
        }
        if(sampleKey!=null) {
          J hit=SAMPLE_MEM_CACHE.get(sampleKey);
          if(hit!=null) return hit;
          RawJson disk=sampleDiskGet(currentSampleCacheDir,sampleKey);
          if(disk!=null) {
            if(SAMPLE_MEM_CACHE.size()>=8192) SAMPLE_MEM_CACHE.clear();
            SAMPLE_MEM_CACHE.put(sampleKey,disk);
            return disk;
          }
        }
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
      sampleDiskPut(currentSampleCacheDir,sampleKey,raw);
      return raw;
    }
    return result[0];
  }
  /** At most 128 combinations of at most 8 values per parameter: bounded by count, not by wall clock, so the counts do not depend on machine load. */
  static J sampleOnThread(TCExplicitFunctionDefinition predicate,ModuleInterpreter interpreter,boolean invariant) {
    if(predicate.typeParams!=null && !predicate.typeParams.isEmpty()) return new Nil();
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
      int[] indices=new int[ranges.size()];
      for(int count=0;count<128;count++) {
        try {
          Value evaluated=function; int offset=0;
          for(int size:groups) {
            ValueList args=new ValueList(size);
            for(int i=0;i<size;i++,offset++) args.add(ranges.get(offset).get(indices[offset]));
            evaluated=evaluated.functionValue(context).eval(predicate.location,args,context);
          }
          if(evaluated.boolValue(context)) yes++; else no++;
        } catch(ContextException | ValueException e) {
          // Partial predicates may be undefined for a candidate; only actual boolean results count.
        }
        int i=indices.length-1;
        while(i>=0 && ++indices[i]>=ranges.get(i).size()) { indices[i]=0; i--; }
        if(i<0) break;
      }
    } catch(Exception e) {
      if(!(e instanceof ContextException) && !(e instanceof ValueException) && !(e instanceof UnsupportedOperationException))
        throw new IllegalStateException("Sampling "+predicate.name+" failed",e);
    } finally {
      Settings.invchecks=invchecks;
    }
    return yes+no==0?new Nil():put(put(obj(),"trueCount",n(yes)),"falseCount",n(no));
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
  static J definition(TCDefinition d,ModuleInterpreter interpreter,List<J> messages) {
    Obj x=obj(); put(x,"name",d.name==null?new Nil():s(d.name.getName())); put(x,"location",loc(d.location));
    if(d instanceof TCTypeDefinition z) {
      put(x,"category",s("type")); put(x,"type",type(z.type,true)); put(x,"inv",clause(z.invPattern,z.invExpression));
      put(x,"invSample",sample(z.invdef,interpreter,true));
    }
    else if(d instanceof TCStateDefinition z) {
      put(x,"category",s("state")); put(x,"fields",fields(z.fields)); put(x,"inv",clause(z.invPattern,z.invExpression)); put(x,"init",clause(z.initPattern,z.initExpression));
      put(x,"invReads",invariantReads(z)); put(x,"invSample",sample(z.invdef,interpreter,true)); put(x,"initial",new Nil());
      if(interpreter!=null) try {
        interpreter.setDefaultName(z.name.getModule());
        put(x,"initial",initialValue(interpreter.getStateContext().lookup(z.name)));
      } catch(Exception e) {
        messages.add(diagnostic(new VDMError(0,"Cannot project initialized state: "+e.getMessage(),z.location),"error"));
      }
    }
    else if(d instanceof TCValueDefinition z) { put(x,"category",s("value")); put(x,"pattern",s(z.pattern.toString())); put(x,"names",array(z.pattern.getVariableNames(),a->s(a.getName()))); put(x,"type",type(z.getType(),false)); put(x,"expression",s(z.exp.toString())); put(x,"source",irExpr(z.exp)); }
    else if(d instanceof TCImplicitOperationDefinition z) {
      callable(x,"operation","implicit",implicitParams(z.parameterPatterns),z.result==null?result(null,z.type.result):param(z.result.pattern,z.result.type),z.precondition,z.postcondition);
      put(x,"preType",z.predef==null?new Nil():type(z.predef.type,false)); put(x,"postType",z.postdef==null?new Nil():type(z.postdef.type,false));
      operation(x,z.body,z.postcondition,z.externals,z.name.getModule(),z.stateDefinition); put(x,"preSample",sample(z.predef,interpreter,false)); put(x,"postSample",sample(z.postdef,interpreter,false));
    }
    else if(d instanceof TCExplicitOperationDefinition z) {
      callable(x,"operation","explicit",explicitParams(z.parameterPatterns,z.type.parameters),result("RESULT",z.type.result),z.precondition,z.postcondition);
      put(x,"body",s(z.body instanceof TCNotYetSpecifiedStatement?"notYetSpecified":"specified")); put(x,"bodyText",s(z.body.toString()));
      put(x,"preType",z.predef==null?new Nil():type(z.predef.type,false)); put(x,"postType",z.postdef==null?new Nil():type(z.postdef.type,false));
      operation(x,z.body,z.postcondition,null,z.name.getModule(),z.stateDefinition); put(x,"preSample",sample(z.predef,interpreter,false)); put(x,"postSample",sample(z.postdef,interpreter,false));
    }
    else if(d instanceof TCImplicitFunctionDefinition z) {
      callable(x,"function","implicit",implicitParams(z.parameterPatterns),param(z.result.pattern,z.result.type),z.precondition,z.postcondition);
      put(x,"typeParams",typeParams(z.typeParams));
      put(x,"preSample",sample(z.predef,interpreter,false)); put(x,"postSample",sample(z.postdef,interpreter,false));
    }
    else if(d instanceof TCExplicitFunctionDefinition z) {
      List<J> groups=new ArrayList<>(); TCFunctionType ft=z.type;
      for(int i=0;i<z.paramPatternList.size();i++) { groups.add(explicitParams(z.paramPatternList.get(i),ft.parameters)); if(i+1<z.paramPatternList.size()) ft=(TCFunctionType)ft.result; }
      List<J> flat=new ArrayList<>(); for(J group:groups) flat.addAll(((Arr)group).items);
      callable(x,"function","explicit",new Arr(flat),result("RESULT",ft.result),z.precondition,z.postcondition); put(x,"paramGroups",new Arr(groups));
      put(x,"typeParams",typeParams(z.typeParams));
      put(x,"body",s(z.body instanceof TCNotYetSpecifiedExpression?"notYetSpecified":"specified")); put(x,"bodyText",s(z.body.toString()));
      put(x,"source",functionSource(z));
      put(x,"preSample",sample(z.predef,interpreter,false)); put(x,"postSample",sample(z.postdef,interpreter,false));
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
  static void callable(Obj x,String category,String kind,J params,J result,TCExpression pre,TCExpression post) {
    put(x,"category",s(category)); put(x,"kind",s(kind)); put(x,"params",params); put(x,"result",result); put(x,"pre",predicate(pre)); put(x,"post",predicate(post));
    put(x,"imperative",new Arr(List.of())); put(x,"preSample",new Nil()); put(x,"postSample",new Nil()); put(x,"ext",new Nil());
    put(x,"reads",new Arr(List.of())); put(x,"writes",new Arr(List.of()));
  }
  static J module(TCModule m,ModuleInterpreter interpreter,List<J> messages) {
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
    } put(x,"exports",new Arr(exports)); put(x,"definitions",array(m.defs,d->definition(d,interpreter,messages)));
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
    return new Arr(new ArrayList<>(found.values()));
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
  /**
   * Examples: every exported implicit operation is run against small enumerated states, so the examples board can show
   * cases with every outcome the contract allows, the smallest call each pre conjunct refuses, and for each post conjunct
   * the nearest outcome it excludes. All bounds are counts, never wall clock, so the examples do not depend on machine load.
   * State collections hold at most 2 of 2 tokens per token type; arguments and outcomes may use a third, fresh token.
   */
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
  /** Source text from the start of `from` up to (not including) the start of `to`, comments dropped and whitespace collapsed. */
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
  record Conjunct(INExpression expression,String text) {}
  /** The top-level `and` operands of a predicate, each with its source text; operands inside brackets stay whole. */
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
      out.add(new Conjunct(parts.get(p),to>from?slice(src,ts.get(from).location,ts.get(to).location):parts.get(p).toString()));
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
      // VDMJ TokenValue exposes no public accessor for its native payload.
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
      case SetValue z -> put(tagged("set"),"items",array(z.values,Vdm::ex));
      case SeqValue z -> put(tagged("seq"),"items",array(z.values,Vdm::ex));
      case MapValue z -> put(tagged("map"),"entries",array(z.values.entrySet(),e->new Arr(List.of(ex(e.getKey()),ex(e.getValue())))));
      case TupleValue z -> put(tagged("tuple"),"items",array(z.values,Vdm::ex));
      case RecordValue z -> put(put(tagged("record"),"name",s(z.type.name.getName())),"fields",array(z.fieldmap,f->put(put(obj(),"name",s(f.name)),"value",ex(f.value))));
      default -> put(tagged("other"),"text",s(v.toString()));
    };
  }
  static int size(Value original) {
    Value v=original.deref();
    return switch(v) {
      case SetValue z -> z.values.size()+z.values.stream().mapToInt(Vdm::size).sum();
      case SeqValue z -> z.values.size()+z.values.stream().mapToInt(Vdm::size).sum();
      case MapValue z -> z.values.size()+z.values.entrySet().stream().mapToInt(e->size(e.getKey())+size(e.getValue())).sum();
      case TupleValue z -> z.values.stream().mapToInt(Vdm::size).sum();
      case RecordValue z -> z.fieldmap.stream().mapToInt(f->size(f.value)).sum();
      default -> 0;
    };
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
      sizes[i]=pools.get(i).stream().mapToInt(Vdm::size).toArray();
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
  static Boolean truth(INExpression e,Context c) {
    try { return e.eval(c).boolValue(c); } catch(Exception x) { return null; }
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
    /** One short lowercase prefix per token type: its initial, two letters when initials collide, the whole name when those collide too. */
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
      if(!visiting.add(key)) throw new Unenumerable("recursiveType",null,"递归类型不能枚举例子");
      try {
        List<Value> out=new ArrayList<>();
        TCType t=type; while(t instanceof TCBracketType b) t=b.type;
        if(t instanceof TCNamedType n && bare(n.type) instanceof TCTokenType) {
          String prefix=prefixes.getOrDefault(typeKey(n),"k");
          for(int i=1;i<=width;i++) out.add(new TokenValue(new SeqValue(prefix+i)));
        }
        else if(t instanceof TCNamedType n) {
          for(Value v:universe(n.type,width)) try { v.convertTo(n,base); out.add(v); } catch(Exception e) { /* outside the type invariant */ }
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
          for(Value[] row:product(pools,LIMIT)) try { out.add(new RecordValue(r,new ValueList(row),base)); } catch(Exception e) { /* outside the record invariant */ }
        }
        else throw new Unenumerable("unenumerableType",String.valueOf(type),"类型 "+type+" 不能枚举例子");
        out.sort(Comparator.comparingInt(Vdm::size));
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
        for(int i=0;i<out.length;i++) out[i]=truth(inv.get(i).expression(),c);
      } catch(Exception e) { /* a pattern that does not match leaves every conjunct undefined */ }
      finally { Settings.invchecks=checks; }
      return out;
    }
    /** Edits of one field value: add or remove an element or entry, change an entry, or replace a scalar. */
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
      if(z.typeParams!=null && !z.typeParams.isEmpty()) throw new Unenumerable("polymorphic",null,"多态函数不能枚举例子");
      if(z.paramPatternList.size()>1) throw new Unenumerable("curried",null,"柯里化函数不能枚举例子");
      if(z.body instanceof com.fujitsu.vdmj.in.expressions.INNotYetSpecifiedExpression) throw new Unenumerable("notYetSpecified",null,"函数体尚未规定（is not yet specified），没有可计算的结果");
      var ps=z.paramPatternList.isEmpty()?new com.fujitsu.vdmj.in.patterns.INPatternList():z.paramPatternList.get(0);
      for(int i=0;i<ps.size();i++) params.add(new Param(ps.get(i).toString(),ps.get(i),z.type.parameters.get(i)));
      return new FnSpec(fn,d,params,null,z.type.result,z.precondition,null,z.body,false);
    }
    var z=(com.fujitsu.vdmj.in.definitions.INImplicitFunctionDefinition)def;
    if(z.typeParams!=null && !z.typeParams.isEmpty()) throw new Unenumerable("polymorphic",null,"多态函数不能枚举例子");
    if(z.body instanceof com.fujitsu.vdmj.in.expressions.INNotYetSpecifiedExpression) throw new Unenumerable("notYetSpecified",null,"函数体尚未规定（is not yet specified），没有可计算的结果");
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
  static List<J> shapeKey(Collection<J> shapes) { List<J> out=new ArrayList<>(shapes); out.sort(Comparator.comparing(Vdm::jsonText)); return out; }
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
    rows.sort(Comparator.comparingInt(Vdm::size));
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
        for(int k=0;k<pre.size();k++) truths[k]=truth(pre.get(k).expression(),c);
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
            for(int k=0;k<post.size();k++) pt[k]=truth(post.get(k).expression(),rc);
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
    else { Obj e=obj(); put(e,"count",n(errored)); put(e,"args",array(Arrays.asList(erroredArgs),Vdm::ex)); put(o,"errored",e); }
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
      Obj x=obj(); put(x,"args",array(Arrays.asList(scenario.args()),Vdm::ex)); put(x,"before",array(ext,f->ex(scenario.state()[f])));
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
    List<Value[]> states=product(fieldPools,STATES); states.sort(Comparator.comparingInt(Vdm::size));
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
      else { put(j,"state",array(Arrays.asList(states.get(best)),Vdm::ex)); put(j,"alsoFalse",indices(invTruths.get(best),k)); }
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
    List<Value[]> argRows=product(argPools,LIMIT*LIMIT); argRows.sort(Comparator.comparingInt(Vdm::size));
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
        for(int k=0;k<pre.size();k++) truths[k]=truth(pre.get(k).expression(),c);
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
          for(int k=0;k<post.size();k++) truths[k]=truth(post.get(k).expression(),c);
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
      Obj c=obj(); put(c,"args",array(Arrays.asList(g.first.args()),Vdm::ex)); put(c,"before",array(ext,f->ex(g.first.state()[f])));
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
      else { put(r,"args",array(Arrays.asList(sc.args()),Vdm::ex)); put(r,"before",array(ext,f->ex(sc.state()[f]))); put(r,"alsoFalse",indices(t,k)); }
      refusalsOut.add(r);
    }
    put(o,"refusals",new Arr(refusalsOut));
    List<J> wrongOut=new ArrayList<>();
    for(int k=0;k<wrongs.length;k++) {
      Wrong w=wrongs[k]; Obj r=obj(); put(r,"conjunct",n(k));
      if(w==null) { put(r,"args",new Nil()); put(r,"before",new Nil()); put(r,"allowed",new Nil()); put(r,"wrong",new Nil()); put(r,"alsoFalse",new Arr(List.of())); }
      else {
        Set<String> known=new HashSet<>(); for(Value v:w.scenario.state()) tokens(v,known); for(Value a:w.scenario.args()) tokens(a,known);
        put(r,"args",array(Arrays.asList(w.scenario.args()),Vdm::ex)); put(r,"before",array(ext,f->ex(w.scenario.state()[f])));
        put(r,"allowed",array(w.allowed,a->outcome(a,wr,known))); put(r,"wrong",outcome(w.wrong,wr,known)); put(r,"alsoFalse",indices(w.wrong.post(),k));
      }
      wrongOut.add(r);
    }
    put(o,"wrongs",new Arr(wrongOut)); put(o,"limits",array(limits,l->s(l.name())));
  }
  /** The `--` comment lines directly above a definition, joined; empty when there are none. */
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
  /** Outcomes within 2 edits of the written fields (3 when none within 2 is allowed), each with every result value. */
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
            for(int k=0;k<post.size();k++) truths[k]=truth(post.get(k).expression(),c);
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
  /** A value's text with set and map elements sorted, so equal values give equal keys whatever their insertion order; tokens outside `known` (when given) become `*`. */
  static String norm(Value original,Set<String> known) {
    Value v=original.deref();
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
  /** Membership and equality facts between arguments and the read fields; scenarios with equal facts behave alike, so one per fact set is searched. */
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
  static double ms(long start) { return (System.nanoTime()-start)/1_000_000.0; }
  /** Modules whose predicates are sampled and whose obligations QuickCheck checks; null means every module. */
  static Set<String> checkModules=null;
  static Set<String> checkLaws=null;
  static boolean inSlice(String module) { return checkModules==null || checkModules.contains(module); }
  static boolean invariantsAssumed=false;
  static long timeoutMillis=0;
  static String samplesFile=null;
  static Map<String,Map<String,String>> samples() throws Exception {
    Map<String,Map<String,String>> out=new HashMap<>();
    if(samplesFile==null) return out;
    for(String line:java.nio.file.Files.readAllLines(java.nio.file.Path.of(samplesFile))) {
      if(line.isBlank()) continue;
      String[] f=line.split("\t",3);
      out.computeIfAbsent(f[0],k->new HashMap<>()).put(f[1],f[2]);
    }
    return out;
  }
  static void sampled(ProofObligation p,StrategyResults values,Map<String,Map<String,String>> samples,ModuleInterpreter interpreter) throws Exception {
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
  static final long MAX_PO_COMBINATIONS = 1_000_000L;
  static String poCombinationError(StrategyResults values) {
    if (values == null || values.possibleValues == null || values.possibleValues.isEmpty()) return null;
    BigInteger product = BigInteger.ONE;
    TreeMap<String, Integer> sizes = new TreeMap<>();
    for (var entry : values.possibleValues.entrySet()) {
      int sz = entry.getValue().size();
      if (sz == 0) return null;
      sizes.put(entry.getKey().split(":", 2)[0], sz);
      product = product.multiply(BigInteger.valueOf(sz));
    }
    if (product.compareTo(BigInteger.valueOf(MAX_PO_COMBINATIONS)) <= 0) return null;
    List<String> parts = new ArrayList<>(sizes.size());
    for (var entry : sizes.entrySet()) parts.add(entry.getKey() + "=" + entry.getValue());
    return "QuickCheck binding space exceeds limit " + MAX_PO_COMBINATIONS + " (" + product + " combinations: " + String.join(", ", parts) + ")";
  }
  static void checkWithin(QuickCheck qc,ProofObligation p,StrategyResults values) throws InterruptedException {
    if(timeoutMillis<=0) { qc.checkObligation(p,values); return; }
    ConsoleExecTimer timer=new ConsoleExecTimer(timeoutMillis);
    timer.start();
    try { qc.checkObligation(p,values); }
    finally { timer.interrupt(); timer.join(); Breakpoint.setExecInterrupt(0); }
  }
  record CachedPo(String status, String message, String qualifier, List<String> emptyBindings, TreeMap<String, String> counterexample) {}
  static final Map<String, CachedPo> PO_MEM_CACHE = new HashMap<>();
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
    Boolean initOk;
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

  static String b64Enc(String v) {
    return Base64.getEncoder().encodeToString(v.getBytes(java.nio.charset.StandardCharsets.UTF_8));
  }

  static String b64Dec(String v) {
    return new String(Base64.getDecoder().decode(v), java.nio.charset.StandardCharsets.UTF_8);
  }

  static CachedPo poCacheGet(String dir, String key) {
    CachedPo mem = PO_MEM_CACHE.get(key);
    if (mem != null) return mem;
    java.nio.file.Path path = java.nio.file.Path.of(dir, "vdmpo-" + key + ".txt");
    if (!java.nio.file.Files.exists(path)) return null;
    try {
      List<String> lines = java.nio.file.Files.readAllLines(path, java.nio.charset.StandardCharsets.UTF_8);
      if (lines.size() < 4) return null;
      String status = lines.get(0);
      String msg = lines.get(1).startsWith("+") ? b64Dec(lines.get(1).substring(1)) : null;
      String qual = lines.get(2).startsWith("+") ? b64Dec(lines.get(2).substring(1)) : null;
      List<String> empty = new ArrayList<>();
      String ebLine = lines.get(3);
      if (!ebLine.isEmpty()) {
        for (String part : ebLine.split(",")) empty.add(b64Dec(part));
      }
      TreeMap<String, String> cex = new TreeMap<>();
      for (int i = 4; i < lines.size(); i++) {
        String l = lines.get(i);
        int eq = l.indexOf('=');
        if (eq > 0) cex.put(b64Dec(l.substring(0, eq)), b64Dec(l.substring(eq + 1)));
      }
      CachedPo loaded = new CachedPo(status, msg, qual, empty, cex);
      if (PO_MEM_CACHE.size() >= 8192) PO_MEM_CACHE.clear();
      PO_MEM_CACHE.put(key, loaded);
      return loaded;
    } catch (Exception ignored) {
      return null;
    }
  }

  static void poCachePut(String dir, String key, CachedPo po) {
    if (PO_MEM_CACHE.size() >= 8192) PO_MEM_CACHE.clear();
    PO_MEM_CACHE.put(key, po);
    try {
      StringBuilder sb = new StringBuilder();
      sb.append(po.status()).append('\n');
      sb.append(po.message() == null ? "-" : "+" + b64Enc(po.message())).append('\n');
      sb.append(po.qualifier() == null ? "-" : "+" + b64Enc(po.qualifier())).append('\n');
      for (int i = 0; i < po.emptyBindings().size(); i++) {
        if (i > 0) sb.append(',');
        sb.append(b64Enc(po.emptyBindings().get(i)));
      }
      sb.append('\n');
      for (var e : po.counterexample().entrySet()) {
        sb.append(b64Enc(e.getKey())).append('=').append(b64Enc(e.getValue())).append('\n');
      }
      java.nio.file.Path root = java.nio.file.Path.of(dir);
      java.nio.file.Files.createDirectories(root);
      java.nio.file.Path tmp = root.resolve(".vdmpo-" + key + "." + ProcessHandle.current().pid() + "." + System.nanoTime() + ".tmp");
      java.nio.file.Files.writeString(tmp, sb.toString(), java.nio.charset.StandardCharsets.UTF_8);
      try {
        java.nio.file.Files.move(tmp, root.resolve("vdmpo-" + key + ".txt"), java.nio.file.StandardCopyOption.ATOMIC_MOVE, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
      } catch (Exception ignored) {
        java.nio.file.Files.deleteIfExists(tmp);
      }
    } catch (Exception ignored) {
    }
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
    key.append("po-v2\0").append(modName).append('\0').append(p.kind.name()).append('\0')
       .append(p.name).append('\0').append(invariantsAssumed).append('\0').append(p.getSource()).append('\0');
    for (String d : defs) key.append(d).append('\0');
    return sha256Hex(key.toString());
  }

  static J obligations(TCModuleList tc, CompiledUnit unit, String activeCacheDir) throws Exception {
    if(checkModules!=null && checkModules.isEmpty()) return new Arr(List.of());
    if(unit!=null && Boolean.FALSE.equals(unit.initOk)) return new Arr(List.of());
    POModuleList modules=ClassMapper.getInstance(PONode.MAPPINGS).init().convert(tc);
    ProofObligationList obligations=modules.getProofObligations();
    obligations.renumber();
    if(checkModules!=null) obligations.removeIf(p->!inSlice(p.location.module));
    if(checkLaws!=null) obligations.removeIf(p->p.kind!=POType.FUNC_POST_CONDITION || !checkLaws.contains(p.name.split(";")[0].trim()));
    Map<ProofObligation,List<J>> poErrors=new IdentityHashMap<>();
    Set<File> sources=new HashSet<>();
    for(TCModule m:tc) sources.addAll(m.files);
    for(ProofObligation p:obligations) if(!p.isCheckable && ProofObligation.PO_HAS_ERRORS.equals(p.message)) poErrors.put(p,poTypeErrors(modules,p,sources));
    Map<ProofObligation,List<String>> emptyBindings=new IdentityHashMap<>();
    Map<ProofObligation,String> explodedPos=new IdentityHashMap<>();
    Map<ProofObligation,CachedPo> cachedPos=new IdentityHashMap<>();
    String cacheDir=(samplesFile==null && timeoutMillis<=0)?activeCacheDir:null;
    if(!obligations.isEmpty()) {
      Map<ProofObligation,String> poKeys=new IdentityHashMap<>();
      List<ProofObligation> toCheck=new ArrayList<>();
      PoIndex poIndex=null;
      if(cacheDir!=null) {
        poIndex=unit!=null && unit.poIndex!=null?unit.poIndex:buildPoIndex(tc);
        if(unit!=null && unit.poIndex==null) unit.poIndex=poIndex;
      }
      for(ProofObligation p:obligations) {
        if(!p.isCheckable) continue;
        if(cacheDir!=null) {
          String key=poCacheKey(poIndex,p);
          CachedPo hit=poCacheGet(cacheDir,key);
          if(hit!=null) { cachedPos.put(p,hit); continue; }
          poKeys.put(p,key);
        }
        toCheck.add(p);
      }
      ModuleInterpreter interpreter=null;
      if(!toCheck.isEmpty() || unit==null || unit.initOk==null) {
        try {
          INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
          interpreter=new ModuleInterpreter(in,tc); interpreter.init();
        } catch(Exception e) { interpreter=null; }
        if(unit!=null) unit.initOk=(interpreter!=null);
        if(interpreter==null) return new Arr(List.of());
        interpreter.setDefaultName(tc.get(0).name.getName());
      }
      if(!toCheck.isEmpty()) {
        QCConsole.setQuiet(true); QCConsole.setVerbose(false);
        boolean invchecks=Settings.invchecks;
        if(invariantsAssumed) Settings.invchecks=false;
        try {
          QuickCheck qc=new QuickCheck();
          List<String> options=new ArrayList<>(List.of("-finite:size","1024","-fixed:size","20"));
          qc.loadStrategies(options);
          if(qc.hasErrors() || !options.isEmpty()) throw new IllegalStateException("QuickCheck strategies failed to load");
          ProofObligationList sub=new ProofObligationList();
          sub.addAll(toCheck);
          ProofObligationList chosen=qc.getPOs(sub,List.of(),List.of(".*"));
          if(qc.hasErrors() || !qc.initStrategies()) throw new IllegalStateException("QuickCheck initialization failed");
          Map<String,Map<String,String>> samples=samples();
          String defaultName=interpreter.getDefaultName();
          for(ProofObligation p:chosen) {
            if(!p.isCheckable) continue;
            qc.resetErrors();
            var values=qc.getValues(p);
            if(qc.hasErrors()) p.markUnchecked("QuickCheck could not generate bindings");
            else {
              try { sampled(p,values,samples,interpreter); } finally { interpreter.setDefaultName(defaultName); }
              emptyBindings.put(p,values.possibleValues.entrySet().stream().filter(e->e.getValue().isEmpty()).map(e->e.getKey().split(":",2)[0]).sorted().toList());
              String exploded=poCombinationError(values);
              if(exploded!=null) explodedPos.put(p,exploded);
              else checkWithin(qc,p,values);
            }
            if(cacheDir!=null) {
              String key=poKeys.get(p);
              if(key!=null) {
                String exploded=explodedPos.get(p);
                if(exploded!=null) {
                  poCachePut(cacheDir,key,new CachedPo("EXPLODED",exploded,null,emptyBindings.getOrDefault(p,List.of()),new TreeMap<>()));
                } else {
                  TreeMap<String,String> cex=new TreeMap<>();
                  if(p.counterexample!=null) p.counterexample.entrySet().forEach(e->cex.put(e.getKey().toString(),e.getValue().toString()));
                  poCachePut(cacheDir,key,new CachedPo(p.status.name(),p.message,p.qualifier,emptyBindings.getOrDefault(p,List.of()),cex));
                }
              }
            }
          }
        } finally { Settings.invchecks=invchecks; }
      }
    }
    return array(obligations,p->{
      Obj x=obj(); put(x,"number",n(p.number)); put(x,"kind",s(p.kind.name())); put(x,"name",s(p.name));
      put(x,"module",s(p.location.module)); put(x,"location",loc(p.location)); put(x,"expression",s(p.getSource()));
      CachedPo hit=cachedPos.get(p);
      if(hit!=null) {
        put(x,"status",s(hit.status())); put(x,"checkable",b(p.isCheckable)); put(x,"message",s(hit.message())); put(x,"qualifier",s(hit.qualifier()));
        if(hit.status().equals(POStatus.UNCHECKED.name())) put(x,"errors",new Arr(List.of()));
        put(x,"emptyBindings",new Arr(hit.emptyBindings().stream().map(Vdm::s).toList()));
        Obj bindings=obj();
        hit.counterexample().forEach((k,v)->put(bindings,k,s(v)));
        put(x,"counterexample",bindings);
        return x;
      }
      String exploded=explodedPos.get(p);
      if(exploded!=null) {
        put(x,"status",s("EXPLODED")); put(x,"checkable",b(p.isCheckable)); put(x,"message",s(exploded)); put(x,"qualifier",s(null));
        put(x,"emptyBindings",new Arr(emptyBindings.getOrDefault(p,List.of()).stream().map(Vdm::s).toList()));
        put(x,"counterexample",obj());
        return x;
      }
      put(x,"status",s(p.status.name())); put(x,"checkable",b(p.isCheckable)); put(x,"message",s(p.message)); put(x,"qualifier",s(p.qualifier));
      if(p.status==POStatus.UNCHECKED) put(x,"errors",new Arr(poErrors.getOrDefault(p,List.of())));
      put(x,"emptyBindings",new Arr(emptyBindings.getOrDefault(p,List.of()).stream().map(Vdm::s).toList()));
      Obj bindings=obj();
      if(p.counterexample!=null) p.counterexample.entrySet().stream().sorted(Map.Entry.comparingByKey()).forEach(e->put(bindings,e.getKey().toString(),s(e.getValue().toString())));
      put(x,"counterexample",bindings); return x;
    });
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
  static J run(String[] args) throws Exception { return run(args, null); }
  static J run(String[] args, String stdinText) throws Exception {
    checkModules=null; checkLaws=null; invariantsAssumed=false; timeoutMillis=0; samplesFile=null;
    looseOnly=false; looseDeadlineNs=0; currentModuleHashes=null; currentSampleCacheDir=null; allTypes.clear(); lexedFiles.clear(); Breakpoint.setExecInterrupt(0);
    if(args.length<2) throw new IllegalArgumentException("Usage: Vdm.java project|obligations [--check=m1,m2] files... OR examples files... OR eval files... < [[module, expression], ...]");
    String cmd=args[0]; if(!Set.of("project","obligations","eval","examples","loose").contains(cmd)) throw new IllegalArgumentException("Unknown subcommand "+cmd);
    int first=1;
    while(first<args.length && args[first].startsWith("--")) {
      String flag=args[first];
      if(flag.startsWith("--check=")) {
        String list=flag.substring("--check=".length());
        checkModules=list.isEmpty()?Set.of():Set.of(list.split(","));
      } else if(flag.startsWith("--laws=")) {
        String list=flag.substring("--laws=".length());
        checkLaws=list.isEmpty()?Set.of():Set.of(list.split(","));
      } else if(flag.equals("--assume-invariants")) invariantsAssumed=true;
      else if(flag.startsWith("--samples=")) samplesFile=flag.substring("--samples=".length());
      else if(flag.startsWith("--timeout=")) timeoutMillis=Long.parseLong(flag.substring("--timeout=".length()));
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
    if(ok && cmd.equals("project")) {
      List<J> projectionMessages=new ArrayList<>(((Arr)out.fields.get("typecheckDiagnostics")).items);
      ModuleInterpreter interpreter=null;
      J initFailure=new Nil();
      try {
        INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
        interpreter=new ModuleInterpreter(in,tc); interpreter.init();
      } catch(Exception e) {
        ContextException runtime=e instanceof ContextException c?c:null;
        LexLocation location=runtime!=null?runtime.location:tc.get(0).name.getLocation();
        Obj failure=obj(); put(failure,"cause",n(runtime!=null?runtime.number:0));
        put(failure,"diagnostic",diagnostic(new VDMError(0,"Cannot initialize contract state: "+e.getMessage(),location),"error"));
        initFailure=failure;
        interpreter=null;
      }
      if(unit!=null) unit.initOk=(interpreter!=null);
      ModuleInterpreter initialized=interpreter;
      if(initialized!=null && activeCacheDir!=null) {
        if(unit!=null && unit.reachHashes!=null) currentModuleHashes=unit.reachHashes;
        else {
          currentModuleHashes=computeModuleReachHashes(tc);
          if(unit!=null) unit.reachHashes=currentModuleHashes;
        }
        currentSampleCacheDir=activeCacheDir;
      }
      try {
        put(out,"modules",array(tc,m->module(m,initialized,projectionMessages)));
      } finally {
        currentModuleHashes=null;
        currentSampleCacheDir=null;
      }
      put(out,"typecheckDiagnostics",new Arr(projectionMessages));
      put(out,"initFailure",initFailure);
    }
    if(ok && cmd.equals("obligations")) {
      long poStart=System.nanoTime();
      put(out,"proofObligations",obligations(tc,unit,activeCacheDir)); put(out,"poMs",n(ms(poStart)));
    }
    if(ok && cmd.equals("examples")) {
      long examplesStart=System.nanoTime();
      List<J> modules=new ArrayList<>();
      if(checkModules==null || !checkModules.isEmpty()) {
        INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
        ModuleInterpreter interpreter=new ModuleInterpreter(in,tc); interpreter.init();
        if(unit!=null) unit.initOk=true;
        boolean invchecks=Settings.invchecks;
        Settings.invchecks=false;
        try { for(TCModule m:tc) if(inSlice(m.name.getName())) modules.add(examples(m,in,interpreter)); }
        finally { Settings.invchecks=invchecks; }
      }
      put(out,"modules",new Arr(modules));
      put(out,"examplesMs",n(ms(examplesStart)));
    }
    if(ok && cmd.equals("loose")) {
      List<J> modules=new ArrayList<>();
      if(checkModules==null || !checkModules.isEmpty()) {
        ModuleInterpreter interpreter=null; INModuleList in=null;
        if(unit==null || !Boolean.FALSE.equals(unit.initOk)) {
          try {
            in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
            interpreter=new ModuleInterpreter(in,tc); interpreter.init();
          } catch(Exception e) { interpreter=null; }
          if(unit!=null) unit.initOk=(interpreter!=null);
        }
        if(interpreter!=null) {
          long looseStart=System.nanoTime(); looseOnly=true;
          looseDeadlineNs=timeoutMillis>0?total+timeoutMillis*1_000_000L:0;
          try {
            checkLooseDeadline();
            for(TCModule m:tc) if(inSlice(m.name.getName())) {
              checkLooseDeadline();
              modules.add(examples(m,in,interpreter));
            }
          } catch(DeadlineExceeded d) {
            put(out,"deadline",b(true));
          } finally {
            looseOnly=false;
            looseDeadlineNs=0;
          }
          put(out,"looseMs",n(ms(looseStart)));
        }
      }
      put(out,"modules",new Arr(modules));
    }
    if(ok && cmd.equals("eval")) {
      String raw=stdinText!=null?stdinText:new String(System.in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
      List<String[]> items=new Expressions(raw).parse();
      long initStart=System.nanoTime(); INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
      ModuleInterpreter interpreter=new ModuleInterpreter(in,tc); interpreter.init();
      if(unit!=null) unit.initOk=true;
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
