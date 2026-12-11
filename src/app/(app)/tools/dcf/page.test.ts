import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
import DcfWorkbenchPage from './page';

vi.mock('next/navigation',()=>({useSearchParams:()=>new URLSearchParams('ticker=600519.SH')}));
vi.mock('next-intl',()=>({useTranslations:()=>(key:string)=>key}));
vi.mock('@/components/DcfStudio',()=>({DcfStudio:({ticker}:{ticker:string})=>ticker}));
vi.mock('@/components/Disclaimer',()=>({Disclaimer:()=>null}));

it('opens the valuation studio for the ticker in the URL',async()=>{
 const html = renderToStaticMarkup(createElement(DcfWorkbenchPage));
 expect(html).toContain('>600519.SH');
 expect(html).toContain('value="600519.SH"');
 expect(html).not.toContain('noMatch');
});
