import com.fujitsu.vdmj.runtime.Context;
import com.fujitsu.vdmj.tc.types.*;
import com.fujitsu.vdmj.values.*;
import java.util.*;

final class Candidates {
  static final int NAMES=4, WIDEST=3, SPREAD=8, ROWS=6_000, DEEP=1_000, SHALLOW=16, GIVEN=8, NESTING=2;
  final Context base;
  final Map<String,List<Value>> built=new HashMap<>(), nested=new HashMap<>(), deep=new HashMap<>();
  final Set<String> open=new HashSet<>();
  long cuts=0;
  Candidates(Context base) { this.base=base; }

  List<Value> after(TCType type,List<Value> given,Set<String> writes) throws Exception {
    Map<List<Value>,Value> out=new LinkedHashMap<>();
    for(Value v:deep(type)) out.putIfAbsent(written(v,writes),v);
    List<Value> kept=new ArrayList<>(spread(new ArrayList<>(out.values()),SHALLOW));
    for(Value v:spread(given,GIVEN)) if(out.putIfAbsent(written(v,writes),v)==null) kept.add(v);
    return kept;
  }
  static List<Value> written(Value state,Set<String> writes) {
    List<Value> out=new ArrayList<>();
    for(FieldValue f:((RecordValue)state.deref()).fieldmap) if(writes.contains(f.name)) out.add(f.value);
    return out;
  }
  List<Value> shallow(TCType type,List<Value> given) throws Exception {
    if(token(type)) return names(NAMES);
    List<Value> all=deep(type);
    boolean few=all.size()<=given.size();
    Set<Value> out=new LinkedHashSet<>(few?all:spread(all,SHALLOW));
    out.addAll(few?given:spread(given,GIVEN));
    return new ArrayList<>(out);
  }
  List<Value> far(TCType type,List<Value> given) throws Exception {
    if(token(type)) return names(NAMES);
    Set<Value> out=new LinkedHashSet<>(deep(type));
    out.addAll(given);
    return new ArrayList<>(out);
  }
  List<Value> deep(TCType type) throws Exception {
    String key=key(type);
    List<Value> known=key==null?null:deep.get(key);
    if(known!=null) return known;
    Set<Value> out=new LinkedHashSet<>();
    for(int width=1;width<=WIDEST;width++) out.addAll(of(type,width));
    List<Value> kept=new ArrayList<>(out);
    if(key!=null) deep.put(key,kept);
    return kept;
  }

  static boolean token(TCType type) {
    TCType t=plain(type);
    return t instanceof TCTokenType || t instanceof TCNamedType n && n.invdef==null && token(n.type);
  }
  static List<Value> names(int count) {
    List<Value> out=new ArrayList<>();
    for(int i=1;i<=count;i++) out.add(new TokenValue(new SeqValue("n"+i)));
    return out;
  }
  static TCType plain(TCType type) { TCType t=type; while(t instanceof TCBracketType b) t=b.type; return t; }
  static String key(TCType type) {
    TCType t=plain(type);
    if(!(t instanceof TCInvariantType i)) return null;
    return Explore.typeKey(t)+(i.isMaximal()?"!":"");
  }
  static List<Value> spread(List<Value> all,int count) {
    if(all.size()<=count) return all;
    int near=count/2, rest=count-near;
    List<Value> out=new ArrayList<>(all.subList(0,near));
    for(int i=0;i<rest;i++) out.add(all.get(near+(int)((long)i*(all.size()-near)/rest)));
    return out;
  }

