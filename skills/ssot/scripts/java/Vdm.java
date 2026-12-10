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
import quickcheck.QuickCheck;
import quickcheck.commands.QCConsole;
import com.fujitsu.vdmj.in.modules.INModuleList;
import com.fujitsu.vdmj.runtime.*;
import com.fujitsu.vdmj.messages.*;
import com.fujitsu.vdmj.values.*;
import java.io.*;
import java.util.*;
import java.util.function.Function;

public class Vdm {
  // A small JSON boundary algebra; all compiler data stays in VDMJ's typed models.
  sealed interface J permits Obj, Arr, Str, Num, Bool, Nil {}
  record Obj(LinkedHashMap<String,J> fields) implements J {}
  record Arr(List<J> items) implements J {}
  record Str(String value) implements J {}
  record Num(Number value) implements J {}
  record Bool(boolean value) implements J {}
  record Nil() implements J {}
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
  static J sample(TCExplicitFunctionDefinition predicate,ModuleInterpreter interpreter,boolean invariant) {
    if(predicate==null || interpreter==null || !inSlice(predicate.name.getModule()) || (predicate.typeParams!=null && !predicate.typeParams.isEmpty())) return new Nil();
    J[] result=new J[1]; RuntimeException[] failure=new RuntimeException[1];
    Thread worker=new Thread(()->{ try { result[0]=sampleOnThread(predicate,interpreter,invariant); } catch(RuntimeException e) { failure[0]=e; } },"ssot-sample");
    worker.start();
    try { worker.join(); } catch(InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException("Sampling "+predicate.name+" interrupted",e); }
    if(failure[0]!=null) throw failure[0];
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
    else if(d instanceof TCValueDefinition z) { put(x,"category",s("value")); put(x,"pattern",s(z.pattern.toString())); put(x,"names",array(z.pattern.getVariableNames(),a->s(a.getName()))); put(x,"type",type(z.getType(),false)); put(x,"expression",s(z.exp.toString())); }
    else if(d instanceof TCImplicitOperationDefinition z) {
      callable(x,"operation","implicit",implicitParams(z.parameterPatterns),z.result==null?result(null,z.type.result):param(z.result.pattern,z.result.type),z.precondition,z.postcondition);
      put(x,"preType",z.predef==null?new Nil():type(z.predef.type,false)); put(x,"postType",z.postdef==null?new Nil():type(z.postdef.type,false));
      operation(x,z.body,z.postcondition,z.externals,z.name.getModule(),z.stateDefinition); put(x,"preSample",sample(z.predef,interpreter,false)); put(x,"postSample",sample(z.postdef,interpreter,false));
    }
    else if(d instanceof TCExplicitOperationDefinition z) {
      callable(x,"operation","explicit",explicitParams(z.parameterPatterns,z.type.parameters),result("RESULT",z.type.result),z.precondition,z.postcondition);
      put(x,"body",s(z.body instanceof TCNotYetSpecifiedStatement?"notYetSpecified":"specified"));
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
      put(x,"body",s(z.body instanceof TCNotYetSpecifiedExpression?"notYetSpecified":"specified"));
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
    return x;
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
  static final int STATE_TOKENS=2, ARG_TOKENS=3, POOL=3, LIMIT=64, STATES=50_000, SCENARIOS=20_000, SEARCHES=160, FRONTIER=4_000, GROUPS=8, OUTCOMES=6, FACTS=3;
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
    List<Value[]> out=new ArrayList<>(); int n=pools.size(); int[] at=new int[n];
    for(List<Value> pool:pools) if(pool.isEmpty()) return out;
    while(out.size()<cap) {
      Value[] row=new Value[n]; for(int i=0;i<n;i++) row[i]=pools.get(i).get(at[i]); out.add(row);
      int i=n-1; while(i>=0 && ++at[i]>=pools.get(i).size()) { at[i]=0; i--; }
      if(i<0) break;
    }
    return out;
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
      if(!visiting.add(key)) throw new UnsupportedOperationException("递归类型不能枚举例子");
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
        else throw new UnsupportedOperationException("类型 "+type+" 不能枚举例子");
        out.sort(Comparator.comparingInt(Vdm::size));
        List<Value> kept=out.size()>LIMIT?new ArrayList<>(out.subList(0,LIMIT)):out;
        universes.put(key,kept); return kept;
      } finally {
        visiting.remove(key);
      }
    }
    List<Value> pool(TCType element,int width) throws Exception { List<Value> u=universe(element,width); return u.subList(0,Math.min(POOL,u.size())); }
    Boolean[] invariant(Value[] state) {
      Boolean[] out=new Boolean[inv.size()];
      if(inv.isEmpty()) return out;
      try {
        Context c=new Context(LexLocation.ANY,"ssot example invariant",base);
        c.putList(invPattern.getNamedValues(new RecordValue(record,new ValueList(state),base),c));
        for(int i=0;i<out.length;i++) out[i]=truth(inv.get(i).expression(),c);
      } catch(Exception e) { /* a pattern that does not match leaves every conjunct undefined */ }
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
  static final class Group {
    final String key; final Scenario first; final List<Candidate> outcomes; final List<Set<String>> facts=new ArrayList<>(); int count;
    Group(String key,Scenario first,List<Candidate> outcomes) { this.key=key; this.first=first; this.outcomes=outcomes; }
  }
  static final class Wrong {
    final Scenario scenario; final List<Candidate> allowed; final Candidate wrong; final int others, distance;
    Wrong(Scenario scenario,List<Candidate> allowed,Candidate wrong,int others,int distance) { this.scenario=scenario; this.allowed=allowed; this.wrong=wrong; this.others=others; this.distance=distance; }
  }

  static J examples(TCModule tm,INModuleList in,ModuleInterpreter interpreter) {
    Obj x=obj(); put(x,"name",s(tm.name.getName()));
    try { examplesInto(x,tm,in,interpreter); put(x,"skipped",new Nil()); }
    catch(Exception e) { put(x,"skipped",s(e.getMessage()==null?e.getClass().getSimpleName():e.getMessage())); }
    return x;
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
    List<Boolean[]> invTruths=new ArrayList<>(); for(Value[] st:states) invTruths.add(ex.invariant(st));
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
      var inop=im.defs.stream().filter(d->d instanceof com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition z && z.name.getName().equals(op.name.getName())).map(d->(com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition)d).findFirst().orElseThrow();
      Obj o=obj(); put(o,"name",s(op.name.getName()));
      try { operationExamples(o,ex,op,inop,fields,valid); put(o,"skipped",new Nil()); }
      catch(Exception e) { put(o,"skipped",s(e.getMessage()==null?e.getClass().getSimpleName():e.getMessage())); }
      opsOut.add(o);
    }
    put(x,"operations",new Arr(opsOut));
  }

