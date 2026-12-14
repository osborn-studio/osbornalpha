import {existsSync,readFileSync} from 'node:fs';
import {expect,it} from 'vitest';

it.each(['zh','en'])('keeps figures and record message references out of %s marketing copy',locale=>{
 for(const name of ['landing','pricing','about']){
  const path=`messages/${locale}/${name}.json`;
  if(name!=='landing'&&!existsSync(path))continue;
  const source=readFileSync(path,'utf8');
  expect(source).not.toContain('trackRecord');
  JSON.parse(source,(_,value)=>{
   if(typeof value==='string')expect(value).not.toMatch(/成立比例|held\s+share|(?:判断记录|judgment\s+record)[^。.!?\n]*\d/i);
   return value;
  });
 }
});
