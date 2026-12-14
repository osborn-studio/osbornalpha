// Gold reads browser-visible HTML independently of the reconciliation XML parser.
import {parseDocument} from 'htmlparser2';
import {isTag,isText,type Element,type Node} from 'domhandler';
import {classifyDuration} from '../../facts/classify';

const clean=(s:string)=>s.replace(/\s+/g,' ').trim();
const namespaces:Record<string,RegExp>={
 ix:/^https?:\/\/www\.xbrl\.org\/(2008|2013)\/inlineXBRL$/i,
 xbrli:/^https?:\/\/www\.xbrl\.org\/2003\/instance$/,
 iso4217:/^https?:\/\/www\.xbrl\.org\/2003\/iso4217$/,
 'us-gaap':/^https?:\/\/(?:fasb\.org|xbrl\.us)\/us-gaap\//,
 ixt:/^https?:\/\/www\.xbrl\.org\/inlineXBRL\/transformation\//i,
};
// HTML lowercases attribute keys. Resolve QName values in their own element scope.
function qualified(el:Element,name:string,ns:string){
 const [prefix,local]=name.includes(':')?name.split(':'):['',name];
 const key=prefix?'xmlns:'+prefix.toLowerCase():'xmlns';
 for(let n:Node|null=el;n&&isTag(n);n=n.parent){
  if(Object.hasOwn(n.attribs,key))return namespaces[ns].test(n.attribs[key])?local:null;
 }
 return prefix.toLowerCase()===ns?local:null;
}
function* elements(nodes:Node[]):Generator<Element>{
 for(const n of nodes)if(isTag(n)){
  yield n;
  yield* elements(n.children);
 }
}
function hidden(e:Element){
 return ['script','style','head','template','noscript','ix:header','ix:hidden','ix:resources'].includes(e.name)||
  Object.hasOwn(e.attribs,'hidden')||/(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(e.attribs.style??'');
}
function content(e:Element,visible=false):string{
 return e.children.map(n=>{
  if(isText(n))return n.data;
  if(!isTag(n)||visible&&(hidden(n)||n.name==='ix:exclude'))return '';
  return n.name==='br'?' ':content(n,visible);
 }).join('');
}
type Period={start:string|null;duration:'12M'|'INSTANT'};
function period(e:Element,cik:string,end:string):Period|null{
 const fields=new Map<string,string>();
 for(const n of elements(e.children)){
  if(/^(segment|scenario|explicitmember|typedmember)$/.test(n.name.split(':').at(-1)!))return null;
  if(['identifier','startdate','enddate','instant'].includes(n.name)){
   if(fields.has(n.name))return null;
   fields.set(n.name,clean(content(n)));
  }
 }
 if(Number(fields.get('identifier'))!==Number(cik))return null;
 if(fields.has('instant'))return fields.get('instant')===end&&!fields.has('startdate')&&!fields.has('enddate')
  ?{start:null,duration:'INSTANT'}:null;
 const start=fields.get('startdate');
 return start&&fields.get('enddate')===end&&classifyDuration(start,end)==='12M'?{start,duration:'12M'}:null;
}

export type Table={index:number;heading:string;rows:string[];tags:Set<string>};
type Display={attrs:Record<string,string>;text:string|null;tag:string;format:string|null;offset:number;table:number;row:number};

export function filingHtml(html:string){
 const root=parseDocument(html,{recognizeSelfClosing:true,withStartIndices:true});
 const contexts=new Map<string,Element>(),usd=new Set<string>(),continuations=new Map<string,Element>();
 // Resource elements are needed even under display:none. Index before walking visible content.
 for(const e of elements(root.children)){
  if(e.name.includes(':')){
   const ix=qualified(e,e.name,'ix'),xbrli=qualified(e,e.name,'xbrli');
   if(ix)e.name='ix:'+ix;
   else if(xbrli)e.name=xbrli;
   else if(e.name.startsWith('ix:'))e.name='unknown:'+e.name;
  }
  const id=e.attribs.id;
  if(!id)continue;
  if(e.name==='context')contexts.set(id,e);
  if(e.name==='ix:continuation'){
   let visible=!hidden(e);
   for(let p=e.parent;p&&isTag(p);p=p.parent)if(hidden(p))visible=false;
   if(visible)continuations.set(id,e);
  }
  if(e.name==='unit'){
   const nodes=e.children.filter(isTag);
   if(nodes.length===1&&qualified(nodes[0],nodes[0].name,'xbrli')==='measure'&&
    qualified(nodes[0],clean(content(nodes[0])),'iso4217')==='USD')usd.add(id);
  }
 }
 function displayed(e:Element){
  const seen=new Set<string>();
  let text=content(e,true),next=e.attribs.continuedat;
  while(next){
   const part=continuations.get(next);
   if(!part||seen.has(next))return null;
   seen.add(next);
   text+=content(part,true);
   next=part.attribs.continuedat;
  }
  return clean(text);
 }
 const tables:Table[]=[],displays:Display[]=[];
 let heading='';
 function walk(nodes:Node[],table?:Table,row?:string[]){
  for(const n of nodes){
   if(isText(n)){
    if(row)row.push(n.data);
    else if(!table)heading=(heading+n.data).slice(-700);
    continue;
   }
   if(!isTag(n)||hidden(n))continue;
   const attrs=n.attribs;
   if(n.name==='table'){
    const child={index:tables.length+1,heading:clean(heading),rows:[],tags:new Set<string>()};
    tables.push(child);heading='';
    walk(n.children,child);
    continue;
   }
   if(n.name==='caption'&&table){
    table.heading=clean(table.heading+' '+content(n,true));
    continue;
   }
   if(n.name==='tr'&&table){
    const cells:string[]=[];
    walk(n.children,table,cells);
    const line=clean(cells.join('')).split('|').map(c=>c.trim()).filter(Boolean).join(' | ');
    if(line.replace(/[\s|]/g,''))table.rows.push(line);
    continue;
   }
   if(n.name==='ix:nonfraction'){
    const tag=qualified(n,attrs.name??'','us-gaap');
    if(tag){
     table?.tags.add(tag);
     displays.push({attrs,text:displayed(n),tag,format:attrs.format?qualified(n,attrs.format,'ixt'):'',
      offset:n.startIndex!,row:table?.rows.length??-1,table:table?.index??0});
    }
   }
   if(n.name==='td'||n.name==='th')row?.push(' | ');
   walk(n.children,table,row);
   if(/^(div|p|br|h[1-6])$/.test(n.name)){
    if(row)row.push(' ');
    else if(!table)heading+=' ';
   }
  }
 }
 walk(root.children);
 function current(cik:string,end:string){
  const periods=new Map<string,Period>();
  for(const [id,e] of contexts){
   const p=period(e,cik,end);
   if(p)periods.set(id,p);
  }
  return displays.flatMap(d=>{
   const p=periods.get(d.attrs.contextref);
   return p&&usd.has(d.attrs.unitref)?[{...d,...p}]:[];
  });
 }
 return {tables,current};
}
