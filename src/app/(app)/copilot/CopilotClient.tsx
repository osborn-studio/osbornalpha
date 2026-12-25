'use client';

import { useAccountOwner } from '@/components/AccountScope';
import { accountKey, accountStorage } from '@/lib/account-storage';
import { useEffect, useRef, useState, useCallback, useMemo, useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { classifyMarket } from '@/lib/utils';
import { UsageToday } from '@/components/UsageToday';
import { QuotaNotice } from '@/components/QuotaNotice';
import type { QuotaNoticeProps } from '@/components/QuotaNotice';
import { AGENT_METHODS, COPILOT_QUESTION_METHOD_IDS, displayMethodReport, localizeMethod } from '@/lib/agent/methods/registry';
import { currentStepIndex } from '@/lib/agent/methods/step-tracker';
import { trackEvent } from '@/lib/analytics/client';
import { aiEventMetadata } from '@/lib/copilot/runs';
import { classifyAiStreamOutcome } from '@/lib/copilot/client-outcome';
import { RecentOutputs } from './RecentOutputs';
import {AnswerWithProvenance,copyAnnotated} from './AnswerWithProvenance';
import {ProvenanceSummary} from './ProvenanceSummary';
import {parseMarkers} from '@/lib/copilot/citation/markers';
import type {Answer,Provenance} from '@/lib/copilot/citation/events';
import { HIPHON_PM_DEEPDIVE } from '@/lib/agent/methods/hiphon-pm-deepdive';

const HISTORY_KEY = 'osbornalpha:copilot:history:v1';
const HISTORY_MAX = 20;

// Keep the compact launcher and legacy ticker links on the existing default.
const LEGACY_DEFAULT_METHOD_ID = 'john-cameron-5step';

interface ToolCall { id?:string; handles?:string[]; name: string; args: unknown; ok?: boolean; summary?: string; }
function handleRanges(handles:string[]){
  const sorted=Array.from(new Set(handles)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  const ranges:string[]=[];
  for(let i=0;i<sorted.length;i++){
    const first=sorted[i];
    while(sorted[i+1]===first[0]+(Number(sorted[i].slice(1))+1))i++;
    ranges.push(first===sorted[i]?first:first+'–'+sorted[i]);
  }
  return ranges.join(', ');
}

interface Verdict {
  ticker?: string; name?: string; rating?: string; thesis?: string;
  positionPct?: number; stop?: string; compliance?: string;
  confidence?: { score: number; n: number; note: string } | number;
  // Optional fields in older structured verdicts.
  entry_low?: number; entry_high?: number; stop_loss?: number; summary?: string;
  // company-diligence summary shape (no rating — a brief, not a recommendation):
  canonical_name?: string; one_line?: string; unverified?: string[];
}
interface HistoryEntry { ticker: string; rating: string; positionPct?: number; at: string; methodId?: string; }

// Loosely map a free-text/verdict rating into the decisions table's action enum.
function mapRatingToAction(rating: string | undefined): 'buy' | 'hold' | 'sell' {
  const r = (rating ?? '').toLowerCase();
  if (/买|buy|bull/.test(r)) return 'buy';
  if (/卖|sell|bear|reduce|trim/.test(r)) return 'sell';
  return 'hold';
}

interface CopilotClientProps {
  initialTicker?: string;
  initialQuestion?: string;
  autoStart?: boolean;
  methodId?: string;
  showRecentOutputs?: boolean;
  withCitations?: boolean;
}

const panelClass = 'rounded-md border border-border bg-bg-elevated p-4';
const fieldClass = 'w-full rounded-md border border-border bg-bg-card px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

export function CopilotClient({
  initialTicker = '', initialQuestion = '', autoStart = true, methodId, showRecentOutputs = false, withCitations = false,
}: CopilotClientProps) {
  const historyKey = accountKey(HISTORY_KEY, useAccountOwner());
  const t = useTranslations('market.copilot');
  const locale = useLocale();
  const formId = useId();
  const [ticker, setTicker] = useState(initialTicker);
  const [question, setQuestion] = useState(initialQuestion);
  const [chosenMethod, setChosenMethod] = useState(() =>
    methodId && Object.hasOwn(AGENT_METHODS, methodId) ? methodId : undefined,
  );
  const defaultMethod = !showRecentOutputs || initialTicker
    ? LEGACY_DEFAULT_METHOD_ID
    : COPILOT_QUESTION_METHOD_IDS[0];
  const selectedId = chosenMethod ?? (ticker.trim() && !question.trim() ? LEGACY_DEFAULT_METHOD_ID : defaultMethod);
  const [runMethodId, setRunMethodId] = useState(selectedId);
  const [outputRevision, setOutputRevision] = useState(0);
  const [running, setRunning] = useState(false);
  const [processText,setProcessText]=useState('');
  const [text, setText] = useState('');
  const [answer,setAnswer]=useState<Answer|null>(null);
  const [provenance,setProvenance]=useState<Provenance|null>(null);
  const [checkFailed,setCheckFailed]=useState(false);
  const [calls, setCalls] = useState<ToolCall[]>([]);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [quota, setQuota] = useState<QuotaNoticeProps | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [adopting, setAdopting] = useState(false);
  const [adopted, setAdopted] = useState<string>('');
  const [runId, setRunId] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const startedRef = useRef(false);

  const method = AGENT_METHODS[runMethodId];
  const questionMethods = COPILOT_QUESTION_METHOD_IDS.includes(selectedId)
    ? COPILOT_QUESTION_METHOD_IDS
    : [...COPILOT_QUESTION_METHOD_IDS, selectedId];
  const stepIdx = useMemo(
    () => (method ? currentStepIndex(method.steps, text) : 0),
    [method, text],
  );

  // Load persisted run-history on mount (SSR-safe).
  useEffect(() => {
    try {
      if (typeof window === 'undefined') return;
      const raw = accountStorage.getItem(historyKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setHistory(parsed.slice(0, HISTORY_MAX) as HistoryEntry[]);
      }
    } catch { /* ignore: malformed or unavailable storage */ }
  }, [historyKey]);

  const appendHistory = useCallback((v: Verdict, methodId: string) => {
    if (!v || !v.ticker || !v.rating) return;
    const entry: HistoryEntry = {
      ticker: v.ticker,
      rating: v.rating,
      positionPct: v.positionPct,
      methodId,
      at: new Date().toISOString(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, HISTORY_MAX);
      try {
        if (typeof window !== 'undefined') {
          accountStorage.setItem(historyKey, JSON.stringify(next));
        }
      } catch { /* ignore: storage quota or unavailable */ }
      return next;
    });
  }, [historyKey]);

  const run = useCallback(async (tk: string, q?: string) => {
    if ((!tk && !q) || running) return;
    const activeMethodId = chosenMethod ?? (tk && !q ? LEGACY_DEFAULT_METHOD_ID : defaultMethod);
    setRunMethodId(activeMethodId);
    setProcessText(''); setAnswer(null); setProvenance(null); setCheckFailed(false);
    setRunning(true); setText(''); setCalls([]); setVerdict(null); setErr(''); setNotice(''); setQuota(null); setAdopted(''); setAdopting(false); setRunId(null); setCopyState('idle');
    const startedAt = Date.now();
    let currentRunId: string | null = null;
    let failureMessage = '';
    let failureCode: string | null = null;
    let processPreview='';
    let streamStarted = false;
    let doneReceived = false;
    try {
      const resp = await fetch('/api/copilot', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ticker: tk || undefined, question: q, methodId: activeMethodId }),
      });
      if (!resp.ok) {
        failureMessage = t('requestFailed');
        failureCode = `http_${resp.status}`;
        setErr(failureMessage);
        return;
      }
      if (!resp.body) {
        failureMessage = t('noResponseStream');
        failureCode = 'stream_missing';
        setErr(failureMessage);
        return;
      }

      streamStarted = true;
      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n\n'); buf = parts.pop() ?? '';
        for (const p of parts) {
          const line = p.replace(/^data: /, '').trim();
          if (!line) continue;
          let e: any; try { e = JSON.parse(line); } catch { continue; }
          if (e.type === 'run') {
            currentRunId = e.run_id;
            setRunId(e.run_id);
            trackEvent('ai_analysis_started', aiEventMetadata({
              runId: e.run_id,
              ticker: tk || null,
              methodId: activeMethodId,
            }));
          }
          else if (e.type === 'answer') setAnswer(e);
          else if (e.type === 'provenance') setProvenance(e);
          else if (e.type === 'notice' && e.code==='provenance_unavailable') setCheckFailed(true);
          else if (e.type === 'notice') setNotice(e.message || '');
          else if (e.type === 'token') {
            if(e.final) {
              setProcessText(processPreview);
              setText(e.text);
            } else {
              processPreview+=e.text+'\n';
              setText(s=>s+e.text);
            }
          }
          else if (e.type === 'tool_call') setCalls((c) => [...c, { id:e.id, name: e.name, args: e.args }]);
          else if (e.type === 'tool_result') setCalls((c) => {
            const u = [...c];
            for (let i = u.length - 1; i >= 0; i--) {
              if ((!e.id || u[i].id===e.id) && u[i].name === e.name && u[i].ok === undefined) { u[i] = { ...u[i], ok: e.ok, summary: e.summary, handles:e.handles }; break; }
            }
            return u;
          });
          else if (e.type === 'verdict' && activeMethodId !== HIPHON_PM_DEEPDIVE.id) {
            setVerdict(e.data); appendHistory(e.data, activeMethodId);
          }
          else if (e.type === 'error') {
            failureMessage = e.message || t('requestFailed');
            failureCode = e.code || 'provider_error';
            setErr(failureMessage);
            if (e.quota) setQuota(e.quota);
          }
          else if (e.type === 'done') doneReceived = true;
        }
      }
    } catch {
      failureMessage = t('requestFailed');
      failureCode = 'network_error';
      setErr(failureMessage);
    } finally {
      const outcome = classifyAiStreamOutcome({
        streamStarted,
        doneReceived,
        errorCode: failureCode,
      });
      if (outcome.status === 'failed' && !failureMessage) {
        failureMessage = t('requestFailed');
        setErr(failureMessage);
      }
      const metadata = aiEventMetadata({
        runId: currentRunId,
        ticker: tk || null,
        methodId: activeMethodId,
        durationMs: Date.now() - startedAt,
        errorCode: outcome.errorCode,
      });
      if (outcome.status === 'failed') trackEvent('ai_analysis_failed', metadata);
      else if (outcome.status === 'completed') {
        trackEvent('ai_analysis_completed', metadata);
        if (showRecentOutputs) setOutputRevision((revision) => revision + 1);
      }
      setRunning(false);
    }
  }, [running, appendHistory, t, chosenMethod, defaultMethod, showRecentOutputs]);

  useEffect(() => {
    // A wizard hand-off (?q=…, optionally with ?method=) should fire immediately,
    // same as the existing ?ticker= autoStart — the whole point of landing here
    // from /intel is to run right away.
    if (autoStart && (initialTicker || initialQuestion) && !startedRef.current) {
      startedRef.current = true;
      run(initialTicker, initialQuestion || undefined);
    }
  }, [autoStart, initialTicker, initialQuestion, run]);

  const disclaimer = useTranslations('common.rights')('assistant');
  const annotated = answer && provenance ? {answer,provenance} : null;
  const preview = parseMarkers(text).clean;
  const report = annotated ? copyAnnotated(annotated.answer,key=>t(`citation.${key}`)) : displayMethodReport(runMethodId, preview);
  const failedTools=calls.filter(c=>c.ok===false||c.handles?.length===0).map(c=>c.name);

  const copyAnalysis = useCallback(async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report + '\n\n' + disclaimer);
      setCopyState('copied');
      trackEvent('ai_analysis_copied', aiEventMetadata({
        runId,
        ticker: ticker || null,
        methodId: runMethodId,
      }));
    } catch {
      setCopyState('failed');
    }
  }, [disclaimer, report, runId, ticker, runMethodId]);

  const adoptVerdict = useCallback(async () => {
    if (!verdict || adopting) return;
    setAdopting(true); setAdopted('');
    const t = verdict.ticker || ticker;
    try {
      const resp = await fetch('/api/decisions', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ticker: t,
          market: classifyMarket(t),
          action: mapRatingToAction(verdict.rating),
          thesis: (verdict.summary ?? verdict.thesis ?? '').slice(0, 200),
          confidence: typeof verdict.confidence === 'number' ? verdict.confidence : verdict.confidence?.score,
          target_price: verdict.entry_high,
          stop_loss: typeof verdict.stop_loss === 'number' ? verdict.stop_loss : undefined,
          entry_low: verdict.entry_low,
          entry_high: verdict.entry_high,
          source_type: 'copilot',
          source_ref: { method: runMethodId, run_at: new Date().toISOString() },
        }),
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        setAdopted(`error:${body.error ?? resp.statusText}`);
      } else {
        setAdopted('ok');
      }
    } catch (e) {
      setAdopted(`error:${String(e)}`);
    } finally {
      setAdopting(false);
    }
  }, [verdict, ticker, runMethodId, adopting]);

  const verdictCard=verdict && (
        <div className={`${panelClass} border-accent-dim`}>
          <span className="mb-2 inline-block rounded border border-accent-dim px-2 py-0.5 text-xs text-accent">{t('citation.judgment')}</span>
          <div className="mb-1 text-sm font-semibold">{t('verdictHeading', { name: verdict.name ?? verdict.ticker ?? '' })}</div>
          <div className="text-lg font-bold text-accent">{verdict.rating}</div>
          {verdict.thesis && <div className="mt-2 whitespace-pre-wrap text-sm">{verdict.thesis}</div>}
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
            {verdict.positionPct != null && <div>{t('position')}<b>{verdict.positionPct}%</b></div>}
            {verdict.stop && <div>{t('stopLoss')}{verdict.stop}</div>}
          </div>
          {verdict.confidence != null && (
            <div className="mt-1 text-xs text-text-dim">
              {typeof verdict.confidence === 'number'
                ? t('confidence', { score: verdict.confidence })
                : t('confidenceWithNote', { score: verdict.confidence.score, n: verdict.confidence.n, note: verdict.confidence.note })}
            </div>
          )}
          {verdict.compliance && <div className="mt-2 text-[11px] text-text-muted">{verdict.compliance}</div>}

          {/* Adopt-as-decision only makes sense for a rated verdict. Wizard runs
              (bottleneck/industry-chain) carry no single ticker, and the
              company-diligence brief is deliberately rating-less (a brief, not a
              recommendation) — both hide the CTA instead of a dead-end adopt. */}
          {verdict.rating && (verdict.ticker || ticker) ? (
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={adoptVerdict}
                disabled={adopting || adopted === 'ok'}
                className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                {adopting ? t('adopting') : t('adopt')}
              </button>
              {adopted === 'ok' && <span className="text-xs text-up">{t('adopted')}</span>}
              {adopted.startsWith('error:') && <span className="text-xs text-down">{adopted.slice(6)}</span>}
            </div>
          ) : null}
        </div>
      );

  const analysis = (
    <div className="min-w-0 space-y-3">
      {history.length > 0 && (
        <div className={panelClass}>
          <div className="mb-2 text-xs font-semibold text-text-dim">{t('recentRuns')}</div>
          <div className="flex flex-wrap gap-1">
            {history.map((h, i) => (
              <button
                key={`${h.ticker}-${h.at}-${i}`}
                type="button"
                onClick={() => run(h.ticker)}
                disabled={running}
                className="rounded bg-bg-card px-2 py-1 text-xs disabled:opacity-50"
              >
                {h.ticker}{h.methodId && h.methodId !== HIPHON_PM_DEEPDIVE.id ? ` · ${h.rating}` : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {showRecentOutputs ? (
        <form className={`${panelClass} space-y-3`} onSubmit={(event) => {
          event.preventDefault();
          void run(ticker.trim(), question.trim() || undefined);
        }}>
          <h2 className="text-lg font-semibold">{t('askHeading')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={`${formId}-method`} className="text-xs font-semibold text-text-dim">{t('methodLabel')}</label>
              <select id={`${formId}-method`} value={selectedId} onChange={(event) => setChosenMethod(event.target.value)}
                disabled={running} className={fieldClass}>
                {questionMethods.map((id) => (
                  <option key={id} value={id}>{localizeMethod(AGENT_METHODS[id], locale).name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor={`${formId}-ticker`} className="text-xs font-semibold text-text-dim">{t('tickerLabel')}</label>
              <input id={`${formId}-ticker`} value={ticker} onChange={(event) => setTicker(event.target.value)}
                disabled={running} placeholder={t('tickerPlaceholder')} className={fieldClass} />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${formId}-question`} className="text-xs font-semibold text-text-dim">{t('questionLabel')}</label>
            <textarea id={`${formId}-question`} rows={4} value={question} onChange={(event) => setQuestion(event.target.value)}
              disabled={running} placeholder={t('questionPlaceholder')} className={fieldClass} />
          </div>
          <button type="submit" disabled={running || (!ticker.trim() && !question.trim())}
            className="min-h-9 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-bg disabled:opacity-50">
            {running ? t('running') : t('sendQuestion')}
          </button>
        </form>
      ) : (
        <div className={`${panelClass} flex gap-2`}>
          <input value={ticker} onChange={(e) => setTicker(e.target.value)}
            aria-label={t('tickerPlaceholder')} placeholder={t('tickerPlaceholder')}
            className="min-w-0 flex-1 rounded-md bg-bg-card px-3 py-2 text-sm" />
          <button type="button" onClick={() => run(ticker.trim())} disabled={running || !ticker.trim()}
            className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-bg disabled:opacity-50">
            {running ? t('running') : t('runCta')}
          </button>
        </div>
      )}

      {/* Active-method header + step tracker — makes the running method (five-step
          vs deep-dive vs a wizard) legible. Shown once a run is active. */}
      {method && (running || text || verdict) && (
        <div className={panelClass}>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{localizeMethod(method, locale).name}</span>
            <span className="text-[11px] text-text-dim">{t('methodLabel')}</span>
          </div>
          {method.steps.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {method.steps.map((s, i) => {
                const done = verdict ? true : i + 1 < stepIdx;
                const active = !verdict && i + 1 === stepIdx;
                return (
                  <span
                    key={s.id}
                    className={
                      'rounded px-1.5 py-0.5 text-[11px] ' +
                      (done
                        ? 'bg-[var(--accent-wash)] text-accent'
                        : active
                          ? 'bg-accent text-bg'
                          : 'bg-bg-card text-text-dim')
                    }
                  >
                    {done ? '✓ ' : ''}{locale === 'en' ? s.titleEn ?? s.title : s.title}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {err && (quota ? <QuotaNotice {...quota} /> : <div className={`${panelClass} text-sm text-down`}>⚠️ {err}</div>)}
      {notice && <div className={`${panelClass} border-warn/40 text-sm text-warn`}>{notice}</div>}

      {(text || annotated || calls.length > 0) && (
        <div className={panelClass}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-sm font-semibold text-text-dim">{t(annotated?'citation.answer':'reasoning')}</div>
            {text && (
              <button
                type="button"
                onClick={copyAnalysis}
                className="shrink-0 rounded px-2 py-1 text-xs text-text-dim hover:bg-bg-card hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                title={t(annotated?'citation.copy':'copyAnalysis')}
              >
                ⧉ {copyState === 'copied' ? t('copied') : t(annotated?'citation.copy':'copyAnalysis')}
              </button>
            )}
          </div>
          {copyState === 'failed' && <div className="mb-2 text-xs text-down">{t('copyFailed')}</div>}
          {annotated ? <AnswerWithProvenance {...annotated} failedTools={failedTools}>{verdictCard}</AnswerWithProvenance> : <>
            {(withCitations||checkFailed)&&<ProvenanceSummary failed={checkFailed||!running}/>}
            <div className="whitespace-pre-wrap text-sm leading-relaxed">{report}</div>
          </>}
          {(calls.length>0||processText)&&<details className="mt-4 rounded border border-border px-3 text-xs text-text-dim">
            <summary className="cursor-pointer py-3">{t('citation.process',{count:calls.length})}</summary>
            {processText&&<p className="whitespace-pre-wrap break-words">{parseMarkers(processText).clean}</p>}
            {calls.map((c,i)=><div key={i} className="flex flex-wrap justify-between gap-2 border-t border-border py-2">
              <b>{c.name}</b><span className="font-mono">{c.handles?.length?handleRanges(c.handles):c.summary}</span>
            </div>)}
          </details>}
        </div>
      )}

      {!annotated && verdictCard}
      {(report || verdict) && <p className="border-t border-border pt-2 text-xs text-text-dim">{disclaimer}</p>}
    </div>
  );

  return showRecentOutputs ? (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t('pageTitle')}</h1>
        <div className="min-w-0 space-y-1 sm:min-w-60">
          <h2 className="text-sm font-semibold text-text-dim">{t('usageHeading')}</h2>
          <UsageToday revision={outputRevision} />
        </div>
      </header>
      <p role="note" className="text-sm text-text-dim">{t(withCitations?'citation.guide':'citation.disabled')}</p>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">{analysis}</div>
        <div className="min-w-0 lg:col-span-4"><RecentOutputs revision={outputRevision} withCitations={withCitations} /></div>
      </div>
    </div>
  ) : analysis;
}
