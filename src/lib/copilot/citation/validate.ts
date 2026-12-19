import {refHash} from '@/lib/evidence/ref';
import type {PackRow,HandleRegistry} from '../evidence-pack';
import type {CitationRow,ProvenanceSummary} from '../trace';
import {parseMarkers,type Marker} from './markers';
import {findNumbers,unitScale,type NumberSpan} from './numbers';
import {decimal,evalExact,rounded,type Fraction} from './calc';

type Registry=Pick<HandleRegistry,'get'>;
const currencyCodes:Record<string,string>={美元:'USD',人民币:'CNY',港元:'HKD',港币:'HKD',欧元:'EUR',日元:'JPY','¥':'CNY','$':'USD','€':'EUR',元:'CNY',RMB:'CNY'};
function currency(text:string){
  const code=text.match(/美元|人民币|港元|港币|欧元|日元|元|USD|RMB|CNY|HKD|EUR|JPY|[¥$€]/i)?.[0].toUpperCase();
  return code&&(currencyCodes[code]??code);
}
function matches(span:NumberSpan,amount:Fraction,unit:string,writtenUnit:string){
  const from=currency(unit),to=currency(writtenUnit);
  if(from&&to&&from!==to)return false;
  const percent=/[%％]|pct|percent/i.test(unit);
  if(span.percent&&from)return false;
  const multiplier=span.percent&&!percent&&/ratio|pure|比率|比例/i.test(unit)?100:1;
  const divisor=percent&&!span.percent?100:1;
  const adjusted={n:amount.n*BigInt(unitScale(unit)*multiplier),d:amount.d*BigInt(span.scale*divisor)};
  const raw=span.text.replaceAll(',','').replace(/[−－]/,'-').replace('＋','+').match(/^[+-]?\d+(?:\.\d+)?/)?.[0];
  const answer=raw&&decimal(raw);
  return !!answer&&rounded(adjusted,span.decimals)===rounded(answer,span.decimals);
}

function check(span:NumberSpan,ordinal:number,marker:Marker|undefined,unit:string,handles:Registry):CitationRow{
  const row:CitationRow={ordinal,char_start:span.start,char_end:span.end,number_text:span.text,
    class:'unsourced',check_result:'unmarked',grade:null,ref:null,ref_hash:null,handle:null,
    source_value_text:null,source_unit:null,expr:null,inputs:null,live_source:null,live_fetched_at:null};
  if(!marker||!Number.isFinite(span.value))return row;
  const fail=(reason:CitationRow['check_result']):CitationRow=>({...row,class:'mismatch',check_result:reason});
  const live=(data:NonNullable<PackRow['live']>):CitationRow=>({...row,class:'live',check_result:'ok',live_source:data.source,live_fetched_at:data.fetched_at});
  if(marker.kind==='ev'){
    row.handle=marker.handle;
    const source=handles.get(marker.handle);
    if(!source)return fail('unknown_handle');
    row.source_value_text=source.value_text;
    row.source_unit=source.unit;
    if(source.live)return live(source.live);
    if(!source.ref||!source.grade)return fail('unresolved');
    row.ref=source.ref;
    row.ref_hash=refHash(source.ref);
    row.grade=source.grade;
    const value=decimal(source.value_text);
    if(!value||!matches(span,value,source.unit,unit))return fail('mismatch');
    return {...row,class:'sourced',check_result:'ok'};
  }
  row.expr=marker.expr;
  const inputs=[...new Set(marker.expr.match(/[FMIL]\d+/g))];
  row.inputs=inputs;
  if(!inputs.length)return fail('bad_expr');
  const sources=inputs.map(h=>handles.get(h));
  if(sources.some(s=>!s))return fail('unknown_handle');
  if(sources.some(s=>!s?.live&&(!s?.ref||!s.grade)))return fail('unresolved');
  const result=evalExact(marker.expr,h=>decimal(handles.get(h)?.value_text??''));
  if(!result.ok)return fail(result.reason==='div_zero'?'bad_expr':result.reason);
  row.source_unit=span.percent?'%':'';
  const {n,d}=result.value;
  row.source_value_text=String(rounded({n,d},12)).replace(/^(-?)(\d+)$/,(_,sign,digits)=>{
    const padded=digits.padStart(13,'0');
    return sign+padded.slice(0,-12)+'.'+padded.slice(-12);
  }).replace(/\.?0+$/,'');
  const realtime=sources.find(s=>s?.live)?.live;
  if(realtime)return live(realtime);
  row.grade=sources.some(s=>s?.grade==='file')?'file':'value';
  const codes=new Set(sources.map(s=>currency(s!.unit)).filter(Boolean));
  const code=currency(unit);
  if(codes.size>1||(code&&codes.size&&!codes.has(code)))return fail('mismatch');
  // Expressions operate on the exact displayed tool decimals. A percent expression already includes *100.
  if(!matches(span,result.value,row.source_unit,unit))return fail('mismatch');
  return {...row,class:'derived',check_result:'ok'};
}

