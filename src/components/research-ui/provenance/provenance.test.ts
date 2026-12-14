import {act,createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {create} from 'react-test-renderer';
import {NextIntlClientProvider} from 'next-intl';
import {expect,it,vi} from 'vitest';
import zh from '../../../../messages/zh/research.json';
import en from '../../../../messages/en/research.json';
import {Num,ProvScope,type Prov} from '../index';
import {numModel} from './Num';

const ref={v:1,kind:'macro_observation',id:'id',as_of:'2026-01-01T00:00:00Z'} as const;
const cases:Prov[]=[{kind:'value',ref},{kind:'file',ref},{kind:'derived',expr:'x',inputs:[]},
 {kind:'live',source:'feed',fetchedAt:ref.as_of},{kind:'none'}];
const number=(prov:Prov,locale:'zh'|'en',onOpen?:(prov:Prov)=>void)=>h(NextIntlClientProvider,{
 locale,messages:{research:locale==='en'?en:zh},children:h(Num,{prov,onOpen,children:[4,h('span',{key:'unit'},'%')]})
});

it.each(cases)('models and renders $kind',prov=>{
 const interactive=['value','file','derived'].includes(prov.kind);
 expect(numModel(prov)).toMatchObject({dataProv:prov.kind,interactive});
 for(const locale of ['zh','en'] as const){
  const html=renderToStaticMarkup(number(prov,locale));
  const labels=(locale==='en'?en:zh).provenance;
  expect(html).toContain('data-prov="'+prov.kind+'"');
  expect(html).toContain('font-mono tabular-nums');
  if(prov.kind==='live'||prov.kind==='none'){
   expect(html).toMatch(/^<span /);
   expect(html).not.toContain('role=');
   expect(html).toContain(prov.kind==='live'?'border-dotted':'border-dashed');
  }else{
   expect(html).toContain('<button type="button"');
   expect(html).toContain('aria-label="'+labels.open[prov.kind].replace('{text}','4%')+'"');
   expect(html).toContain(prov.kind==='file'?'border-solid':'border-dotted border-accent');
  }
  if(prov.kind==='derived')expect(html).toContain('>=</span>');
  if(prov.kind!=='value'&&prov.kind!=='derived')expect(html).toContain(labels.tag[prov.kind]);
 }
});
it('passes each openable provenance object through unchanged',async()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
 try{
  for(const prov of cases.slice(0,3)){
   const onOpen=vi.fn();
   let root:ReturnType<typeof create>;
   await act(async()=>{root=create(number(prov,'en',onOpen));});
   try{
    root!.root.findByType('button').props.onClick();
    expect(onOpen.mock.calls[0][0]).toBe(prov);
   }finally{await act(async()=>root!.unmount());}
  }
 }finally{vi.unstubAllGlobals();}
});
it.each(['ui','user','live'] as const)('marks %s scope without adding text',scope=>{
 const html=renderToStaticMarkup(h(ProvScope,{scope,source:'feed',fetchedAt:ref.as_of,children:'42'}));
 expect(html).toContain('data-prov-scope="'+scope+'"');
 expect(html.includes('data-prov-source="feed"')).toBe(scope==='live');
 expect(html.includes('data-prov-fetched-at="'+ref.as_of+'"')).toBe(scope==='live');
 expect(html.replace(/<[^>]*>/g,'')).toBe('42');
});
