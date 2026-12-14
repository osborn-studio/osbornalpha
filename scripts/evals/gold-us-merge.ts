import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {GOLD_DIR,loadRecorders,parseGoldBytes} from '../../src/lib/evals/gold/load';
import {merge,spotSample} from '../../src/lib/evals/gold/two-readings';
import {cached,options,prefix} from './gold-us-read-a';

const {filings,cache}=options();
const inputs=filings.map(f=>{
 const base=prefix(cache,f),a=cached(base,f,'a'),b=cached(base,f,'b');
 if(!isDeepStrictEqual(a.source,b.source))throw Error('Readings refer to different documents');
 return {source:a.source,a:a.results,b:b.results};
});
const {set,needsHuman}=merge(inputs,new Date().toISOString());
const dir='docs/audits/2026-12-13-evals-dq-loop',path=GOLD_DIR+'/facts/us-annual-v1.json';
if(existsSync(path))throw Error('Refusing to replace existing gold set');
const bytes=Buffer.from(JSON.stringify(set,null,1)+'\n');
if(set.cases.length)parseGoldBytes(bytes,path,loadRecorders());
mkdirSync(dir,{recursive:true});
writeFileSync(dir+'/gold-us-needs-human.md',['# US annual filings requiring review','',
 ...needsHuman.map(r=>`- [${r.case_id}](${r.url}) — ${r.reason}. A ${JSON.stringify(r.a)} B ${JSON.stringify(r.b)}`),''].join('\n'));
if(!set.cases.length)throw Error('No matching cases. Review gold-us-needs-human.md');
writeFileSync(path,bytes,{flag:'wx'});
writeFileSync(dir+'/gold-us-spot-check.md',['# US annual spot checks','',
 ...spotSample(set.cases).map(c=>`- [ ] [${c.case_id}](${c.source.url}#${encodeURIComponent(c.source.locator.element)}) — ${c.printed.text} ${c.printed.unit_label}, table ${c.source.locator.table}, element ${c.source.locator.element}, B row ${c.readings.b.locator.row}`),''].join('\n'));
console.log(path,set.cases.length,'accepted,',needsHuman.length,'needs_human');
