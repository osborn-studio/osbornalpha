import {redactSecret} from '../vendor/gildata/redact';

/** Scrub before truncation so a credential crossing the boundary cannot leak a prefix. */
export function diagnosticMessage(e:unknown):string{
 let text=e instanceof Error?e.message:String(e);
 for(const secret of [process.env.TUSHARE_TOKEN,process.env.CRON_SECRET,process.env.SUPABASE_SERVICE_ROLE_KEY])
  if(secret)text=secret.length<4?text.replaceAll(secret,'***'):redactSecret(text,secret);
 return text.replace(/\bBearer\s+\S+/gi,'Bearer ***')
  .replace(/((?:token|api[_-]?key|password|secret)["']?\s*[:=]\s*["']?)[^\s"',;&]+/gi,'$1***')
  .replace(/\0/g,'').slice(0,300);
}