export function validateAnswer({text,handles}:{text:string;handles:Registry}){
  const {clean,markers}=parseMarkers(splitVerdict(text).body);
  const summary:ProvenanceSummary={total:0,sourced:0,derived:0,live:0,unsourced:0,mismatch:0};
  const spans=findNumbers(clean);
  let cursor=0;
  const citations=spans.map((span,i)=>{
    while(cursor<markers.length&&markers[cursor].cleanPos<span.end)cursor++;
    const next=markers[cursor];
    let marker:Marker|undefined;
    let unit='';
    if(next&&next.cleanPos<=(spans[i+1]?.start??clean.length)){
      unit=clean.slice(span.end,next.cleanPos).trim();
      if(/^(?:(?:美元|人民币|港元|港币|欧元|日元|元|股|份|倍|点|人|家|次|天|USD|CNY|RMB|HKD|JPY|EUR|shares?|points?|[¥$€])\s*)*$/i.test(unit)){
        if(unit){
          span.end=next.cleanPos-clean.slice(span.end,next.cleanPos).match(/\s*$/)![0].length;
          span.text=clean.slice(span.start,span.end);
        }
        marker=next;
        cursor++;
      }
    }
    unit=(clean.slice(Math.max(0,span.start-12),span.start).match(/(?:USD|CNY|RMB|HKD|EUR|JPY|[¥$€])\s*$/i)?.[0]??'')+unit;
    const row=check(span,i,marker,unit,handles);
    summary.total++;
    summary[row.class]++;
    return row;
  });
  return {clean,citations,summary};
}

// Parse JSON separately: the braces of an evidence mark can fool a greedy JSON extractor.
export function splitVerdict(text:string){
  const fenced=[...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for(const match of fenced.reverse()){
    try{
      const verdict=JSON.parse(match[1]);
      if(verdict&&typeof verdict==='object')return {body:(text.slice(0,match.index)+text.slice(match.index!+match[0].length)).trimEnd(),verdict};
    }catch{/* Ordinary code block. */}
  }
  const trailing=text.match(/(?:^|\n)[ \t]*(\{[\s\S]*\})\s*$/);
  if(trailing){
    try{return {body:text.slice(0,trailing.index).trimEnd(),verdict:JSON.parse(trailing[1])};}catch{/* Plain prose. */}
  }
  return {body:text,verdict:null};
}

export function annotatedOutput({clean,citations,summary}:ReturnType<typeof validateAnswer>,handles:Registry):import('./events').AnnotatedOutput {
  const sources=new Map<string,PackRow>();
  const annotations=citations.map(row=>{
    const inputs=Array.isArray(row.inputs)?row.inputs as string[]:undefined;
    for(const handle of row.handle?[row.handle]:inputs??[]){
      const source=handles.get(handle);
      if(source)sources.set(handle,source);
    }
    return {
      ordinal:row.ordinal,start:row.char_start!,end:row.char_end!,class:row.class,check:row.check_result,
      handle:row.handle??undefined,expr:row.expr??undefined,inputs,grade:row.grade,
      result:row.source_value_text??undefined,unit:row.source_unit??undefined,
    };
  });
  return {answer:{text:clean,citations:annotations},provenance:{summary,sources:[...sources.values()]}};
}
