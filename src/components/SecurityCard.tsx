'use client';

import {useEffect, useRef, useState} from 'react';
import {useLocale} from 'next-intl';
import {getBrowserSupabase, isSupabaseConfigured} from '@/lib/supabase/client';
import {loginReturnDestination} from '@/lib/auth/return-destination';

type Device = {id:string; friendly_name?:string};
type Action = 'verify' | 'remove' | 'enroll';
const button = 'rounded-lg bg-accent px-4 py-2 text-white disabled:opacity-50';
const input = 'w-full rounded-lg border border-border bg-bg p-2';

export function SecurityCard() {
  const en = useLocale() === 'en';
  const t = (zh:string, english:string) => en ? english : zh;
  const [account, setAccount] = useState<{admin:boolean; devices:Device[]; next:string; verified:boolean}>();
  const [challenge,setChallenge] = useState<{device:Device; action:Action; qr?:string; secret?:string}>();
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [seconds,setSeconds] = useState(0);
  const code = useRef<HTMLInputElement>(null);
  const unavailable = t('暂时无法验证，请稍后重试。','Verification unavailable. Please try again later.');

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const sb = getBrowserSupabase();
    async function load() {
      const {data:{user},error} = await sb.auth.getUser();
      if (error || !user) throw error;
      const profile = await sb.from('profiles').select('role').eq('id',user.id).single<{role:string}>();
      if (profile.error) throw profile.error;
      const devices = user.factors?.filter(f => f.status === 'verified' && f.factor_type === 'totp') ?? [];
      const query = new URLSearchParams(location.search).get('next');
      const next = query ? loginReturnDestination(query) : '';
      const verified = (await sb.auth.getClaims()).data?.claims.aal === 'aal2';
      if (!active) return;
      setAccount({admin:profile.data.role === 'admin',devices,next,verified});
      if (next && devices.length) setChallenge({device:devices[0],action:'verify'});
    }
    load().catch(() => { if (active) setMessage(unavailable); });
    return () => {active = false;};
  },[unavailable]);

  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds-1),1000);
    return () => clearTimeout(timer);
  },[seconds]);

  async function run(work:()=>Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await work(); }
    catch (error) {
      if (error instanceof Error && 'status' in error && error.status === 429) {
        setSeconds(60);
        setMessage(t('尝试次数过多，请稍后再试。','Too many attempts. Please wait.'));
      } else if (error instanceof Error && 'code' in error && error.code === 'mfa_verification_failed') {
        setMessage(t('验证码不正确，请看应用里最新的 6 位数字。','Check the latest six digits in your app.'));
      } else setMessage(unavailable);
      if (code.current) { code.current.value = ''; code.current.focus(); }
    } finally { setBusy(false); }
  }

  if (!isSupabaseConfigured()) return null;
  const mfa = getBrowserSupabase().auth.mfa;
  const verify = async () => {
    if (!challenge || !code.current) return;
    const factorId = challenge.device.id;
    const result = await mfa.challengeAndVerify({factorId,code:code.current.value});
    if (result.error) throw result.error;
    if (challenge.action === 'remove') {
      const removed = await mfa.unenroll({factorId});
      if (removed.error) throw removed.error;
      await getBrowserSupabase().auth.refreshSession();
      location.assign('/settings#security');
    } else location.assign(account?.next || '/settings#security');
  };

  return <section id="security" className="scroll-mt-24 space-y-3 rounded-xl border border-border bg-bg-card p-4 text-sm">
    <h2 className="text-base font-semibold">{t('安全 · 两步验证','Security · Two-step verification')}</h2>
    {account && <>
      <p>{account.admin ? t('管理员必须开启两步验证。','Required for administrators.') : t('可选，使用验证器应用保护账户。','Optional protection with an authenticator app.')}</p>
      <p>{t('不设恢复码。管理员丢失设备后，请另一位管理员核实身份并移除验证器，再重新登记。','No recovery codes. If you lose your device as an administrator, ask another administrator to verify your identity and reset your authenticator.')}</p>
      {account.devices.map(device => <div key={device.id} className="flex flex-wrap items-center gap-3">
        <strong>{device.friendly_name || t('验证器已开启','Authenticator enabled')}</strong>
        {(['verify','remove'] as const).map(action => <button key={action} className="text-accent" disabled={busy}
          onClick={() => setChallenge({device,action})}>{action === 'verify' ? t('验证','Verify') : t('移除','Remove')}</button>)}
      </div>)}
      {!challenge && !account.devices.length && <form className="space-y-2" onSubmit={event => {
        event.preventDefault();
        const friendlyName = new FormData(event.currentTarget).get('device') as string;
        void run(async () => {
          const {data,error} = await mfa.enroll({factorType:'totp',friendlyName,issuer:'Osborn Alpha'});
          if (error) throw error;
          setChallenge({device:data,action:'enroll',qr:data.totp.qr_code,secret:data.totp.secret});
        });
      }}>
        {account.next && <strong>{t('管理员需要先开启两步验证','Set up verification before continuing')}</strong>}
        <input name="device" required maxLength={48} className={input} placeholder={t('设备名称','Device name')}/>
        <button disabled={busy} className={button}>{t('登记验证器','Set up authenticator')}</button>
      </form>}
      {challenge && <form className="max-w-sm space-y-3" onSubmit={event => {event.preventDefault(); void run(verify);}}>
        {challenge.qr && <>
          <p>{t('用验证器应用扫码，或输入下方密钥。','Scan with your authenticator or enter the key below.')}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- private data URI must stay in the browser */}
          <img width="192" height="192" alt="TOTP QR" src={challenge.qr}/>
          <code className="break-all">{challenge.secret}</code>
        </>}
        {challenge.action === 'remove' && <p>{t('先验证再移除。移除最后一个验证器会立即失去管理权限。','Verify to remove. Removing the last authenticator immediately blocks admin access.')}</p>}
        <label className="block">{t('请输入验证器里的 6 位数字','Enter six digits from your app')}
          <input ref={code} className={input+' text-lg tracking-widest'} autoComplete="one-time-code" required pattern="[0-9]{6}" inputMode="numeric" maxLength={6}/></label>
        <button className={button} disabled={busy || seconds>0}>{challenge.action === 'remove' ? t('验证并移除','Verify and remove') : t('验证并继续','Verify and continue')}</button>
        <button type="button" className="ml-4" disabled={busy} onClick={() => void run(async () => {
          if (challenge.action === 'enroll') {
            const {error} = await mfa.unenroll({factorId:challenge.device.id});
            if (error) throw error;
          }
          setChallenge(undefined);
        })}>{t('取消','Cancel')}</button>
      </form>}
      {account.admin && account.verified && account.devices.length>0 && <details>
        <summary className="cursor-pointer">{t('协助另一位管理员恢复访问','Help another administrator recover access')}</summary>
        <form className="mt-2 space-y-2" onSubmit={event => {
          event.preventDefault();
          const userId = new FormData(event.currentTarget).get('userId');
          if (!confirm(t('已独立核实对方身份，确认移除其全部验证器？','Identity verified independently? Remove all their authenticators?'))) return;
          void run(async () => {
            const response = await fetch('/api/admin/mfa',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId})});
            if (!response.ok) throw new Error();
            setMessage(t('已移除，请对方重新登记。','Removed. Ask them to enroll again.'));
          });
        }}>
          <input className={input} required name="userId" placeholder={t('对方的用户 ID','Other administrator’s user ID')}/>
          <button disabled={busy} className={button}>{t('移除对方验证器','Reset authenticators')}</button>
        </form>
      </details>}
    </>}
    <p role="status">{message} {seconds>0 && seconds+'s'}</p>
  </section>;
}
