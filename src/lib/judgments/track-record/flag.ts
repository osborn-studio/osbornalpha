export function trackRecordEnabled(env:NodeJS.ProcessEnv=process.env):boolean{
 return env.TRACK_RECORD_ENABLED==='1';
}
