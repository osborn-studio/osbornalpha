import {expect,it} from 'vitest';
import type {SourceDrawerPayload} from './drawer';
import {gradeOf} from './grade';

const complete:SourceDrawerPayload={
 kind:'macro_observation',identity:{id:'id',label:'Series'},
 source:{publisher:'Publisher',adapter:'api',url:'https://example.org',locator:'row 1',evidence_sha256:'hash'},
 times:{period:'2026',available_at:'2026-01-01',ingested_at:'2026-01-02'},
 transform:{code_version:null,mapping_version:'v1',method_version:null},
 licence:{status:'public',note_key:'note'},attribution_key:'attribution',links:{module_href:'/macro'},
};
it('grades all seven items as value',()=>expect(gradeOf(complete)).toBe('value'));
it.each([null,'','   '])('grades only a missing locator (%s) as file',locator=>{
 expect(gradeOf({...complete,source:{...complete.source,locator}})).toBe('file');
});
it.each(['publisher','url','evidence_sha256'])('requires source.%s',key=>{
 expect(gradeOf({...complete,source:{...complete.source,[key]:' '}})).toBe('incomplete');
});
it.each(['available_at','ingested_at'])('requires times.%s',key=>{
 expect(gradeOf({...complete,times:{...complete.times,[key]:''}})).toBe('incomplete');
});
it('requires at least one nonblank computation version',()=>{
 expect(gradeOf({...complete,transform:{code_version:'',mapping_version:' ',method_version:null}})).toBe('incomplete');
});
