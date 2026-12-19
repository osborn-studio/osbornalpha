// Exact rational arithmetic keeps decimal rounding independent of floating point tie errors.
export type Fraction={n:bigint;d:bigint};
type Failure='bad_expr'|'unknown_handle'|'div_zero';
type Result<T>={ok:true;value:T}|{ok:false;reason:Failure};
export function decimal(text:string):Fraction|undefined {
  const m=/^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(text.trim());
  if(!m||text.length>128)return;
  const places=(m[3]?.length??0)-Number(m[4]??0);
  if(Math.abs(places)>256)return;
  const n=BigInt(m[1]+m[2]+(m[3]??''));
  return places<0?{n:n*10n**BigInt(-places),d:1n}:{n,d:10n**BigInt(places)};
}
export function rounded({n,d}:Fraction,places:number){
  const magnitude=(n<0n?-n:n)*10n**BigInt(places);
  return (n<0n?-1n:1n)*((2n*magnitude+d)/(2n*d));
}
export function evalExact(expr:string,lookup:(handle:string)=>Fraction|undefined):Result<Fraction>{
  if(expr.length>512)return {ok:false,reason:'bad_expr'};
  const tokens=expr.match(/[FMIL]\d+|\d+(?:\.\d+)?|\S/g)??[];
  let pos=0;
  function atom():Fraction{
    const t=tokens[pos++];
    if(t==='('){
      const v=sum();
      if(tokens[pos++]!==')')throw Error('bad_expr');
      return v;
    }
    if(t==='-'){const v=atom();return {...v,n:-v.n};}
    if(!t)throw Error('bad_expr');
    if(/^[FMIL]\d+$/.test(t)){
      const v=lookup(t);
      if(!v)throw Error('unknown_handle');
      return v;
    }
    const v=decimal(t);
    if(!v)throw Error('bad_expr');
    return v;
  }
  function product(){
    let a=atom();
    while(tokens[pos]==='*'||tokens[pos]==='/'){
      const op=tokens[pos++], b=atom();
      if(op==='*')a={n:a.n*b.n,d:a.d*b.d};
      else {
        if(b.n===0n)throw Error('div_zero');
        const sign=b.n<0n?-1n:1n;
        a={n:a.n*b.d*sign,d:a.d*b.n*sign};
      }
    }
    return a;
  }
  function sum(){
    let a=product();
    while(tokens[pos]==='+'||tokens[pos]==='-'){
      const op=tokens[pos++], b=product();
      a={n:a.n*b.d+(op==='+'?b.n:-b.n)*a.d,d:a.d*b.d};
    }
    return a;
  }
  try{
    const value=sum();
    if(pos!==tokens.length)throw Error('bad_expr');
    return {ok:true,value};
  }catch(e){
    const reason=e instanceof Error?e.message:'';
    return {ok:false,reason:reason==='div_zero'||reason==='unknown_handle'?reason:'bad_expr'};
  }
}
export function evalExpr(expr:string,lookup:(handle:string)=>number|undefined):Result<number>{
  const result=evalExact(expr,h=>decimal(String(lookup(h))));
  if(!result.ok)return result;
  const value=Number(result.value.n)/Number(result.value.d);
  return Number.isFinite(value)?{ok:true,value}:{ok:false,reason:'bad_expr'};
}
