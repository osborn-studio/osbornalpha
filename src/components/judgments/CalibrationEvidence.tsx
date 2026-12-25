'use client';

import {useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import type {CalibrationRow,ReliabilityBin} from '@/lib/judgments/types';
import type {EvaluatedEntry} from '@/lib/judgments/calibration';
import {EvidenceNumber,Calculation} from '../research-ui/provenance/ResearchNumber';
import {Num} from '../research-ui/provenance/Num';
import {SourceDrawerShell} from '../research-ui/source-drawer/SourceDrawer';
import {ProvScope} from '../research-ui/provenance/ProvScope';

export function cohortRows(rows:EvaluatedEntry[],bin?:ReliabilityBin){
  return rows.filter(row=>{
    if(!row.selected_for_independent)return false;
    if(!bin)return true;
    const f=row.forecast;
    return f.kind==='probability'&&f.p>=bin.bin_low&&(f.p<bin.bin_high||bin.bin_high===1&&f.p===1);
  });
}

export function CalibrationEvidence({cal,bin}:{cal:CalibrationRow;bin?:ReliabilityBin}){
  const t=useTranslations('market.copilot.citation');
  const [rows,setRows]=useState<EvaluatedEntry[]|null>();
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const url='/api/methodologies/'+encodeURIComponent(cal.methodology_id)+'/'+encodeURIComponent(cal.methodology_version)+'/calibration?scope_type=all&sample=1';
      const r=await fetch(url,{signal:controller.signal,cache:'no-store'});
      if(!r.ok)throw Error('unavailable');
      const body=await r.json();
      // The endpoint returns the latest report. Never mix a newer cohort into a frozen count.
      if(body.sample_status!=='ok'||body.calibration?.cohort_sha256!==cal.cohort_sha256||!Array.isArray(body.sample))throw Error('unavailable');
      const selected=cohortRows(body.sample,bin);
      setRows(selected.length===(bin?.n??cal.n_independent)?selected:null);
    }
    load().catch(()=>{if(!controller.signal.aborted)setRows(null);});
    return ()=>controller.abort();
  },[cal,bin]);
  return <div className="space-y-2 break-all p-3 text-xs">
    <div>{cal.methodology_id}@{cal.methodology_version} · {cal.algorithm_version}</div>
    <div>{cal.window_from} → {cal.window_to}</div>
    <div>{cal.cohort_path}</div>
    <div>SHA-256 · {cal.cohort_sha256}</div>
    <div>{cal.computed_at}</div>
    {rows?rows.map(row=><div key={row.judgment_id} className="flex flex-wrap justify-between gap-1">
      <span>{row.subject_key} · {row.as_of}</span>
      <EvidenceNumber input={{handle:row.judgment_id,label:row.subject_key,valueText:String(row.y??'—'),unit:'',
        ref:{v:1,kind:'judgment',id:row.judgment_id,as_of:cal.computed_at}}}>
        {row.forecast.kind==='probability'?row.forecast.p:row.forecast.kind==='categorical'?row.forecast.selected:row.judgment_id} → {row.y??'—'}
      </EvidenceNumber>
    </div>):<p role="status">{t(rows===null?'unavailable':'loading')}</p>}
  </div>;
}

export function CalibrationSummary({cal,valid}:{cal:CalibrationRow;valid:boolean}){
  const t=useTranslations('market.pageEvidence');
  const [show,setShow]=useState(false);
  const rate=cal.kind==='categorical'?cal.metrics.accuracy:(cal.metrics.hit_rate as {rate?:number}|null)?.rate;
  const n=cal.n_independent;
  const eligible=valid&&cal.state!=='insufficient'&&n>=cal.threshold_n&&n>0&&typeof rate==='number'&&Number.isFinite(rate);
  const hits=eligible?Math.round(rate*n):null;
  const count=(v:number)=><Num prov={{kind:'value',record:{kind:'calibration',id:cal.calibration_id}}} onOpen={()=>setShow(true)}>{v}</Num>;
  return <div className="flex flex-wrap gap-4 text-sm">
    <span>{t('sample')} {count(n)}</span>
    <ProvScope scope="ui">{t('threshold')} {cal.threshold_n}</ProvScope>
    {hits!==null&&<><span>{t('hits')} {count(hits)}</span>
      <span>{t('rate')} <Calculation judgment expr={t('hits')+' / n'} inputs={[
        {handle:'k',label:t('hits'),valueText:String(hits),unit:''},{handle:'n',label:t('sample'),valueText:String(n),unit:''},
      ]} details={<CalibrationEvidence cal={cal}/>}>{(hits/n*100).toFixed(1)}%</Calculation></span></>}
    {show&&<SourceDrawerShell title={t('sample')} mark="judgment" onClose={()=>setShow(false)}><CalibrationEvidence cal={cal}/></SourceDrawerShell>}
  </div>;
}
