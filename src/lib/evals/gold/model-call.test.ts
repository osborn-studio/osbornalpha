import {expect,it,vi} from 'vitest';
import {cliAnswer,paced,skipReading,withRetries} from './model-call';

const overload='{"error":{"code":1,"message":"API error: overloaded_error (529) (HTTP 529)"}}';
it('detects error keys regardless of exit code or stream',()=>{
 for(const status of [0,1]){
  expect(()=>cliAnswer(overload,'',status)).toThrow('HTTP 529');
  expect(()=>cliAnswer('',overload,status)).toThrow('HTTP 529');
 }
 expect(()=>cliAnswer('{"error":null}','',0)).toThrow();
 expect(()=>cliAnswer('{}','HTTP 503',1)).toThrow('503');
 expect(()=>cliAnswer('','',null,Object.assign(Error(),{code:'ETIMEDOUT'}))).toThrow('timeout');
 expect(cliAnswer('{"revenue":null}','',0)).toBe('{"revenue":null}');
});
it('stops at six attempts and preserves the last provider message',async()=>{
 const ask=vi.fn(async()=>overload),wait=vi.fn(async(ms:number)=>{void ms;});
 await expect(withRetries(ask,wait)('prompt')).rejects.toThrow('API error: overloaded_error (529) (HTTP 529)');
 expect(ask).toHaveBeenCalledTimes(6);
 expect(wait.mock.calls.flat()).toEqual([5000,10000,20000,40000,60000]);
});
it('recovers from rate limits, server errors, overloads, timeouts and empty output',async()=>{
 const ask=vi.fn().mockRejectedValueOnce(Error('HTTP 429')).mockRejectedValueOnce(Error('HTTP 503'))
  .mockResolvedValueOnce('{"error":"overloaded"}').mockRejectedValueOnce(Error('timed out'))
  .mockResolvedValueOnce('  ').mockResolvedValueOnce('answer');
 await expect(withRetries(ask,async()=>{})('prompt')).resolves.toBe('answer');
});
it('does not retry permanent failures or expose credentials',async()=>{
 const wait=vi.fn();
 const ask=async()=>JSON.stringify({error:{message:'HTTP 401 invalid API_KEY=private-value',token:'private-value'}});
 await expect(withRetries(ask,wait)('prompt')).rejects.toMatchObject({message:'HTTP 401 invalid'});
 expect(wait).not.toHaveBeenCalled();
});
it('paces consecutive calls even after a failed request',async()=>{
 let time=0;
 const ask=paced(async text=>{if(!text)throw Error('failed');return text;},async ms=>{time+=ms;},()=>time);
 await expect(ask('')).rejects.toThrow();
 time+=200;
 await ask('next');
 expect(time).toBe(1500);
 time+=2000;
 await ask('later');
 expect(time).toBe(3500);
});
it('resumes existing readings unless forced or generating prompts',()=>{
 expect(skipReading(true,false,false)).toBe(true);
 expect(skipReading(false,false,false)).toBe(false);
 expect(skipReading(true,true,false)).toBe(false);
 expect(skipReading(true,false,true)).toBe(false);
});
