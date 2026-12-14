export function trackRecordEnabled(env:NodeJS.ProcessEnv=process.env):boolean{
 return env.TRACK_RECORD_ENABLED==='1';
}

export function ledgerEnabled(env:NodeJS.ProcessEnv=process.env):boolean{
 return env.TRACK_RECORD_LEDGER_ENABLED==='1'||trackRecordEnabled(env);
}
