import {join} from 'node:path';
import {fixtureGildataSource,loadFixtureBody} from '../../vendor/gildata/fixture-source';
import {swUniverse,type SwLevel} from './sw2021-tree';
export function fixtureDirSource(dir:string){
 return fixtureGildataSource({resolve(request){
  const match=/^sw_l([123])_(members|financials)$/.exec(request.templateId);
  if(!match)return;
  const entry=swUniverse(Number(match[1]) as SwLevel).find(r=>r.nameZh===request.args.industry);
  const prefix=match[2];
  if(!entry)return;
  try{return loadFixtureBody(join(dir,prefix+'-'+entry.gildataCode+'.json'));}
  catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 }});
}
