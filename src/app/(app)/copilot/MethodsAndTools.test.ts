import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { AGENT_METHODS, localizeMethod, METHODS } from '@/lib/agent/methods/registry';
import { expect, it } from 'vitest';
import en from '../../../../messages/en/market.json';
import zh from '../../../../messages/zh/market.json';
import { MethodsAndTools } from './MethodsAndTools';

it.each([
  ['zh', zh, '方法', '未存档数据', '披露事实，可打开出处', ['通用问答', '公司尽调', '五步决策框架', 'DCF 估值']],
  ['en', en, 'Methods', 'Unarchived data', 'Filing facts, sources open', ['General Q&A', 'Company due diligence', 'Five-step decision framework', 'DCF valuation']],
] as const)('shows registered methods and DCF without raw tool IDs in %s', (locale, market, heading, unarchived, filings, names) => {
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { market }, children: createElement(MethodsAndTools),
  }));
  const rows = html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) ?? [];
  expect(html).toContain('id="methods"');
  for (const method of [...Object.values(AGENT_METHODS), ...METHODS]) {
    const name = localizeMethod(method, locale).name.replaceAll('&', '&amp;');
    expect(rows.find((row) => row.includes(name))).toContain(method.id === 'dcf-valuation' ? filings : unarchived);
  }
  for (const name of names) expect(html).toContain(name.replaceAll('&', '&amp;'));
  expect.soft(html).not.toMatch(/record_decision|review_earnings_quality|save_artifact/);
  expect(html).toContain(`>${heading}</h2>`);
  expect(rows).toHaveLength(METHODS.length);
  const filingRows = rows.filter((row) => row.includes(filings));
  expect(filingRows).toHaveLength(1);
  expect(filingRows[0]).toContain('href="/tools/dcf"');
  expect(html).not.toMatch(/perspectives|radar|signals|一级市场提纲|primary market outline/i);
});

it.each(['zh', 'en'])('describes research without promising trading advice in %s', (locale) => {
  for (const method of METHODS) {
    expect(localizeMethod(method, locale).description).not.toMatch(/操作建议|买卖建议|recommendations?|decision considerations/i);
  }
});
