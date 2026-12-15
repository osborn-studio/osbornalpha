import {expect,it} from 'vitest';
import {mfaError} from './mfa';

it('requires verified enrollment and a signed aal2 claim for this user',async()=>{
 const auth=(aal:string,sub='a')=>({getClaims:async()=>({data:{claims:{aal,sub}},error:null})});
 const user={id:'a',factors:[{status:'verified',factor_type:'totp'}]};
 expect(await mfaError(auth('aal2'),{id:'a'})).toBe('mfa_enrollment_required');
 expect(await mfaError(auth('aal1'),user)).toBe('mfa_verification_required');
 expect(await mfaError(auth('aal2','b'),user)).toBe('mfa_verification_required');
 expect(await mfaError(auth('aal2'),user)).toBeNull();
});
