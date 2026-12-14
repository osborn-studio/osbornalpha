import type {FreshRow,FreshStatus} from './freshness';
import {DAY,type RulerReading} from './rulers/types';

export interface DigestInput{
 today:Record<string,FreshStatus>;
 yesterday:Record<string,FreshStatus>|null;
 unresolvedSince:Record<string,string>;
 readings:RulerReading[];
 date:string;
 adminUrl:string;
 attempts?:Record<string,Pick<FreshRow,'lastOkAt'|'lastErrorNote'|'consecutiveErrors'>>;
 lastWeek?:(Pick<RulerReading,'ruler'|'status'|'value'|'numerator'|'denominator'>&Partial<Pick<RulerReading,'detail'>>)[];
}
export interface Digest{send:boolean;subject:string;body:string;worsened:string[];recovered:string[];reminders:string[]}

const labels:Record<FreshStatus,string>={fresh:'新鲜',stale:'过期',error:'失败',never_ok:'从未成功',review_due:'待复查',one_off:'一次性',disabled:'已停用',not_started:'未启动'};
export const unresolved=(s:FreshStatus)=>s!=='fresh'&&s!=='disabled'&&s!=='one_off'&&s!=='not_started';

const numbers=['①','②','③','④','⑤'];
function rulerValues(readings:NonNullable<DigestInput['lastWeek']>){
 const percent=(id:'gold'|'dual_source')=>{
  const r=readings.find(item=>item.ruler===id);
  if(r?.value==null||r.status==='unmeasured')return '未量';
  return Number((r.value*100).toFixed(2))+'% '+({pass:'通过',fail:'不通过',stale:'读数过旧'})[r.status];
 };
 const f=readings.find(r=>r.ruler==='freshness');
 const ratio=f?.numerator!=null&&f.denominator!=null?f.numerator+'/'+f.denominator:'未量';
 const count=f?.detail?.not_started;
 return [percent('gold'),percent('dual_source'),'未量','未量',typeof count==='number'?ratio+' · 另 '+count+' 个未启动':ratio];
}

export function buildDigest({today,yesterday,unresolvedSince,readings,date,adminUrl,attempts,lastWeek}:DigestInput):Digest{
 const names=Object.keys(today),first=yesterday===null,monday=new Date(date).getUTCDay()===1;
 const worsened=names.filter(k=>today[k]!=='not_started'&&(yesterday?.[k]===undefined?unresolved(today[k]):yesterday[k]==='fresh'&&today[k]!=='fresh'));
 const recovered=names.filter(k=>yesterday?.[k]!==undefined&&yesterday[k]!=='fresh'&&today[k]==='fresh');
 const open=names.filter(k=>unresolved(today[k]));
 const age=(k:string)=>(Date.parse(date)-Date.parse(unresolvedSince[k]?.slice(0,10)??date))/DAY;
 const reminders=open.filter(k=>age(k)>=3&&age(k)%3===0);
 const subject='OsbornAlpha 数据质量 · '+date+(first?' · 首次读数':'')+(monday?' · 周报':'');
 function line(k:string){
  const prev=yesterday?.[k],status=today[k],row=attempts?.[k];
  let text='· '+k+' '+(prev&&prev!==status?labels[prev]+' → ':'')+labels[status];
  if(row&&status==='error')text+=' ×'+row.consecutiveErrors+(row.lastErrorNote?'（'+row.lastErrorNote+'）':'');
  if(row&&status==='stale'){
   const notes=[row.lastOkAt&&'上次成功 '+row.lastOkAt.slice(0,10),row.lastErrorNote&&'上次失败：'+row.lastErrorNote].filter(Boolean);
   if(notes.length)text+='（'+notes.join('；')+'）';
  }
  return text;
 }
 const lines=[subject,'变差 '+worsened.length+' 项',...worsened.map(line),'恢复 '+recovered.length+' 项',...recovered.map(line),
  '仍未解决 '+open.length+' 项（最久 '+Math.max(0,...open.map(age))+' 天）',...reminders.map(line)];
 if(first){
  lines.push(...names.filter(k=>today[k]==='not_started').map(line));
  const inactive=names.filter(k=>today[k]==='disabled'||today[k]==='one_off');
  if(inactive.length)lines.push('已停用或一次性 '+inactive.length+' 项',...inactive.map(line));
 }
 const values=rulerValues(readings);
 lines.push('尺子：'+values.map((v,i)=>numbers[i]+' '+v).join(' · '));
 if(monday){
  const changes=rulerValues(lastWeek??[]).flatMap((v,i)=>v===values[i]?[]:[numbers[i]+' '+v+' → '+values[i]]);
  lines.push('与上周相比：'+(lastWeek?.length?changes.join(' · ')||'无变化':'暂无读数'));
 }
 lines.push(adminUrl);
 return {send:first||monday||worsened.length+recovered.length+reminders.length>0,subject,body:lines.join('\n'),worsened,recovered,reminders};
}
