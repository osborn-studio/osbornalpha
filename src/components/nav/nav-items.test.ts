import {expect,it} from 'vitest';
import {activeNavId,isMoreActive,PHONE_TAB_IDS,MORE_IDS,NAV_ITEMS} from './nav-items';
export const cases = [
 ['/macro','research'],['/macro/history','research'],['/intel','research'],['/intel/industries/sic/3674','research'],['/intel/companies/x','research'],['/intel/methods/a','research'],['/stock/AAPL','research'],['/watchlist/tracking','watchlist'],['/portfolio/review','portfolio'],['/analyst/x','portfolio'],['/tools/dcf',null],['/copilot','assistant'],['/settings','settings'],['/intelx',null],['/',null],
] as const;
it.each(cases)('%s selects %s',(path,id)=>{expect(activeNavId(path)).toBe(id);expect(isMoreActive(path)).toBe(id === 'settings');});
it('defines ordered desktop and phone navigation',()=>{
 expect(NAV_ITEMS).toEqual([
  {id:'research',navKey:'research',href:'/macro',match:['/macro','/intel','/stock']},
  {id:'assistant',navKey:'assistant',href:'/copilot',match:['/copilot']},
  {id:'watchlist',navKey:'watchlist',href:'/watchlist',match:['/watchlist']},
  {id:'portfolio',navKey:'portfolio',href:'/portfolio',match:['/portfolio','/analyst']},
  {id:'settings',navKey:'settings',href:'/settings',match:['/settings']},
 ]);
 expect(PHONE_TAB_IDS).toEqual(['research','assistant','watchlist','portfolio']);
 expect(MORE_IDS).toEqual(['settings']);
});
