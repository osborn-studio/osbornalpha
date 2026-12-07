// The outer and inner JSON contracts fail closed without echoing vendor text.
import {expect,it} from 'vitest';
import {decodeGildataBody} from './envelope';
import {checkedTables} from './markdown-table';
import {sha256Hex} from '../../facts/providers/shared';
const encode=(o:unknown)=>new TextEncoder().encode(JSON.stringify(o));
const rpc=(text:string)=>({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text}],isError:false}});
const inner=(results:unknown)=>rpc(JSON.stringify({code:0,results}));
it.each([
 ['not_json',new Uint8Array([0xff])],['not_json',new TextEncoder().encode('{')],
 ['rpc_error',encode({...rpc('{}'),error:null})],['rpc_error',encode({...rpc('{}'),jsonrpc:'1.0'})],
 ['tool_error',encode({jsonrpc:'2.0',result:{isError:true}})],
 ['unexpected_content',encode({jsonrpc:'2.0',result:{isError:false,content:[]}})],
 ['inner_not_json',encode(rpc('broken'))],['vendor_code_nonzero',encode(rpc('{"code":1}'))],
 ['unexpected_result_shape',encode(inner(null))],['unexpected_result_shape',encode(inner([{api_name:'a',table_markdown:'b',extra:true}]))],
] as const)('classifies %s',(reason,bytes)=>{
 expect(()=>decodeGildataBody(bytes)).toThrow(expect.objectContaining({reason,outcome:'parse_failed'}));
});
it('hashes sorted pairs while preserving wire order for locators',()=>{
 const blocks=['b','a','a'].map((api_name,i)=>({api_name,table_markdown:String(2-i)}));
 const decode=(rows:typeof blocks)=>decodeGildataBody(encode(inner(rows)));
 expect(decode(blocks).canonicalSha256).toBe(sha256Hex(JSON.stringify([['a','0'],['a','1'],['b','2']])));
 expect(decode([...blocks].reverse()).canonicalSha256).toBe(decode(blocks).canonicalSha256);
 expect(decode(blocks.slice(1)).canonicalSha256).not.toBe(decode(blocks).canonicalSha256);
 expect(decode(blocks).blocks[0]).toEqual({apiName:'b',tableMarkdown:'2',requested:null,returned:null});
});

const block={api_name:'a',table_markdown:'|column|\n|---|\n|row|'};
const metadata={requested:1,returned:1,description:'本次查询共找到 1 条数据，实际返回 1 条。'};
it('decodes counted blocks with the same canonical hash as archived blocks',()=>{
 const archived=decodeGildataBody(encode(inner([block])));
 const counted=decodeGildataBody(encode(inner([{...block,...metadata}])));
 expect(counted.blocks).toEqual([{apiName:'a',tableMarkdown:block.table_markdown,requested:1,returned:1}]);
 expect(counted.canonicalSha256).toBe(archived.canonicalSha256);
});
it.each([{requested:1},{requested:1,returned:1},{...metadata,extra:true},{...metadata,description:1},
 {...metadata,returned:1.5},{...metadata,requested:-1},{...metadata,returned:2**53},{...metadata,requested:'1'}])
 ('rejects malformed block metadata %o',extra=>{
  expect(()=>decodeGildataBody(encode(inner([{...block,...extra}]))))
   .toThrow(expect.objectContaining({outcome:'parse_failed',reason:'unexpected_result_shape'}));
 });
it.each([[2,2,'parse_failed','row_count_mismatch'],[2,1,'request_mismatch','truncated_response']] as const)
 ('checks per-block counts requested=%i returned=%i',(requested,returned,outcome,reason)=>{
  const bytes=encode(inner([block,{...block,...metadata,requested,returned}]));
  expect(()=>checkedTables(bytes,'a',['column'])).toThrow(expect.objectContaining({outcome,reason}));
 });
