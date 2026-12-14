import {unzipSync} from 'fflate';
import {canonical} from '../decimal';
import {isIsoDate,monthEnd} from '../periods';
import {htmlTables} from './html-table';
import type {AnySeriesDef} from '../display-catalog';
import type {Locator,ParsedPoint} from '../types';

const day=(date:string,n:number)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const pointer=(pointer:string):Locator=>({kind:'json_pointer',pointer});
const cell=(table:number,row:number,cell:number):Locator=>({kind:'html_cell',table,row,cell});
const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function dateOf(year:number,month:string,date:string){
 const iso=[year,String(months.indexOf(month.slice(0,3).toLowerCase())+1).padStart(2,'0'),date.padStart(2,'0')].join('-');
 if(!isIsoDate(iso))throw Error('invalid_date');
 return iso;
}
type Emit=(date:string,value:string,locator:Locator)=>void;
function bls(text:string,key:string,emit:Emit){
 const response=JSON.parse(text);
 if(response.status!=='REQUEST_SUCCEEDED')throw Error('bls_failed');
 const grouped=Array.isArray(response.Results);
 const series=grouped?response.Results[0].series:response.Results.series;
 const i=series.findIndex((s:{seriesID:string})=>s.seriesID===key);
 if(i<0)throw Error('bls_missing');
 for(const [j,r] of series[i].data.entries()){
  if(r.period==='M13'||r.value==='-'||r.value==='–')continue;
  if(!/^M(0[1-9]|1[0-2])$/.test(r.period)||!/^\d{4}$/.test(r.year))throw Error('bls_period');
  emit(monthEnd(+r.year,+r.period.slice(1)),r.value,pointer(`/Results/${grouped?'0/':''}series/${i}/data/${j}/value`));
 }
}
function reverseRepo(text:string,emit:Emit){
 // Parse dollar amounts from their decimal tokens before JSON can round large integers.
 const rows=JSON.parse(text.replace(/("amtAccepted"\s*:\s*)(\d+(?:\.0+)?)(?=\s*[,}])/g,'$1"$2"')).repo.operations;
 const totals=new Map<string,{amount:bigint,path:string}>();
 for(const [i,r] of rows.entries()){
  if(!/^reverse repo$/i.test(r.operationType)||!/^overnight$/i.test(r.term))continue;
  const details=r.details??[r];
  for(const [j,item] of details.entries()){
   if(!/^treasury$/i.test(item.securityType))continue;
   if(!/^\d+(?:\.0+)?$/.test(item.amtAccepted))throw Error('rrp_amount');
   const path='/repo/operations/'+i+(r.details?'/details/'+j:'')+'/amtAccepted';
   totals.set(r.operationDate,{amount:(totals.get(r.operationDate)?.amount??0n)+BigInt(String(item.amtAccepted).split('.')[0]),path});
  }
 }
 for(const [date,{amount,path}] of totals){
  const s=String(amount).padStart(10,'0');
  emit(date,s.slice(0,-9)+'.'+s.slice(-9),pointer(path));
 }
}
function oil(text:string,emit:Emit){
 for(const t of htmlTables(text))for(const [i,row] of t.rows.entries()){
  const m=/^(\d{4})\s+([a-z]+)\s*-\s*(\d{1,2})\s+to\s+/i.exec(row[0]);
  if(!m)continue;
  const monday=dateOf(+m[1],m[2],m[3]);
  for(let c=1;c<=5;c++)if(row[c]&&/^-?\d+(\.\d+)?$/.test(row[c]))emit(day(monday,c-1),row[c],cell(t.index,i,c));
 }
}
function decisions(html:string,key:string,to:string,emit:Emit){
 const changes=new Map<string,{value:string,locator:Locator}>();
 const target=key==='FOMC/target';
 // The Board groups effective dates under year headings, newest first.
 let year=0,table=0;
 for(const token of html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>|<table\b[^>]*>[\s\S]*?<\/table>/gi)){
  if(token[1]!==undefined){year=Number(token[1].match(/\b(?:19|20)\d\d\b/)?.[0]);continue;}
  const rows=htmlTables(token[0])[0].rows;
  const y=Number(token[0].match(/<caption[^>]*>[^]*?\b((?:19|20)\d\d)\b[^]*?<\/caption>/i)?.[1])||year;
  for(const [i,row] of rows.entries()){
   const m=/^([A-Za-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/.exec(row[0]);
   if(!m||row.length<4||!(m[3]||y))continue;
   if(!months.includes(m[1].slice(0,3).toLowerCase()))continue;
   const date=dateOf(Number(m[3]||y),m[1],m[2]);
   if((date<'2008-12-16')!==target)continue;
   const v=row[3].replace(/&(?:ndash|mdash);|[–—]/g,'-').replace(/%/g,'').trim().split(/\s*(?:-|to)\s*/);
   if(v.length!==(target?1:2)||!v.every(n=>/^\d+(?:\.\d+)?$/.test(n)))continue;
   changes.set(date,{value:v[key==='FOMC/upper'?1:0],locator:cell(table,i,3)});
  }
  table++;
 }
 const dates=[...changes.keys()].sort();
 for(const [i,start] of dates.entries()){
  const {value,locator}=changes.get(start)!;
  for(let d=start;d<=to&&(!target||d<'2008-12-16')&&(!dates[i+1]||d<dates[i+1]);d=day(d,1))emit(d,value,locator);
 }
}
function board(bytes:Uint8Array,key:string,emit:Emit){
 const files=unzipSync(bytes,{filter:f=>/data.*\.xml$/i.test(f.name)&&f.originalSize<250_000_000});
 const code=key.split('/')[1];
 let found=0;
 for(const file of Object.values(files)){
  const xml=new TextDecoder().decode(file);
  // XML locators address the normalized Series/Obs arrays, preserving archive order.
  let index=-1;
  for(const s of xml.matchAll(/<(?:\w+:)?Series\s+([^>]+)>([\s\S]*?)<\/(?:\w+:)?Series>/gi)){
   index++;
   const name=/SERIES_NAME="([^"]+)"/i.exec(s[1])?.[1]??'';
   if(name.split('/').pop()!==code)continue;
   if(++found>1)throw Error('ambiguous_board_series');
   let row=-1;
   for(const o of s[2].matchAll(/<(?:\w+:)?Obs\s+([^>]+)>/gi)){
    row++;
    const date=/TIME_PERIOD="([^"]+)"/.exec(o[1])?.[1],v=/OBS_VALUE="([^"]+)"/.exec(o[1])?.[1];
    if(date&&v&&v!=='ND'&&v!=='.')emit(date,v,pointer('/Series/'+index+'/Obs/'+row+'/OBS_VALUE'));
   }
  }
 }
}
export function parseOfficial(def:AnySeriesDef,bytes:Uint8Array,from:string,to:string):ParsedPoint[]{
 const {adapter,seriesKey:key}=def.source!;
 const out:ParsedPoint[]=[];
 const emit:Emit=(date,value,locator)=>{
  if(!isIsoDate(date))throw Error('invalid_date');
  if(date>=from&&date<=to)out.push({seriesId:def.id,periodEnd:date,valueText:canonical(value),locator});
 };
 const text=()=>new TextDecoder().decode(bytes);
 switch(adapter){
  case 'bls':bls(text(),key,emit);break;
  case 'nyfed':reverseRepo(text(),emit);break;
  case 'eia':oil(text(),emit);break;
  case 'treasury':{
   let i=-1;
   for(const e of text().matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)){
    i++;
    const date=/<d:NEW_DATE>([^T<]+)/.exec(e[1])?.[1],value=/<d:BC_10YEAR>([^<]+)/.exec(e[1])?.[1];
    if(date&&value)emit(date,value,pointer('/entry/'+i+'/BC_10YEAR'));
   }
   break;
  }
  case 'federalreserve':if(key.startsWith('FOMC/'))decisions(text(),key,to,emit);else board(bytes,key,emit);break;
 }
 if(!out.length)throw Error('no_observations');
 return out.sort((a,b)=>a.periodEnd.localeCompare(b.periodEnd));
}
