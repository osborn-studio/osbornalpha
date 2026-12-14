import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import MethodsPage from '@/app/(app)/intel/methods/page';
import { trackRecordEnabled } from '@/lib/judgments/track-record/flag';
import { TrackRecordProvider } from './TrackRecordProvider';

it.each(['zh', 'en'])('gates the methods link and uses the same %s label in both places', locale => {
  const copy = (name: string) => JSON.parse(readFileSync(`messages/${locale}/${name}.json`, 'utf8'));
  const judgments = copy('judgments');
  const label = locale === 'zh' ? '查看全部判断记录' : 'See the full judgment record';
  expect(copy('macro').recordLink).toBe(label);
  for (const flag of ['0', '1']) {
    const enabled = trackRecordEnabled({ ...process.env, TRACK_RECORD_ENABLED: flag });
    const html = renderToStaticMarkup(createElement(NextIntlClientProvider, {
      locale, timeZone: 'UTC', messages: { judgments },
      children: createElement(TrackRecordProvider, { enabled }, createElement(MethodsPage)),
    }));
    expect(html.match(/href="\/track-record"/g) ?? []).toHaveLength(enabled ? 1 : 0);
    expect(html.includes(label)).toBe(enabled);
  }
});

it('passes the server flag to client entries without adding a navigation or home link', () => {
  expect(readFileSync('src/app/(app)/layout.tsx', 'utf8')).toContain('<TrackRecordProvider enabled={trackRecordEnabled()}>');
  const nav = readdirSync('src/components/nav', { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f));
  for (const file of ['src/app/page.tsx', ...nav.map(f => 'src/components/nav/' + f)]) {
    expect(readFileSync(file, 'utf8'), file).not.toContain('/track-record');
  }
});
