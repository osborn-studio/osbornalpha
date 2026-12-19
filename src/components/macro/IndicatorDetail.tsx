'use client';
// IndicatorDetail — 指标详情 (spec §3.3): current value → typed change → period → availability + basis → chart with
// cycle bands and event markers (with a table view) → cycles and events → asset moves per cycle (up/down colours for
// assets only) → method → source, evidence and revisions (drawer). `compact` (overview preview) keeps the facts and
// the chart/table only.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { MacroStateLabel, MacroStateValue } from './MacroState';
import { MacroResearchFooter } from './MacroResearchFooter';
import { MacroTabs } from './MacroTabs';
import { PageHeader } from '@/components/research-ui/PageHeader';
import { seriesById } from '@/lib/macro/series-registry';
import { AssetBars } from './charts/AssetBars';
import { ChartTableSwitch } from '@/components/research-ui/ChartTableSwitch';
import {Calculation} from '../research-ui/provenance/ResearchNumber';
import {Num} from '../research-ui/provenance/Num';
import { ChartReading, MacroLineChart } from './charts/MacroLineChart';
import { assetChangeView, bandsOf, chartPoints, cycleKey, defaultWindow, diffByPeriod, fetchSeriesWindow, markersOf, recentEvents, sourceJsonOf, transformLabel, windowFrom, windowsFor, yoyOf, type DetailWindow, type Transform } from './detail-model';
import { MISSING, formatInstant, formatPeriod, formatValueText, typedChange, unitSuffix } from './macro-format';
import { SourceDrawer, type DrawerTarget } from './SourceDrawer';
import { useMacroT } from './use-macro-t';
import { pick, type SeriesJson } from './view-model';

type Mode = 'level' | 'diff' | 'yoy';
type Load = { data: SeriesJson | null; error: string | null };
const cell = 'py-1 pr-3';

function Fact({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wider text-text-dim">{label}</dt>
      <dd className="font-mono text-base tabular-nums"><MacroStateValue value={value}/></dd>
      {note && <dd className="text-[11px] text-text-dim">{note}</dd>}
    </div>
  );
}
function Section({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`card-base space-y-2 ${className}`}><h3 className="text-sm font-semibold">{title}</h3>{children}</section>;
}

