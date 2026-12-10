import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { AGENT_METHODS, localizeMethod, METHODS } from '@/lib/agent/methods/registry';
import { TOOLS } from '@/lib/agent/tools';
import { expect, it } from 'vitest';
import en from '../../../../messages/en/market.json';
import zh from '../../../../messages/zh/market.json';
import { MethodsAndTools } from './MethodsAndTools';

it.each([
  ['zh', zh, '未存档数据', '披露事实，可打开出处', ['通用问答', '公司尽调', '五步决策框架', 'DCF 估值']],
  ['en', en, 'Unarchived data', 'Filing facts, sources open', ['General Q&A', 'Company due diligence', 'Five-step decision framework', 'DCF valuation']],
] as const)('labels all registered methods and active tools in %s', (locale, market, unarchived, filings, names) => {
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
  for (const { name } of TOOLS.filter(({ name }) => name !== 'dcf')) {
    expect(rows.find((row) => row.includes('>' + name + '<'))).toContain(unarchived);
  }
  const filingRows = rows.filter((row) => row.includes(filings));
  expect(filingRows).toHaveLength(1);
  expect(filingRows[0]).toContain('href="/tools/dcf"');
  expect(html).not.toMatch(/perspectives|radar|signals|一级市场提纲|primary market outline/i);
});
