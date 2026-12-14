import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {GOLD_DIR,loadRecorders,parseGoldBytes} from '../../src/lib/evals/gold/load';
import {merge,reviewMarkdown,spotSample} from '../../src/lib/evals/gold/two-readings';
import {cached,options,prefix} from './gold-us-read-a';

const {filings,out,force}=options();
const inputs=filings.map(f=>{
 const base=prefix(out,f),a=cached(base,f,'a'),b=cached(base,f,'b');
 if(!isDeepStrictEqual(a.source,b.source))throw Error('Readings refer to different documents');
 return {source:a.source,a:a.results,b:b.results,absentA:a.absent,absentB:b.absent,reasons:b.needs_human_reasons};
});
const report=merge(inputs,new Date().toISOString());
const {set,needsHuman}=report;
const dir='docs/audits/2026-12-13-evals-dq-loop',path=GOLD_DIR+'/facts/us-annual-v1.json';
if(!force&&existsSync(path))throw Error('Refusing to replace existing gold set without --force');
const bytes=Buffer.from(JSON.stringify(set,null,1)+'\n');
if(set.cases.length)parseGoldBytes(bytes,path,loadRecorders());
mkdirSync(dir,{recursive:true});
writeFileSync(dir+'/gold-us-needs-human.md',reviewMarkdown(report));
if(!set.cases.length)throw Error('No matching cases. Review gold-us-needs-human.md');
writeFileSync(path,bytes,{flag:force?'w':'wx'});
writeFileSync(dir+'/gold-us-spot-check.md',['# US annual spot checks','',
 ...spotSample(set.cases).map(c=>`- [ ] [${c.case_id}](${c.source.url}#${encodeURIComponent(c.source.locator.element)}) — ${c.printed.text} ${c.printed.unit_label}, table ${c.source.locator.table}, element ${c.source.locator.element}, B row ${c.readings.b.locator.row}`),''].join('\n'));
console.log(path,set.cases.length,'accepted,',needsHuman.length,'needs_human,',set.omitted.length,'not printed');