export function IndicatorDetail({ seriesId, compact = false, asOf, snapshotObservationId }: { seriesId: string; compact?: boolean; asOf?: string; snapshotObservationId?: string | null }) {
  const { t, locale } = useMacroT();
  const def0 = seriesById(seriesId);
  const windows = windowsFor(def0?.period ?? 'month');
  const [win, setWin] = useState<DetailWindow>(defaultWindow(def0?.period ?? 'month'));
  const [layers, setLayers] = useState({ derived: true, calendar: false });
  const [mode, setMode] = useState<Mode>('level');
  const [base, setBase] = useState<Load>({ data: null, error: null });
  const [diffLoad, setDiffLoad] = useState<Load>({ data: null, error: null });
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const today = useMemo(() => asOf?.slice(0, 10) ?? new Date().toISOString().slice(0, 10), [asOf]);
  const from = useMemo(() => windowFrom(win, today), [win, today]);
  const yoy = def0 ? yoyOf(def0) : null;
  const baseTransform: Transform = mode === 'yoy' ? 'yoy' : 'raw';
  const period = def0?.period ?? 'month';
  // Bounded date chunks (≤ 600 points each, merged): the 5Y daily default and the long monthly "All" never hit the API limit.
  useEffect(() => {
    let cancelled = false;
    setBase({ data: null, error: null });
    fetchSeriesWindow(seriesId, from, today, period, baseTransform, fetch, asOf)
      .then((data) => { if (!cancelled) setBase({ data, error: null }); })
      .catch((e: Error) => { if (!cancelled) setBase({ data: null, error: e.message }); });
    return () => { cancelled = true; };
  }, [seriesId, from, today, period, baseTransform, asOf]);
  const wantDiff = mode === 'diff';
  useEffect(() => {
    if (!wantDiff) return;
    let cancelled = false;
    setDiffLoad({ data: null, error: null });
    fetchSeriesWindow(seriesId, from, today, period, 'diff', fetch, asOf)
      .then((data) => { if (!cancelled) setDiffLoad({ data, error: null }); })
      .catch((e: Error) => { if (!cancelled) setDiffLoad({ data: null, error: e.message }); });
    return () => { cancelled = true; };
  }, [wantDiff, seriesId, from, today, period, asOf]);
  const d = base.data;
  const diffRowsJson = wantDiff ? diffLoad.data?.observations ?? null : null;
  const diffMap = useMemo(() => (diffRowsJson ? diffByPeriod(diffRowsJson) : new Map<string, string>()), [diffRowsJson]);
  const points = useMemo(() => (d ? chartPoints(wantDiff ? diffRowsJson ?? [] : d.observations, period) : []), [d, wantDiff, diffRowsJson, period]);
  const bands = useMemo(() => (d ? bandsOf(d.cycles) : []), [d]);
  const markers = useMemo(() => (d && d.observations.length > 0 ? markersOf(d.events, d.calendar, d.observations[0].period_end, layers) : []), [d, layers]);
  const events = useMemo(() => (d ? recentEvents(d.events, d.calendar, layers) : []), [d, layers]);
  if (!def0) return <div className="card-base text-xs text-text-dim">{t('detail.notFound')}</div>;

  const def = d?.def ?? def0;
  const readDef = (d && seriesById(d.seriesRead)) || def;
  const name = pick(def.name, locale);
  const unit = unitSuffix(readDef.unit, t);
  const diffUnit = readDef.unit === 'pct' ? ' pp' : unit;
  const obs = d?.observations ?? [];
  const cur = obs.at(-1) ?? null;
  const prev = obs.at(-2) ?? null;
  const change = cur && prev ? typedChange(cur.value_text, prev.value_text, readDef.changeKind, t) : null;
  const source = sourceJsonOf(readDef);
  const open = (observationId: string | null, periodEnd: string, valueText: string) => setDrawer({ seriesId: readDef.id, observationId, name, periodEnd, display: `${formatValueText(valueText)}${unit}`, unit: readDef.unit, source });
  const operands=[cur,prev].flatMap(o=>o?[{
    handle:o.period_end,label:o.period_end,valueText:o.value_text,unit,
    ref:o.observation_id?{v:1 as const,kind:'macro_observation' as const,id:o.observation_id,as_of:o.available_at}:undefined,
  }]:[]);
  const method = def.derive ? t(`detail.derive.${def.derive.kind}`, { from: def.derive.from }) : def.aliasOf ? t('detail.alias', { from: def.aliasOf }) : t('detail.native');
  const btn = (active: boolean) => `rounded border border-border px-2 py-0.5 text-[11px] ${active ? 'bg-[var(--accent-wash)] text-accent' : 'text-text-dim'}`;
  const modes: Mode[] = yoy && !yoy.self ? ['level', 'diff', 'yoy'] : ['level', 'diff'];
  const tLabel = d ? transformLabel(wantDiff ? diffLoad.data?.observations ?? [] : obs, wantDiff) : null;
  const error = base.error ?? (wantDiff ? diffLoad.error : null);
  const loading = !error && (!d || (wantDiff && !diffLoad.data));

  function reading(time:string) {
    const row=(wantDiff?diffRowsJson:obs)?.find(o=>o.period_end===time);
    if(!row)return null;
    if(!row.computed)return <ChartReading time={time} value={formatValueText(row.value_text)+unit} onOpen={()=>open(row.observation_id,time,row.value_text)}/>;
    const inputs=row.computed.inputs.map(id=>{
      const o=obs.find(input=>input.observation_id===id);
      return {handle:id,label:o?.period_end??id,valueText:o?.value_text??'—',unit,
        ref:{v:1 as const,kind:'macro_observation' as const,id,as_of:row.available_at}};
    });
    return <Calculation expr={name+' · Δ · '+time} inputs={inputs}>{formatValueText(row.value_text)}{diffUnit}</Calculation>;
  }

  const obsTable = (
    <div className="max-h-80 overflow-y-auto">
      {tLabel && <div className="mb-1 text-[11px] text-text-dim">{t('detail.transformId', { id: tLabel })}</div>}
      <table className="w-full text-xs">
        <thead><tr className="text-left text-[10px] text-text-dim">
          <th className={cell}>{t('detail.columns.period')}</th><th className={`${cell} text-right`}>{t('detail.columns.value')}</th>
          {wantDiff && <th className={`${cell} text-right`}>{t('detail.columns.diff')}{tLabel ? ` · ${tLabel}` : ''}</th>}
          <th className={cell}>{t('detail.columns.available')}</th><th className={cell}>{t('detail.columns.version')}</th>
        </tr></thead>
        <tbody>
          {[...obs].reverse().map((o) => (
            <tr key={`${o.period_end}-${o.observation_id}`} className="border-t border-border">
              <td className={`${cell} font-mono`}>{formatPeriod(o.period_end, def.period)}</td>
              <td className={`${cell} text-right`}><button type="button" data-prov="value" onClick={() => open(o.observation_id, o.period_end, o.value_text)} className="border-b border-dotted border-accent font-mono tabular-nums">{formatValueText(o.value_text)}{unit}</button></td>
              {wantDiff && <td className={`${cell} text-right font-mono tabular-nums`}>{diffMap.has(o.period_end) ? reading(o.period_end) : MISSING}</td>}
              <td className={`${cell} font-mono tabular-nums`}>{formatInstant(o.available_at)}</td>
              <td className={`${cell} font-mono`}>{o.version === null ? MISSING : `v${o.version}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className={compact ? 'space-y-3 [&_.card-base]:!rounded-md' : 'space-y-3'}>
      {!compact && <><PageHeader title={name} scope={t('page.subtitle')} legend={false} /><MacroTabs active="indicators" region={def.region} /></>}
      <div className="card-base space-y-3">
        <div className="flex flex-wrap items-baseline gap-2">
          {compact && <h2 className="text-lg font-semibold">{name}</h2>}
          <span className="font-mono text-[11px] text-text-dim">{def.id}</span>
          {def.status !== 'active' && <span className="rounded border border-border px-1.5 text-[11px] text-text-dim"><MacroStateLabel status={def.status}>{t(`status.${def.status}`)}</MacroStateLabel>{def.reason ? `：${pick(def.reason, locale)}` : ''}</span>}
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-density="data">
          <Fact label={t('detail.current')} value={def.status === 'active' && cur && operands[0]?.ref ? <Num prov={{kind:'value',ref:operands[0].ref}} onOpen={()=>open(cur.observation_id,cur.period_end,cur.value_text)}>{formatValueText(cur.value_text)}{unit}</Num> : MISSING} />
          <Fact label={t('detail.change')} value={change ? <Calculation expr={name+' · Δ · '+change.kind} inputs={operands}>{change.arrow} {change.text}</Calculation> : MISSING} />
          <Fact label={t('detail.period')} value={cur ? formatPeriod(cur.period_end, def.period) : MISSING} />
          <Fact label={t('detail.available')} value={cur ? formatInstant(cur.available_at) : MISSING} note={t('detail.basis')} />
        </dl>
      </div>

      <section className="card-base space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">{t('detail.chart')}</h3>
          <div role="group" aria-label={t('detail.windowLabel')} className="ml-auto flex gap-1">{windows.map((w) => <button key={w} type="button" aria-pressed={win === w} onClick={() => setWin(w)} className={btn(win === w)}>{t(`detail.windows.${w}`)}</button>)}</div>
          <div role="group" aria-label={t('detail.transformLabel')} className="flex gap-1">{modes.map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={btn(mode === m)}>{t(`detail.transforms.${m}`)}</button>)}{yoy?.self && <span className={btn(true)}>{t('detail.transforms.yoy')}</span>}</div>
        </div>
        {asOf && <p className="text-[11px] text-text-dim">{t('keyCards.history', { date: formatInstant(asOf) })}</p>}
        {asOf && snapshotObservationId !== undefined && cur && cur.observation_id !== snapshotObservationId && <p className="text-[11px] text-text-dim">{t('keyCards.mismatch', { value: `${formatValueText(cur.value_text)}${unit}`, period: formatPeriod(cur.period_end, def.period) })}</p>}
        <div role="group" aria-label={t('markers.layers')} className="flex gap-1">
          {(['derived', 'calendar'] as const).map(layer => <button key={layer} type="button" aria-pressed={layers[layer]} onClick={() => setLayers(previous => ({ ...previous, [layer]: !previous[layer] }))} className={btn(layers[layer])}>{t(`markers.${layer}`)}</button>)}
        </div>
        {error && <div role="alert" className="text-xs text-text-dim">{t('states.loadFailed', { code: error })}</div>}
        {loading && <div className="text-xs text-text-dim">{t('states.loading')}</div>}
        {!error && !loading && (points.length === 0
          ? <MacroStateLabel status={def.status === 'restricted' ? 'restricted' : 'missing'} detail={t('detail.empty')} />
          : <ChartTableSwitch chart={<MacroLineChart reading={reading} points={points} bands={bands} markers={markers} layers={layers} ariaLabel={t('detail.chartLabel', { name })} />} table={obsTable} />)}
        {d && d.cycles.length > 0 && <div className="text-[11px] text-text-dim">{t('detail.confirmNote')}</div>}
      </section>

      {d && <Section title={t('markers.recent')} className="!rounded-md">
        {events.length === 0 ? <p className="text-xs text-text-dim">{t('detail.noEvents')}</p> :
          <ul className="space-y-1 text-xs">{events.map(r => <li key={`${r.kind}|${r.key}`}>
            <span className="font-mono">{r.date}</span> · {t(`markers.${r.kind}`)} · {r.kind === 'derived'
              ? <span className="font-mono">{r.event.upper_from}→{r.event.upper_to} / {r.event.lower_from}→{r.event.lower_to} · {t('detail.eventChange', { change: r.event.change_bp })}</span>
              : <span className="font-mono">{r.event.start} – {r.event.end}</span>}
          </li>)}</ul>}
      </Section>}

      {!compact && d && (
        <>
          <Section title={t('detail.cycles')}>
            {d.cycles.length === 0 ? <div className="text-xs text-text-dim">{t('states.empty')}</div> : (
              <table className="w-full text-xs">
                <thead><tr className="text-left text-[10px] text-text-dim"><th className={cell}>{t('detail.cycleColumns.direction')}</th><th className={cell}>{t('detail.cycleColumns.start')}</th><th className={cell}>{t('detail.cycleColumns.end')}</th><th className={cell}>{t('detail.cycleColumns.confirmed')}</th></tr></thead>
                <tbody>{d.cycles.map((c) => (
                  <tr key={`${c.start}-${c.direction}`} className="border-t border-border">
                    <td className={cell}>{t(cycleKey(c))}</td><td className={`${cell} font-mono`}>{c.start}</td>
                    <td className={`${cell} font-mono`}>{c.ongoing ? t('detail.ongoing') : c.end}</td>
                    <td className={`${cell} font-mono`}>{t('detail.confirmed', { date: c.confirmed_at })}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
            {d.insufficient.length > 0 && <div className="text-[11px] text-text-dim">{t('detail.insufficient', { count: d.insufficient.length })}</div>}
          </Section>

          <Section title={t('detail.assets')}>
            {d.assetsByCycle.length === 0 ? <div className="text-xs text-text-dim">{t('detail.noAssets')}</div> : (
              <>
                <AssetBars assets={d.assetsByCycle} cycles={d.cycles} locale={locale} t={t} table={
                  <table className="w-full text-xs">
                  <thead><tr className="text-left text-[10px] text-text-dim"><th className={cell}>{t('detail.assetColumns.cycle')}</th><th className={cell}>{t('detail.assetColumns.asset')}</th><th className={cell}>{t('detail.assetColumns.from')}</th><th className={cell}>{t('detail.assetColumns.to')}</th><th className={`${cell} text-right`}>{t('detail.assetColumns.change')}</th></tr></thead>
                  <tbody>{d.assetsByCycle.map((a) => {
                    const c = d.cycles[a.cycle_index]; const v = assetChangeView(a);
                    return (
                      <tr key={`${a.cycle_index}-${a.asset_id}`} className="border-t border-border">
                        <td className={cell}>{c ? `${t(cycleKey(c))} ${c.start}` : a.cycle_index}</td>
                        <td className={cell}>{pick(a.asset_name, locale)}</td>
                        <td className={`${cell} font-mono`}>{a.start_period}</td>
                        <td className={`${cell} font-mono`}>{a.end_period}</td>
                        <td className={`${cell} text-right font-mono tabular-nums ${v.tone === 'up' ? 'text-up' : v.tone === 'down' ? 'text-down' : 'text-text-dim'}`}>{v.text}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
                } />
                <div className="text-[11px] text-text-dim">{t('detail.assetsNote')}</div>
              </>
            )}
          </Section>

          <Section title={t('detail.method')}>
            <p className="text-xs">{method}</p>
            <p className="text-xs text-text-dim">{t('detail.changeKind', { kind: t(`changeKindNames.${def.changeKind}`) })} · {d.eventsVersion} · {d.cyclesVersion}</p>
          </Section>

          <Section title={t('detail.sourceTitle')}>
            {cur
              ? <button type="button" onClick={() => open(cur.observation_id, cur.period_end, cur.value_text)} className="rounded border border-border px-3 py-1 text-xs">{t('detail.openDrawer')}</button>
              : <div className="text-xs text-text-dim">{t('detail.empty')}</div>}
          </Section>
        </>
      )}
      {!compact && <MacroResearchFooter seriesIds={[readDef.id, ...(d?.assetsByCycle.map(a => a.asset_id) ?? [])]} region={def.region} />}
      <SourceDrawer target={drawer} onClose={closeDrawer} t={t} locale={locale} />
    </div>
  );
}