  List<Value> of(TCType type,int width) throws Exception {
    TCType t=plain(type);
    String name=key(t);
    if(name==null) return build(t,width);
    String key=name+"#"+width;
    List<Value> known=built.get(key);
    if(known!=null) return known;
    if(!open.add(key)) { cuts++; return nested.getOrDefault(key,List.of()); }
    boolean outermost=open.size()==1;
    long before=cuts;
    try {
      List<Value> out=build(t,width);
      if(cuts>before && outermost) for(int level=0;level<NESTING;level++) { nested.put(key,spread(out,SPREAD)); out=build(t,width); }
      if(cuts==before || outermost) built.put(key,out);
      return out;
    } finally {
      open.remove(key);
      if(outermost) nested.clear();
    }
  }
  List<Value> members(TCType type,int width) throws Exception { return spread(of(type,width),SPREAD); }
  List<Value> build(TCType t,int width) throws Exception {
    List<Value> out=new ArrayList<>();
    switch(t) {
      case TCNamedType n -> {
        if(token(n)) return names(width);
        for(Value v:of(n.type,width)) try { out.add(v.convertTo(n,base)); } catch(Exception e) { /* outside the type invariant */ }
        return out;
      }
      case TCTokenType z -> { return names(width); }
      case TCBooleanType z -> { return List.of(new BooleanValue(false),new BooleanValue(true)); }
      case TCQuoteType z -> { return List.of(new QuoteValue(z.value)); }
      case TCOptionalType z -> { out.add(new NilValue()); out.addAll(of(z.type,width)); }
      case TCUnionType z -> { Set<Value> all=new LinkedHashSet<>(); for(TCType member:z.types) all.addAll(of(member,width)); out.addAll(all); }
      case TCNaturalOneType z -> { for(int i=1;i<=width+1;i++) out.add(new NaturalOneValue(i)); }
      case TCNaturalType z -> { for(int i=0;i<=width;i++) out.add(new NaturalValue(i)); }
      case TCIntegerType z -> { for(int i=0;i<=width;i++) out.add(new IntegerValue(i)); out.add(new IntegerValue(-1)); }
      case TCRationalType z -> { for(int i=0;i<=width;i++) out.add(new RealValue(i)); }
      case TCRealType z -> { for(int i=0;i<=width;i++) out.add(new RealValue(i)); }
      case TCCharacterType z -> { out.add(new CharacterValue('a')); out.add(new CharacterValue('b')); }
      case TCSetType z -> {
        List<Value> pool=members(z.setof,width);
        if(!(z instanceof TCSet1Type)) out.add(new SetValue(new ValueSet()));
        for(Value a:pool) out.add(new SetValue(new ValueSet(a)));
        if(width>1) for(int i=0;i<pool.size();i++) for(int j=i+1;j<pool.size();j++) out.add(new SetValue(new ValueSet(pool.get(i),pool.get(j))));
      }
      case TCSeqType z -> {
        List<Value> pool=members(z.seqof,width);
        if(!(z instanceof TCSeq1Type)) out.add(new SeqValue(new ValueList()));
        for(Value a:pool) out.add(new SeqValue(new ValueList(a)));
        if(width>1) for(Value a:pool) for(Value b:pool) out.add(new SeqValue(new ValueList(a,b)));
      }
      case TCMapType z -> {
        List<Value> keys=members(z.from,width), values=members(z.to,width);
        out.add(new MapValue(new ValueMap()));
        for(Value k:keys) for(Value v:values) out.add(new MapValue(new ValueMap(k,v)));
        if(width>1) for(int i=0;i<keys.size();i++) for(int j=i+1;j<keys.size();j++) for(Value a:values) for(Value b:values) {
          if(z instanceof TCInMapType && a.equals(b)) continue;
          ValueMap map=new ValueMap(keys.get(i),a); map.put(keys.get(j),b); out.add(new MapValue(map));
        }
      }
      case TCProductType z -> { for(Value[] row:rows(z.types,width)) out.add(new TupleValue(new ValueList(row))); }
      case TCRecordType z -> {
        List<TCType> types=new ArrayList<>(); for(TCField f:z.fields) types.add(f.type);
        for(Value[] row:rows(types,width)) try { out.add(new RecordValue(z,new ValueList(row),base)); } catch(Exception e) { /* outside the record invariant */ }
      }
      default -> throw new Explore.Unenumerable("unenumerableType",String.valueOf(t),"type "+t+" cannot be enumerated");
    }
    out.sort(Comparator.comparingInt(Explore::size));
    return spread(out,DEEP);
  }
  List<Value[]> rows(List<TCType> types,int width) throws Exception {
    List<List<Value>> pools=new ArrayList<>();
    for(TCType type:types) pools.add(of(type,width));
    List<Value[]> out=Explore.product(pools,ROWS);
    if(out.size()<ROWS) return out;
    out=new ArrayList<>(out.subList(0,ROWS/2));
    Explore.Tuples drawn=new Explore.Tuples(pools.stream().mapToInt(List::size).toArray(),ROWS/2,new Random(ROWS));
    for(int[] at=drawn.next();at!=null;at=drawn.next()) {
      Value[] row=new Value[at.length];
      for(int i=0;i<at.length;i++) row[i]=pools.get(i).get(at[i]);
      out.add(row);
    }
    return out;
  }
}