  static void operationExamples(Obj o,Examples ex,TCImplicitOperationDefinition op,com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition inop,TCFieldList fields,List<Value[]> states) throws Exception {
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
    List<Value> results=new ArrayList<>();
    if(inop.result==null) results.add(null); else { List<Value> u=ex.universe(inop.result.type,ARG_TOKENS); results.addAll(u.subList(0,Math.min(8,u.size()))); }

    List<int[]> pairs=new ArrayList<>();
    for(int si=0;si<states.size();si++) for(int ai=0;ai<argRows.size();ai++) pairs.add(new int[]{si,ai,size(states.get(si))+size(argRows.get(ai))});
    pairs.sort(Comparator.comparingInt(p->p[2]));
    boolean complete=pairs.size()<=SCENARIOS;

    Scenario[] onlyFalse=new Scenario[pre.size()], firstFalse=new Scenario[pre.size()];
    Boolean[][] onlyTruths=new Boolean[pre.size()][], firstTruths=new Boolean[pre.size()][];
    Map<String,Group> groups=new LinkedHashMap<>(); Map<String,Boolean> signatures=new HashMap<>(); Set<String> seenScenarios=new HashSet<>();
    Wrong[] wrongs=new Wrong[post.size()];
    int searches=0, order=0;
    for(int pi=0;pi<pairs.size() && pi<SCENARIOS;pi++) {
      Value[] state=states.get(pairs.get(pi)[0]), args=argRows.get(pairs.get(pi)[1]);
      StringBuilder visible=new StringBuilder(); for(int f:ext) visible.append(norm(state[f],null)).append('|'); for(Value a:args) visible.append(norm(a,null)).append('|');
      if(!seenScenarios.add(visible.toString())) continue;
      Scenario sc=new Scenario(order++,state,args);
      Boolean[] truths=new Boolean[pre.size()];
      try {
        Context c=new Context(LexLocation.ANY,"ssot example pre",ex.base); bind(c,params,args,null,null,fields,state,null);
        for(int k=0;k<pre.size();k++) truths[k]=truth(pre.get(k).expression(),c);
      } catch(Exception e) { continue; }
      for(int k=0;k<pre.size();k++) {
        if(!Boolean.FALSE.equals(truths[k])) continue;
        if(onlyFalse[k]==null && untrue(truths,k)==0) { onlyFalse[k]=sc; onlyTruths[k]=truths; }
        boolean first=true; for(int j=0;j<k;j++) if(!Boolean.TRUE.equals(truths[j])) first=false;
        if(first && firstFalse[k]==null) { firstFalse[k]=sc; firstTruths[k]=truths; }
      }
      if(!allTrue(truths)) continue;
      Set<String> facts=facts(params,args,fields,ext,state);
      String signature=String.join("\u0000",new TreeSet<>(facts));
      if(signatures.containsKey(signature)) continue;
      if(searches>=SEARCHES) { complete=false; continue; }
      signatures.put(signature,true); searches++;
      List<Candidate> candidates=search(ex,params,inop,post,fields,wr,sc,results);
      List<Candidate> allowed=new ArrayList<>(); Set<String> keys=new HashSet<>();
      Set<String> known=new HashSet<>(); for(Value v:state) tokens(v,known); for(Value a:args) tokens(a,known);
      for(Candidate cand:candidates) if(cand.allowed() && keys.add(canonical(cand,wr,known))) allowed.add(cand);
      List<String> shapes=new ArrayList<>(); for(Candidate a:allowed) shapes.add(shape(a,sc,params,wr,known));
      String key=allowed.isEmpty()?"∅":String.join(";",new TreeSet<>(shapes));
      Group g=groups.computeIfAbsent(key,k2->new Group(k2,sc,allowed)); g.facts.add(facts); g.count++;
      if(allowed.isEmpty()) continue;
      for(Candidate cand:candidates) for(int k=0;k<post.size();k++) {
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
      put(c,"scenarios",n(g.count)); cases.add(c);
    }
    put(o,"cases",new Arr(cases)); put(o,"groups",n(groups.size()));
    List<J> refusals=new ArrayList<>();
    for(int k=0;k<pre.size();k++) {
      Scenario sc=onlyFalse[k]!=null?onlyFalse[k]:firstFalse[k]; Boolean[] t=onlyFalse[k]!=null?onlyTruths[k]:firstTruths[k];
      Obj r=obj(); put(r,"conjunct",n(k));
      if(sc==null) { put(r,"args",new Nil()); put(r,"before",new Nil()); put(r,"alsoFalse",new Arr(List.of())); }
      else { put(r,"args",array(Arrays.asList(sc.args()),Vdm::ex)); put(r,"before",array(ext,f->ex(sc.state()[f]))); put(r,"alsoFalse",indices(t,k)); }
      refusals.add(r);
    }
    put(o,"refusals",new Arr(refusals));
    List<J> wrongOut=new ArrayList<>();
    for(int k=0;k<post.size();k++) {
      Wrong w=wrongs[k]; Obj r=obj(); put(r,"conjunct",n(k));
      if(w==null) { put(r,"args",new Nil()); put(r,"before",new Nil()); put(r,"allowed",new Nil()); put(r,"wrong",new Nil()); put(r,"alsoFalse",new Arr(List.of())); }
      else {
        Set<String> known=new HashSet<>(); for(Value v:w.scenario.state()) tokens(v,known); for(Value a:w.scenario.args()) tokens(a,known);
        put(r,"args",array(Arrays.asList(w.scenario.args()),Vdm::ex)); put(r,"before",array(ext,f->ex(w.scenario.state()[f])));
        put(r,"allowed",array(w.allowed,a->outcome(a,wr,known))); put(r,"wrong",outcome(w.wrong,wr,known)); put(r,"alsoFalse",indices(w.wrong.post(),k));
      }
      wrongOut.add(r);
    }
    put(o,"wrongs",new Arr(wrongOut)); put(o,"complete",b(complete));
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
  /** Outcomes within 2 edits of the written fields (3 when none within 2 is allowed), each with every result value. */
  static List<Candidate> search(Examples ex,List<Param> params,com.fujitsu.vdmj.in.definitions.INImplicitOperationDefinition op,List<Conjunct> post,TCFieldList fields,List<Integer> wr,Scenario sc,List<Value> results) throws Exception {
    List<Candidate> out=new ArrayList<>(); List<Value[]> level=new ArrayList<>(); level.add(sc.state().clone());
    Set<String> seen=new HashSet<>(); seen.add(key(sc.state(),wr));
    boolean allowed=false;
    for(int depth=0;depth<=3 && !level.isEmpty();depth++) {
      if(depth==3 && allowed) break;
      for(Value[] neu:level) for(Value result:results) {
        Boolean[] truths=new Boolean[post.size()];
        try {
          Context c=new Context(LexLocation.ANY,"ssot example post",ex.base); bind(c,params,sc.args(),op.result==null?null:op.result.pattern,result,fields,sc.state(),neu);
          for(int k=0;k<post.size();k++) truths[k]=truth(post.get(k).expression(),c);
        } catch(Exception e) { continue; }
        boolean ok=allTrue(truths) && allTrue(ex.invariant(neu));
        allowed|=ok; out.add(new Candidate(result,neu,truths,ok));
      }
      if(depth==2 && allowed) break;
      List<Value[]> next=new ArrayList<>();
      for(Value[] v:level) for(int f:wr) for(Value e:ex.edits(v[f],fields.get(f).type)) {
        if(next.size()>=FRONTIER) break;
        Value[] w=v.clone(); w[f]=e;
        if(seen.add(key(w,wr))) next.add(w);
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
  static String shape(Candidate c,Scenario sc,List<Param> params,List<Integer> wr,Set<String> known) {
    StringBuilder out=new StringBuilder();
    Value r=c.result()==null?null:c.result().deref();
    if(r==null) out.append("");
    else if(r instanceof QuoteValue q) out.append('<').append(q.value).append('>');
    else if(r instanceof BooleanValue z) out.append(z.value);
    else {
      String same=null; for(int i=0;i<params.size();i++) if(sc.args()[i].equals(c.result())) { same="="+params.get(i).name(); break; }
      Set<String> mine=new HashSet<>(); tokens(r,mine);
      out.append(same!=null?same:(!mine.isEmpty() && !known.containsAll(mine))?"新":"已有");
    }
    for(int f:wr) {
      Value a=sc.state()[f].deref(), b2=c.state()[f].deref(); String kind;
      if(a.equals(b2)) kind="=";
      else if(a instanceof SetValue p && b2 instanceof SetValue q) {
        boolean grew=q.values.stream().anyMatch(v->!p.values.contains(v)), shrank=p.values.stream().anyMatch(v->!q.values.contains(v));
        kind=grew&&shrank?"±":grew?"+":"−";
      } else if(a instanceof MapValue p && b2 instanceof MapValue q) {
        boolean grew=q.values.keySet().stream().anyMatch(k->!p.values.containsKey(k)), shrank=p.values.keySet().stream().anyMatch(k->!q.values.containsKey(k));
        kind=grew&&shrank?"±":grew?"+":shrank?"−":"~";
      } else kind="~";
      out.append('|').append(kind);
    }
    return out.toString();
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
  static boolean inSlice(String module) { return checkModules==null || checkModules.contains(module); }
  static J obligations(TCModuleList tc) throws Exception {
    POModuleList modules=ClassMapper.getInstance(PONode.MAPPINGS).init().convert(tc);
    ProofObligationList obligations=modules.getProofObligations();
    obligations.renumber();
    // --scope: QuickCheck only the obligations of the slice's modules; numbering stays that of the whole project.
    if(checkModules!=null) obligations.removeIf(p->!inSlice(p.location.module));
    if(!obligations.isEmpty()) {
      QCConsole.setQuiet(true); QCConsole.setVerbose(false);
      QuickCheck qc=new QuickCheck();
      List<String> options=new ArrayList<>(List.of("-finite:size","1024","-fixed:size","20"));
      qc.loadStrategies(options);
      if(qc.hasErrors() || !options.isEmpty()) throw new IllegalStateException("QuickCheck strategies failed to load");
      ProofObligationList chosen=qc.getPOs(obligations,List.of(),List.of(".*"));
      if(qc.hasErrors() || !qc.initStrategies()) throw new IllegalStateException("QuickCheck initialization failed");
      // No wall-clock limit: each obligation is bounded by the strategy sizes above, so its status does not depend on machine load.
      for(ProofObligation p:chosen) {
        if(!p.isCheckable) continue;
        qc.resetErrors();
        var values=qc.getValues(p);
        if(qc.hasErrors()) p.markUnchecked("QuickCheck could not generate bindings");
        else qc.checkObligation(p,values);
      }
    }
    return array(obligations,p->{
      Obj x=obj(); put(x,"number",n(p.number)); put(x,"kind",s(p.kind.name())); put(x,"name",s(p.name));
      put(x,"module",s(p.location.module)); put(x,"location",loc(p.location)); put(x,"expression",s(p.getSource()));
      put(x,"status",s(p.status.name())); put(x,"checkable",b(p.isCheckable)); put(x,"message",s(p.message)); put(x,"qualifier",s(p.qualifier));
      Obj bindings=obj();
      if(p.counterexample!=null) p.counterexample.entrySet().stream().sorted(Map.Entry.comparingByKey()).forEach(e->put(bindings,e.getKey().toString(),s(e.getValue().toString())));
      put(x,"counterexample",bindings); return x;
    });
  }
  static J run(String[] args) throws Exception {
    if(args.length<2) throw new IllegalArgumentException("Usage: Vdm.java project|obligations [--check=m1,m2] files... OR examples files... OR eval files... < [[module, expression], ...]");
    String cmd=args[0]; if(!Set.of("project","obligations","eval","examples").contains(cmd)) throw new IllegalArgumentException("Unknown subcommand "+cmd);
    int first=1;
    if(args[1].startsWith("--check=")) {
      String list=args[1].substring("--check=".length());
      checkModules=list.isEmpty()?Set.of():Set.of(list.split(","));
      first=2;
    }
    long total=System.nanoTime(), parseStart=total;
    Settings.dialect=Dialect.VDM_SL; Settings.prechecks=true; Settings.postchecks=true; Settings.invchecks=true; Settings.dynamictypechecks=true;
    ASTModuleList ast=new ASTModuleList(); List<J> parseMessages=new ArrayList<>(); boolean parseFailed=false;
    for(int i=first;i<args.length;i++) {
      ModuleReader reader=new ModuleReader(new LexTokenReader(new File(args[i]),Dialect.VDM_SL));
      try { ast.addAll(reader.readModules()); parseMessages.addAll(((Arr)diagnostics(reader.getErrors(),reader.getWarnings())).items); parseFailed|=reader.getErrorCount()>0; }
      finally { reader.close(); }
    }
    Obj out=obj(); put(out,"command",s(cmd)); put(out,"parseDiagnostics",new Arr(parseMessages)); put(out,"parseMs",n(ms(parseStart)));
    if(parseFailed) { put(out,"ok",b(false)); put(out,"typecheckDiagnostics",new Arr(List.of())); put(out,"typecheckSkipped",b(true)); return out; }
    long checkStart=System.nanoTime(); TypeChecker.clearErrors();
    TCModuleList tc=ClassMapper.getInstance(TCNode.MAPPINGS).init().convert(ast); tc.combineDefaults(); new ModuleTypeChecker(tc).typeCheck();
    put(out,"typecheckDiagnostics",diagnostics(TypeChecker.getErrors(),TypeChecker.getWarnings())); put(out,"typecheckMs",n(ms(checkStart)));
    boolean ok=TypeChecker.getErrorCount()==0; put(out,"ok",b(ok));
    if(ok && cmd.equals("project")) {
      List<J> projectionMessages=new ArrayList<>(((Arr)out.fields.get("typecheckDiagnostics")).items);
      ModuleInterpreter interpreter=null;
      try {
        INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
        interpreter=new ModuleInterpreter(in,tc); interpreter.init();
      } catch(Exception e) {
        LexLocation location=e instanceof ContextException c?c.location:tc.get(0).name.getLocation();
        projectionMessages.add(diagnostic(new VDMError(0,"Cannot initialize contract state: "+e.getMessage(),location),"error"));
        interpreter=null;
      }
      ModuleInterpreter initialized=interpreter;
      put(out,"modules",array(tc,m->module(m,initialized,projectionMessages)));
      put(out,"typecheckDiagnostics",new Arr(projectionMessages));
    }
    // QuickCheck runs in its own process so the caller can overlap it with behaviour simulation; contract projection does not need it.
    // An uninitialisable state has no obligations to check; the project subcommand reports why.
    if(ok && cmd.equals("obligations")) {
      ModuleInterpreter interpreter;
      try {
        INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
        interpreter=new ModuleInterpreter(in,tc); interpreter.init();
      } catch(Exception e) { interpreter=null; }
      if(interpreter!=null) interpreter.setDefaultName(tc.get(0).name.getName());
      long poStart=System.nanoTime();
      put(out,"proofObligations",interpreter==null?new Arr(List.of()):obligations(tc)); put(out,"poMs",n(ms(poStart)));
      put(out,"poDiagnostics",diagnostics(TypeChecker.getErrors(),TypeChecker.getWarnings()));
    }
    if(ok && cmd.equals("examples")) {
      INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
      ModuleInterpreter interpreter=new ModuleInterpreter(in,tc); interpreter.init();
      long examplesStart=System.nanoTime(); boolean invchecks=Settings.invchecks;
      Settings.invchecks=false;
      try { put(out,"modules",array(tc,m->examples(m,in,interpreter))); }
      finally { Settings.invchecks=invchecks; }
      put(out,"examplesMs",n(ms(examplesStart)));
    }
    if(ok && cmd.equals("eval")) {
      List<String[]> items=new Expressions(new String(System.in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8)).parse();
      long initStart=System.nanoTime(); INModuleList in=ClassMapper.getInstance(INNode.MAPPINGS).init().convert(tc);
      ModuleInterpreter interpreter=new ModuleInterpreter(in,tc); interpreter.init();
      for(TCModule m:tc) for(TCDefinition d:m.defs) if(d instanceof TCTypeDefinition || d instanceof TCStateDefinition) allTypes.add(d);
      put(out,"initMs",n(ms(initStart))); long evalStart=System.nanoTime();
      Map<String,Value> cache=new HashMap<>();
      List<J> results=new ArrayList<>(); for(String[] item:items) {
        Obj x=obj(); put(x,"module",s(item[0])); put(x,"expression",s(item[1])); long one=System.nanoTime();
        try {
          // Bindings are evaluated in order; each may use the earlier ones. Identical constructions are evaluated once.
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
        }
        catch(InvalidExpressionException e) {
          Obj err=(Obj)error(e.cause); put(err,"kind",s("invalidExpression"));
          x.fields.putAll(err.fields);
        }
        catch(Exception e) { x.fields.putAll(((Obj)error(e)).fields); }
        put(x,"ms",n(ms(one))); results.add(x);
      }
      put(out,"results",new Arr(results)); put(out,"evalMs",n(ms(evalStart))); put(out,"count",n(results.size()));
    }
    put(out,"totalMs",n(ms(total))); return out;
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
      case Arr x -> { out.append('['); boolean first=true; for(J a:x.items) { if(!first) out.append(','); first=false; json(out,a); } out.append(']'); }
      case Obj x -> { out.append('{'); boolean first=true; for(var e:x.fields.entrySet()) { if(!first) out.append(','); first=false; quote(out,e.getKey()); out.append(':'); json(out,e.getValue()); } out.append('}'); }
    }
  }
  public static void main(String[] args) {
    PrintStream stdout=System.out; System.setOut(System.err);
    J result; try { result=run(args); } catch(Exception e) { result=error(e); }
    StringBuilder out=new StringBuilder(); json(out,result); stdout.println(out);
  }
}
