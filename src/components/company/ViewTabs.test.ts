import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextIntlClientProvider} from 'next-intl';
import {expect,it} from 'vitest';
import {VIEW_IDS} from '@/lib/company/client';
import {ViewTabs} from './ViewTabs';
import en from '../../../messages/en/company.json';
import zh from '../../../messages/zh/company.json';
for(const locale of ['en','zh'] as const) for(const view of VIEW_IDS) it(`tabs ${locale} ${view}`,()=>{
 const messages=locale==='en'?en:zh;
 const html=renderToStaticMarkup(createElement(NextIntlClientProvider,{locale,messages:{company:messages},children:createElement(ViewTabs,{ticker:'TEST',view,asOf:'2025-01-01'})}));
 expect(html).not.toContain('company-more');
 expect(html.match(/<a\b/g)).toHaveLength(6);
 expect(html.match(/aria-current="page"/g)).toHaveLength(1);
 expect(html).toContain('asOf=2025-01-01');
});

const {parse}=createRequire(import.meta.url)('next/dist/compiled/node-html-parser');

it('puts trailing controls after a full-width mobile tab strip',()=>{
 const root=parse(renderToStaticMarkup(createElement(NextIntlClientProvider,{locale:'zh',messages:{company:zh},
  children:createElement(ViewTabs,{ticker:'TEST',view:'overview',asOf:null,right:createElement('button',null,'Replay')}),
 })));
 const strip=root.querySelector('nav[data-testid="company-tabs-strip"]');
 expect(strip,'company-tabs-strip nav').toBeTruthy();
 expect(strip.classList.value).toEqual(expect.arrayContaining(['basis-full','overflow-x-auto','lg:flex-1']));
 expect(strip.classList.value).not.toContain('flex-1');
 const trailing=root.querySelector('[data-testid="company-tabs-trailing"]');
 expect(trailing,'company-tabs-trailing wrapper').toBeTruthy();
 expect(strip.range[1]).toBeLessThanOrEqual(trailing.range[0]);
 expect(trailing.querySelector('button').text).toBe('Replay');
});
