import {expect,it} from 'vitest';
import {evalExpr} from './calc';
it.each([['F1+2*3',11],['-(F1-2)/2',-1.5],['(F1+1)*2',12]] as const)('evaluates %s',(expr,value)=>{
 expect(evalExpr(expr,()=>5)).toEqual({ok:true,value});
});
it.each([['F1/0','div_zero'],['F9','unknown_handle'],['sin(F1)','bad_expr'],['2 2','bad_expr'],['('.repeat(5000),'bad_expr']] as const)('rejects invalid expressions',(expr,reason)=>{
 expect(evalExpr(expr,h=>h==='F1'?1:undefined)).toEqual({ok:false,reason});
});
