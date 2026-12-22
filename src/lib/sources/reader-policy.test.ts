import {readdirSync,readFileSync} from 'node:fs';
import {expect,it} from 'vitest';

// A reader must declare its gate. Shared factories enforce the policy for their callers.
const policies:Record<string,string[]>={
 'listedDocs(':['documents/[ticker]','documents/doc/[id]','documents/doc/[id]/file','documents/doc/[id]/pages/[n]','citations/[id]'],
 'readPublicFactCitations(':['citations'],
 'resolveFilingDocument(':['documents/by-filing/[filingId]'],
 'viewerLevel(':['entities/[issuerId]/industries','evidence/resolve'],
 'publicDeps(':['topics','topics/[slug]','topics/[slug]/versions','topics/[slug]/versions/[n]','topics/[slug]/evidence/[ordinal]'],
 'serviceCompanyDb(':['tracking/inbox','tracking/watches'],
 'companyRoute(':['companies/[ticker]/events','companies/[ticker]/overview','companies/[ticker]/facts','companies/[ticker]/filings',
  'companies/[ticker]/metrics','companies/[ticker]/packet','companies/[ticker]/statements'],
};
const exceptions:Record<string,string>={
 'entities/resolve':'Issuer identity only',
 'companies':'Public coverage projection',
 'companies/freshness':'Dataset health projection',
 'companies/snapshot':'Independent snapshot signing policy',
};
it('declares audience handling for research readers',()=>{
 const base='src/app/api/';
 const declared=new Map(Object.entries(policies).flatMap(([gate,paths])=>paths.map(path=>[path,gate] as const)));
 for(const file of readdirSync(base,{recursive:true,encoding:'utf8'})){
  if(!file.endsWith('/route.ts'))continue;
  const code=readFileSync(base+file,'utf8');
  if(!/\bGET\b/.test(code))continue;
  if(!/^(documents|citations|companies|topics|tracking|entities|evidence)\//.test(file)
   &&!/(listedDocs|serviceCompanyDb|publicDeps|productionResolver|issuerIndustriesView|readPublicFactCitations|resolveFilingDocument)\(/.test(code))continue;
  const path=file.slice(0,-'/route.ts'.length);
  if(Object.hasOwn(exceptions,path))continue;
  const gate=declared.get(path);
  expect(gate,path).toBeDefined();
  expect(code,path).toContain(gate);
 }
});
