'use client';
// MacroLineChart — lightweight-charts 4.2 line with cycle bands (histogram on a hidden scale) and event markers
// (spec §3.3). Band tokens stay neutral and distinguishable: up/hiking = --warn (amber) wash, down/cutting = --text-dim
// (grey) wash, plateau = --text-muted at a faint alpha. Axis text uses Geist Mono (--font-mono).
// Derived events are arrows above the line; calendar entries are circles below it.
import { lineSegments } from '@/components/research-ui/chart-gaps';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { IChartApi, SeriesMarker, Time } from 'lightweight-charts';
import { bandPoints, snapMarkers, withAlpha } from './chart-geometry';

export interface LinePoint { time: string; value: number | null }
export interface ChartBand { start: string; end: string; direction: 'up' | 'down' | 'plateau' }
export interface MarkerLayers { derived?: boolean; calendar?: boolean }
export interface ChartMarker { time: string; kind: 'derived' | 'calendar'; text: string }

function cssVariable(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

import {useTranslations} from 'next-intl';

export function ChartReading({time,value,onOpen}:{time:string;value:string;onOpen:()=>void}){
  const t=useTranslations('market.pageEvidence');
  return <button type="button" className="text-xs text-accent" onClick={onOpen}>
    {time} · <span data-prov="value" className="font-mono">{value}</span> · {t('open')}
  </button>;
}

const EMPTY_BANDS:ChartBand[]=[];
const EMPTY_MARKERS:ChartMarker[]=[];
export function MacroLineChart({ points, reading, bands = EMPTY_BANDS, markers = EMPTY_MARKERS, height = 260, layers, ariaLabel }: {
  reading?:(time:string)=>ReactNode; points: LinePoint[]; bands?: ChartBand[]; markers?: ChartMarker[]; height?: number; layers?: MarkerLayers; ariaLabel: string;
}) {
  const [time,setTime]=useState<string>();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let chart: IChartApi | null = null;
    let observer: ResizeObserver | null = null;
    let cancelled = false;
    (async () => {
      const el = ref.current;
      if (!el || points.length === 0) return;
      const lwc = await import('lightweight-charts');
      if (cancelled || !ref.current) return;
      el.innerHTML = '';
      const text = cssVariable('--text', '#fafafa');
      const dim = cssVariable('--text-dim', '#a1a1aa');
      const grid = cssVariable('--border', 'rgba(255,255,255,0.06)');
      const warn = cssVariable('--warn', '#eab308');
      const accent = cssVariable('--accent', '#ca8a04');
      const muted = cssVariable('--text-muted', '#8b8b94');
      const mono = cssVariable('--font-mono', 'Geist Mono, ui-monospace, monospace');
      chart = lwc.createChart(el, {
        width: Math.max(el.clientWidth, 1),
        height,
        layout: { background: { color: 'transparent' }, textColor: dim, fontFamily: mono },
        grid: { vertLines: { color: grid }, horzLines: { color: grid } },
        timeScale: { borderColor: grid },
        rightPriceScale: { borderColor: grid },
        crosshair: { mode: lwc.CrosshairMode.Normal },
      });
      const times = points.map((p) => p.time);
      const shaded = bandPoints(times, bands);
      if (shaded.length > 0) {
        const band = chart.addHistogramSeries({ priceScaleId: 'bands', lastValueVisible: false, priceLineVisible: false });
        band.priceScale().applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });
        band.setData(shaded.map((b) => ({
          time: b.time as Time,
          value: 1,
          color: b.direction === 'up' ? withAlpha(warn, 0.2) : b.direction === 'down' ? withAlpha(dim, 0.22) : withAlpha(muted, 0.08),
        })));
      }
      const segments = lineSegments(points.map(p => ({...p, y: p.value !== null && Number.isFinite(p.value) ? p.value : null})));
      const visibleTimes = segments.flatMap(segment => segment.map(p => p.time));
      const snapped = snapMarkers(visibleTimes, markers.filter(m => m.kind === 'derived' ? layers?.derived !== false : layers?.calendar === true));
      for (const segment of segments) {
      const line = chart.addLineSeries({ color: text, lineWidth: 2, priceLineVisible: false });
      line.setData(segment.map((p) => ({ time: p.time as Time, value: p.y! })));
      line.setMarkers(snapped.filter(m => segment.some(p => p.time === m.time)).map((m): SeriesMarker<Time> => ({
        time: m.time as Time,
        position: m.kind === 'derived' ? 'aboveBar' : 'belowBar',
        shape: m.kind === 'derived' ? 'arrowDown' : 'circle',
        color: m.kind === 'derived' ? accent : dim,
        text: m.text,
      })));
      }
      chart.timeScale().fitContent();
      // Keep the last valid observation visible when the pointer moves to the action.
      chart.subscribeCrosshairMove(event=>{
        if(typeof event.time==='string')setTime(event.time);
        else if(event.time&&typeof event.time==='object'){
          const {year,month,day}=event.time;
          setTime(new Date(Date.UTC(year,month-1,day)).toISOString().slice(0,10));
        }
      });
      observer = new ResizeObserver(([entry]) => {
        const width = Math.floor(entry.contentRect.width);
        if (width > 0) chart?.applyOptions({ width });
      });
      observer.observe(el);
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      chart?.remove();
    };
  }, [points, bands, markers, height, layers?.derived, layers?.calendar]);
  return <><div ref={ref} role="img" aria-label={ariaLabel} style={{ height }} className="w-full" />{reading&&time&&reading(time)}</>;
}
