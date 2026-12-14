import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {expect,it} from 'vitest';

const banned=/胜率|战绩|命中率|收益|回报|跑赢|推荐|买入|卖出|增持|减持|目标价|\b(win\s+rate|hit\s+rate|outperform|recommend|target\s+price)\b/i;

function leaves(value:unknown,path=''):Record<string,string>{
 if(typeof value==='string')return {[path]:value};
 return Object.assign({},...Object.entries(value as object).map(([k,v])=>leaves(v,path?path+'.'+k:k)));
}

it('keeps bilingual messages and placeholders aligned, including all four notices',()=>{
 const [zh,en]=['zh','en'].map(locale=>{
  const copy=leaves(JSON.parse(readFileSync(`messages/${locale}/trackRecord.json`,'utf8')));
  for(const value of Object.values(copy)){
   expect(value).not.toMatch(banned);
   expect(value).not.toMatch(/\b(returns?|buy|sell)\b|404|订阅|定价|\b(pricing|subscription)\b/i);
  }
  for(const key of ['scope','coverage','sample','advice'])expect(copy['disc.'+key]).toMatch(/\S/);
  return copy;
 });
 expect(zh['what.excluded']).toBe('<strong>不检验的是</strong>：未来会处于哪个象限；任何资产的表现。');
 expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
 for(const key of Object.keys(zh))expect(zh[key].match(/\{\w+\}/g)?.sort()).toEqual(en[key].match(/\{\w+\}/g)?.sort());
 expect(readFileSync('src/i18n/request.ts','utf8')).toContain("'trackRecord'");
});

it('keeps restricted language out of page and component source',()=>{
 for(const dir of ['src/components/track-record','src/app/track-record']){
  if(!existsSync(dir))continue;
  for(const file of readdirSync(dir,{recursive:true,encoding:'utf8'})){
   if(/\.(tsx?|jsx?|css)$/.test(file)&&!file.includes('.test.'))expect(readFileSync(dir+'/'+file,'utf8'),file).not.toMatch(banned);
  }
 }
});
