// Mock data — used when Supabase isn't configured (guest mode) or as fallback.
// Mirrors structure of legacy-demo/assets/data/mock.json so the demo experience
// stays consistent across the migration.

import type { Market, Stance } from '../supabase/database.types';

export interface MockStock {
  ticker: string;
  name: string;
  market: Market;
  currency: string;
  price: number;
  change: number;
  change_pct: number;
  open: number;
  high: number;
  low: number;
  prev_close: number;
  volume_value: number;
  amplitude: number;
  market_cap: string;
  pe_ttm: number;
  pb: number;
  roe: number;
  dividend_yield: number;
  high_52w: number;
  low_52w: number;
  next_earnings: string;
  sentinel_score: number;
  triggers: Array<{ rule: string; desc: string; weight: number }>;
  perspectives: Array<{
    persona: string;
    name: string;
    stance: Stance;
    confidence: number;
    summary: string;
    cites: string[];
  }>;
  news: Array<{ time: string; title: string; source: string; sentiment: number }>;
  broker_reports: Array<{
    broker: string;
    date: string;
    rating: string;
    target: string;
    target_change_pct: number;
  }>;
  financials: {
    years: number[];
    revenue: number[];
    net_income: number[];
    roe: number[];
  };
}

export const MOCK_DATA = {
  generated_at: '2026-05-15T08:30:00+08:00',
  ai_confidence: 6.2,
  ai_confidence_label: '中性偏多',
  macro: {
    sse_index: { value: 3150.4, change_pct: 0.5 },
    hsi_index: { value: 18750.2, change_pct: -0.3 },
    nasdaq: { value: 19200.8, change_pct: -0.3 },
    us_10y: { value: 4.32, change_bp: -3 },
    dxy: { value: 103.5, change_pct: -0.2 },
    north_bound: 3.8,
    south_bound: 2.2,
  },
  top5: [
    { ticker: '00700.HK', name: '腾讯控股', market: 'HK' as Market, score: 8.0, stars: 4, trigger: '财报前夜', trigger_detail: '明日 12:00 HKT 发布 Q1 2026 财报' },
    { ticker: 'NVDA',     name: '英伟达',  market: 'US' as Market, score: 7.8, stars: 4, trigger: '上调评级', trigger_detail: '高盛上调至 Buy' },
    { ticker: '002594.SZ', name: '比亚迪',  market: 'A' as Market,  score: 7.2, stars: 3, trigger: '超跌反弹', trigger_detail: 'RSI 触底' },
    { ticker: 'AAPL',     name: 'Apple',   market: 'US' as Market, score: 6.5, stars: 3, trigger: '财报临近', trigger_detail: 'T-7 高关注期' },
    { ticker: '600519.SH', name: '贵州茅台', market: 'A' as Market,  score: 6.0, stars: 3, trigger: '分红公告', trigger_detail: '拟派 ¥30.88/股' },
  ],
  watchlist_groups: [
    { id: 'long_hold',   name: '长期持有', tickers: ['00700.HK', 'AAPL', '600519.SH', 'BRK.B', 'GOOGL'] },
    { id: 'opportunity', name: '机会跟踪', tickers: ['NVDA', '002594.SZ', '09988.HK', 'MSFT', 'META', 'PDD'] },
    { id: 'watch_only',  name: '仅观察',   tickers: ['TSLA', 'COIN', 'PLTR', '688981.SH'] },
    { id: 'leopold_q4_2025', name: '🔮 Leopold Q4 2025', tickers: [
      'BE', 'CRWV', 'INTC', 'LITE', 'CORZ', 'IREN', 'APLD', 'SNDK',
      'CIFR', 'EQT', 'COHR', 'SOI', 'TSEM', 'RIOT', 'KRC', 'HUT',
      'WYFI', 'PSIX', 'BTDR', 'CLSK', 'BITF', 'LBRT', 'PUMP', 'BW',
    ]},
  ],
} as const;

export interface UniverseRow { t: string; n: string; py: string; m: Market }

