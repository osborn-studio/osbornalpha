import {refHash, type EvidenceRef} from '@/lib/evidence/ref';

export type HandlePrefix='F'|'M'|'I'|'L';
export interface PackRow {
  handle:string;
  label:string;
  publisher?:string;
  value_text:string;
  unit:string;
  period:string|null;
  grade:'value'|'file'|null;
  ref:EvidenceRef|null;
  live?:{source:string;fetched_at:string};
}
export interface EvidencePack {tool:string;rows:PackRow[];omitted:number;note?:string}
export type HandleRegistry=ReturnType<typeof createHandleRegistry>;
export function createHandleRegistry(){
  const counters={F:0,M:0,I:0,L:0};
  const rows=new Map<string,PackRow>();
  const refs=new Map<string,PackRow>();
  return {
    assign(prefix:HandlePrefix,input:Omit<PackRow,'handle'>){
      const hash=input.ref && refHash(input.ref);
      const existing=hash && refs.get(hash);
      if(existing)return existing;
      const row={...input,handle:prefix+(++counters[prefix])};
      rows.set(row.handle,row);
      if(hash)refs.set(hash,row);
      return row;
    },
    get:(handle:string)=>rows.get(handle),
    all:()=>Array.from(rows.values()),
  };
}

const clean=(s:string)=>s.replace(/[|\r\n\u2028\u2029]/g,' ');
export function renderPackForModel(pack:EvidencePack,budgetChars:number){
  const lines=[...pack.rows].sort((a,b)=>(b.period??'').localeCompare(a.period??'')).map(r=>{
    const grade=r.live ? `实时 · ${r.live.source} · ${r.live.fetched_at}` : r.grade==='value'?'值级':'文件级';
    return [r.handle,[r.label,r.period].filter(Boolean).join(' · '),r.value_text,r.unit,grade].map(clean).join(' | ');
  });
  const note=pack.note?clean(pack.note):'';
  let omitted=pack.omitted;
  let size=lines.reduce((n,s)=>n+s.length+1,0);
  for(;;){
    const footer=[note,omitted?`（另有 ${omitted} 行未列出）`:''].filter(Boolean).join('\n');
    if(size+footer.length-(footer?0:1)<=budgetChars)return [...lines,footer].filter(Boolean).join('\n');
    const last=lines.pop();
    if(!last)return '';
    size-=last.length+1;
    omitted++;
  }
}

export function truncateJson(value:unknown,budget:number):string{
  const json=JSON.stringify(value)??'null';
  if(json.length<=budget)return json;
  if(!value||typeof value!=='object')return 'null';
  const array=Array.isArray(value);
  const fields:string[]=[];
  let left=budget-2;
  for(const [key,v] of Object.entries(value)){
    const encoded=JSON.stringify(v);
    if(encoded===undefined)continue;
    const field=array?encoded:JSON.stringify(key)+':'+encoded;
    const cost=field.length+(fields.length?1:0);
    if(cost>left)continue;
    left-=cost;
    fields.push(field);
  }
  return array?'['+fields.join(',')+']':'{'+fields.join(',')+'}';
}

export function isEvidencePack(value:unknown):value is EvidencePack{
  if(!value||typeof value!=='object')return false;
  const pack=value as Partial<EvidencePack>;
  return typeof pack.tool==='string'&&typeof pack.omitted==='number'&&Array.isArray(pack.rows);
}
