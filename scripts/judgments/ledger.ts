import {resolveCodeVersion} from '../../src/lib/judgments/deps';
import {trackRecordEnabled} from '../../src/lib/judgments/track-record/flag';
import {ledgerDb} from '../../src/lib/judgments/track-record/ledger-db';
import {disabledReceipt,runLedger} from '../../src/lib/judgments/track-record/ledger-job';

async function main(){
 const args=process.argv.slice(2);
 if(args.length>1||args.some(x=>x!=='--preview')){
  console.error('用法 / Usage: ledger.ts [--preview]');process.exitCode=2;return;
 }
 const enabled=trackRecordEnabled(),preview=args.includes('--preview');
 if(!enabled){console.log(JSON.stringify(disabledReceipt()));return;}
 const version=resolveCodeVersion({allowGit:true})??(preview?'preview':null);
 if(!version){console.error('无法确定代码版本 / Code version unavailable');process.exitCode=2;return;}
 const receipt=await runLedger(ledgerDb(version),{enabled,preview});
 console.log(JSON.stringify(receipt,null,2));
 if(receipt.status==='error')process.exitCode=1;
}

main().catch(()=>{console.error('存证失败 / Ledger failed');process.exitCode=1;});