export const MOCK_UNIVERSE: UniverseRow[] = [
  { t: '00700.HK', n: '腾讯控股', py: 'TXKG', m: 'HK' },
  { t: '09988.HK', n: '阿里巴巴', py: 'ALBB', m: 'HK' },
  { t: '03690.HK', n: '美团', py: 'MT', m: 'HK' },
  { t: '01024.HK', n: '快手', py: 'KS', m: 'HK' },
  { t: '01810.HK', n: '小米集团', py: 'XMJT', m: 'HK' },
  { t: '02318.HK', n: '中国平安', py: 'ZGPA', m: 'HK' },
  { t: '00939.HK', n: '建设银行', py: 'JSYH', m: 'HK' },
  { t: 'AAPL', n: 'Apple', py: 'AAPL', m: 'US' },
  { t: 'NVDA', n: 'NVIDIA', py: 'NVDA', m: 'US' },
  { t: 'MSFT', n: '微软', py: 'MSFT', m: 'US' },
  { t: 'GOOGL', n: 'Alphabet', py: 'ABC', m: 'US' },
  { t: 'META', n: 'Meta', py: 'META', m: 'US' },
  { t: 'AMZN', n: '亚马逊', py: 'YMX', m: 'US' },
  { t: 'TSLA', n: '特斯拉', py: 'TSL', m: 'US' },
  { t: 'BRK.B', n: 'Berkshire B', py: 'BKB', m: 'US' },
  { t: 'PDD', n: '拼多多', py: 'PDD', m: 'US' },
  { t: 'BABA', n: '阿里巴巴 ADR', py: 'BABA', m: 'US' },
  { t: 'BIDU', n: '百度', py: 'BD', m: 'US' },
  { t: 'COIN', n: 'Coinbase', py: 'COIN', m: 'US' },
  { t: 'PLTR', n: 'Palantir', py: 'PLTR', m: 'US' },
  { t: '600519.SH', n: '贵州茅台', py: 'GZMT', m: 'A' },
  { t: '002594.SZ', n: '比亚迪', py: 'BYD', m: 'A' },
  { t: '000333.SZ', n: '美的集团', py: 'MDJT', m: 'A' },
  { t: '300750.SZ', n: '宁德时代', py: 'NDSD', m: 'A' },
  { t: '688981.SH', n: '中芯国际', py: 'ZXGJ', m: 'A' },
  { t: '600036.SH', n: '招商银行', py: 'ZSYH', m: 'A' },
  { t: '601318.SH', n: '中国平安', py: 'ZGPA', m: 'A' },
  { t: '002475.SZ', n: '立讯精密', py: 'LXJM', m: 'A' },
  { t: '000858.SZ', n: '五粮液', py: 'WLY', m: 'A' },
  { t: '600276.SH', n: '恒瑞医药', py: 'HRYY', m: 'A' },
  // Leopold Q4 2025 持仓 (Situational Awareness LP 13F)
  { t: 'BE', n: 'Bloom Energy', py: 'BE', m: 'US' },
  { t: 'CRWV', n: 'CoreWeave', py: 'CRWV', m: 'US' },
  { t: 'INTC', n: 'Intel', py: 'INTC', m: 'US' },
  { t: 'LITE', n: 'Lumentum', py: 'LITE', m: 'US' },
  { t: 'CORZ', n: 'Core Scientific', py: 'CORZ', m: 'US' },
  { t: 'IREN', n: 'IREN Limited', py: 'IREN', m: 'US' },
  { t: 'APLD', n: 'Applied Digital', py: 'APLD', m: 'US' },
  { t: 'SNDK', n: 'SanDisk', py: 'SNDK', m: 'US' },
  { t: 'CIFR', n: 'Cipher Mining', py: 'CIFR', m: 'US' },
  { t: 'EQT', n: 'EQT Corp', py: 'EQT', m: 'US' },
  { t: 'COHR', n: 'Coherent Corp', py: 'COHR', m: 'US' },
  { t: 'SOI', n: 'Solaris Energy', py: 'SOI', m: 'US' },
  { t: 'TSEM', n: 'Tower Semiconductor', py: 'TSEM', m: 'US' },
  { t: 'RIOT', n: 'Riot Platforms', py: 'RIOT', m: 'US' },
  { t: 'KRC', n: 'Kilroy Realty', py: 'KRC', m: 'US' },
  { t: 'HUT', n: 'Hut 8 Corp', py: 'HUT', m: 'US' },
  { t: 'WYFI', n: 'WhiteFiber', py: 'WYFI', m: 'US' },
  { t: 'PSIX', n: 'Power Solutions', py: 'PSIX', m: 'US' },
  { t: 'BTDR', n: 'Bitdeer Technologies', py: 'BTDR', m: 'US' },
  { t: 'CLSK', n: 'CleanSpark', py: 'CLSK', m: 'US' },
  { t: 'BITF', n: 'Bitfarms', py: 'BITF', m: 'US' },
  { t: 'LBRT', n: 'Liberty Energy', py: 'LBRT', m: 'US' },
  { t: 'PUMP', n: 'ProPetro Holding', py: 'PUMP', m: 'US' },
  { t: 'BW', n: 'Babcock & Wilcox', py: 'BW', m: 'US' },
];
