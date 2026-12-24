"""Tests for the Feishu simulation workbook. Run: <venv>/bin/python -m unittest test_report (from this folder)."""
from __future__ import annotations

import datetime as dt
import io
import json
import os
import secrets
import tempfile
import unittest
import urllib.error
import urllib.request
from unittest import mock
from pathlib import Path

import openpyxl

import bitable
import build
import evaluate
import gather
import model
import run
import verify

HERE = Path(__file__).resolve().parent
OWNER = '11111111-2222-4333-8444-555555555555'
BINDINGS = {
    'simulationAccount': {'id': OWNER, 'confirmed': True},
    'analystNamesByRole': {'analyst-a': 'analyst-a', 'analyst-b': 'analyst-b'},
    'analystAliasesByRole': {'analyst-a': ['示例分析师甲'], 'analyst-b': ['示例分析师乙']},
}


def export(trades=True):
    recs = [
        {'id': 'a0000001-aaaa', 'analystKey': 'analyst-a', 'ticker': '01810.HK', 'market': 'HK', 'action': 'buy',
         'recommendedAt': '2026-11-24T01:00:00Z', 'createdAt': '2026-11-24T01:05:00Z', 'withdrawnAt': None,
         'referencePrice': None, 'targetPrice': 30, 'stopLoss': None, 'confidence': 70, 'horizon': 'mid', 'rationale': '',
         'adopted': False, 'decidedAt': None,
         'score': {'hit': True, 'score': 12.5, 'forward5dPct': 4.5, 'forward20dPct': None, 'forward60dPct': None}},
        {'id': 'a0000002-bbbb', 'analystKey': 'analyst-a', 'ticker': '00991.HK', 'market': 'HK', 'action': 'buy',
         'recommendedAt': '2026-11-26T02:00:00Z', 'createdAt': '2026-11-26T02:10:00Z', 'withdrawnAt': None,
         'referencePrice': None, 'targetPrice': None, 'stopLoss': None, 'confidence': 70, 'horizon': None, 'rationale': None,
         'adopted': True, 'decidedAt': '2026-11-26T02:10:00Z', 'score': None},
        {'id': 'a0000003-cccc', 'analystKey': 'analyst-b', 'ticker': 'NVDA', 'market': 'US', 'action': 'sell',
         'recommendedAt': '2026-11-25T14:00:00Z', 'createdAt': '2026-11-25T14:01:00Z', 'withdrawnAt': '2026-11-25T15:00:00Z',
         'referencePrice': 180, 'targetPrice': None, 'stopLoss': None, 'confidence': None, 'horizon': 'short', 'rationale': '到价',
         'adopted': True, 'decidedAt': '2026-11-25T14:30:00Z', 'score': None},
    ]
    tr = [{'id': 'b0000001-dddd', 'recommendationId': 'a0000002-bbbb', 'analystKey': 'analyst-a', 'ticker': '00991.HK',
           'direction': 'buy', 'price': 25.2, 'quantity': 100, 'fee': 5, 'currency': 'HKD', 'executedAt': '2026-11-26T02:10:00Z'}]
    pos = [{'ticker': '00991.HK', 'shares': 100, 'avgCost': 25.25, 'realizedPnl': 0, 'currency': 'HKD', 'attributedOnly': True}]
    return {'ownerId': OWNER, 'analysts': [{'key': 'analyst-a', 'analystId': 'x', 'displayName': 'analyst-a'},
                                           {'key': 'analyst-b', 'analystId': 'y', 'displayName': 'analyst-b'}],
            'recommendations': recs, 'trades': tr if trades else [], 'positions': pos if trades else []}


class FakeSources:
    """No DataGateway by default: exercises the fallbacks."""

    kline_label = 'osbornalpha 日线'

    def __init__(self, gateway=None, fx=None, bars=None, refresh_error=None):
        self.gateway, self.fx = gateway or {}, fx or {}
        self.bars = bars if bars is not None else {
            '00991.HK': {dt.date(2026, 11, 26): 25.0, dt.date(2026, 11, 27): 26.0},
            '01810.HK': {dt.date(2026, 11, 26): 28.0},
            'NVDA': {dt.date(2026, 11, 26): 190.0},
        }
        self.refresh_error, self.calls = refresh_error, []

    def refresh_scores(self, owner):
        assert owner == OWNER
        self.calls.append('refresh')
        if self.refresh_error:
            raise self.refresh_error
        return 1

    def export(self, owner):
        assert owner == OWNER
        self.calls.append('export')
        return export()

    def kline_closes(self, ticker, market):
        return self.bars.get(ticker, {})

    def search_name(self, ticker):
        return {'00991.HK': '样本制造'}.get(ticker)

    def gateway_closes(self, symbols, day):
        return {s: v for s, v in self.gateway.items() if s in symbols and v[1] == day.isoformat()}

    def gateway_names(self, symbols):
        return {}

    def gateway_fx(self, currencies, day):
        return {c: v for c, v in self.fx.items() if c in currencies}


class CodesTest(unittest.TestCase):
    def test_formal_tickers_map_to_display_and_wind_codes(self):
        self.assertEqual(gather.codes('00991.HK', 'HK'), ('991 HK', ['0991.HK']))
        self.assertEqual(gather.codes('01810.HK', 'HK'), ('1810 HK', ['1810.HK']))
        self.assertEqual(gather.codes('600519.SH', 'A'), ('600519 CH', ['600519.SH']))
        self.assertEqual(gather.codes('NVDA', 'US'), ('NVDA US', ['NVDA.O', 'NVDA.N', 'NVDA']))

    def test_beijing_time(self):
        self.assertEqual(gather.beijing('2026-11-26T02:10:00Z'), '2026-11-26 10:10:00')
        self.assertEqual(gather.beijing('2026-11-26T10:10:00+08:00'), '2026-11-26 10:10:00')


class DefaultDayTest(unittest.TestCase):
    def test_uses_today_only_after_the_close(self):
        at = lambda text: dt.datetime.fromisoformat(text).replace(tzinfo=gather.BJ)
        self.assertEqual(run.default_day(at('2026-11-27 16:30')), '2026-11-27')
        self.assertEqual(run.default_day(at('2026-11-27 11:30')), '2026-11-26')
        self.assertEqual(run.default_day(at('2026-11-30 09:00')), '2026-11-27')  # Monday morning -> Friday
        self.assertEqual(run.default_day(at('2026-11-29 20:00')), '2026-11-29')  # a scheduled run skips weekends itself


class GatherTest(unittest.TestCase):
    day = dt.date(2026, 11, 27)

    def test_a_redirect_does_not_forward_the_connector_credential(self):
        with mock.patch.object(urllib.request, 'urlopen', return_value=io.BytesIO(b'{}')) as send:
            gather.Sources('http://127.0.0.1:8000', secrets.token_urlsafe(32)).export(OWNER)
        request = send.call_args.args[0]
        self.assertTrue(request.has_header('Authorization'))
        redirected = urllib.request.HTTPRedirectHandler().redirect_request(
            request, None, 302, 'Found', {}, 'https://quotes.example/')
        self.assertFalse(redirected.has_header('Authorization'))

    def test_local_connector_and_public_market_fallbacks_use_separate_origins_and_credentials(self):
        api = 'http://127.0.0.1:8000'
        token = secrets.token_urlsafe(32)
        for override in (None, 'https://quotes.example/'):
            market = (override or 'https://osbornalpha.com').rstrip('/')
            requests = []

            def fetch(method, url, token=None, **kwargs):
                requests.append((method, url, token))
                if '/scores/refresh?' in url:
                    return {'scored': 0}
                if '/export?' in url:
                    return export()
                if '/api/kline/' in url:
                    return {'bars': [{'time': dt.datetime(2026, 11, 27, tzinfo=gather.BJ).timestamp(), 'close': 26}]}
                if '/api/search?' in url:
                    return {'results': [{'t': '00991.HK', 'n': '样本制造'}]}
                self.fail('unexpected report request')

            with self.subTest(market=market), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                (root / 'feishu-bindings.json').write_text(json.dumps(BINDINGS), encoding='utf-8')
                config = {'FEISHU_RUNTIME_DIR': directory, 'FEISHU_SIMULATION_ORIGIN': api + '/',
                          'FEISHU_PUBLIC_SITE_URL': 'https://daoplatform.ai/', 'FEISHU_SIMULATION_INGEST_TOKEN': token,
                          'FEISHU_REPORT_FX': 'HKD=0.8,USD=7.0'}
                if override:
                    config['FEISHU_MARKET_ORIGIN'] = override
                dest = root / 'report.json'
                with mock.patch.dict(os.environ, config, clear=True), mock.patch.object(gather, 'http_json', fetch):
                    self.assertEqual(gather.main([str(dest), '--date', self.day.isoformat()]), 0)
                data = json.loads(dest.read_text(encoding='utf-8'))
                self.assertIn('DaoPlatform', data['notes'][0][1])
                self.assertIn('备用日线' if override else 'osbornalpha 日线', data['priceNote'])
                self.assertNotIn('127.0.0.1', dest.read_text(encoding='utf-8'))
                self.assertEqual(data['securities']['991 HK']['name'], '样本制造')
                self.assertEqual([(m, url) for m, url, _ in requests[:2]], [
                    ('POST', f'{api}/api/integrations/feishu/scores/refresh?owner={OWNER}&afterTicker='),
                    ('GET', f'{api}/api/integrations/feishu/export?owner={OWNER}'),
                ])
                self.assertTrue(all(credential == token for _, _, credential in requests[:2]))
                self.assertTrue(all(m == 'GET' and url.startswith(market + '/api/') and credential is None
                                    for m, url, credential in requests[2:]))
                urls = [url for _, url, _ in requests]
                self.assertIn(market + '/api/kline/00991.HK?range=1y', urls)
                self.assertIn(market + '/api/search?q=00991.HK&limit=5', urls)

    def test_maps_formal_records_with_fallback_prices_and_manual_fx(self):
        d = gather.gather(FakeSources(), BINDINGS, self.day, fx_override='HKD=0.8,USD=7.0', approver='示例 PM（PM）')
        self.assertIn('Osborn Alpha', d['notes'][0][1])
        self.assertEqual(d['analysts'], ['示例分析师甲（analyst-a）', '示例分析师乙（analyst-b）'])
        self.assertNotIn('nav', d)
        self.assertNotIn('navNote', d)
        self.assertEqual(d['fx'], [['CNY', 1.0], ['HKD', 0.8], ['USD', 7.0]])
        self.assertIn('手工输入', d['fxNote'])
        self.assertEqual(d['securities']['991 HK'], {'wind': '0991.HK', 'name': '样本制造', 'currency': 'HKD', 'close': 26.0})
        self.assertEqual(d['securities']['1810 HK']['close'], 28.0)  # last close before the report date
        self.assertTrue(any(k == '价格日期' and '1810 HK 用 2026-11-26' in v for k, v in d['notes']))
        by = {r['id']: r for r in d['recommendations']}
        self.assertEqual(by['a0000001']['adopted'], '否')
        self.assertEqual(by['a0000001']['approvedAt'], '2026-11-24 09:05:00')  # registration time
        self.assertAlmostEqual(by['a0000001']['r5'], 0.045)
        self.assertEqual(by['a0000001']['hit'], '是')
        self.assertEqual(by['a0000001']['horizon'], '中期')
        self.assertEqual(by['a0000002']['mode'], '模拟成交 100 股 × 25.20 HKD')
        self.assertEqual(by['a0000002']['approvedAt'], '2026-11-26 10:10:00')
        self.assertEqual((by['a0000003']['status'], by['a0000003']['adopted']), ('已撤回', '是'))
        self.assertEqual(d['trades'], [{'id': 'b0000001', 'time': '2026-11-26 10:10:00', 'ticker': '991 HK', 'direction': 'Buy',
                                        'quantity': 100, 'price': 25.2, 'close': 25.0, 'fee': 5, 'analyst': '示例分析师甲（analyst-a）',
                                        'recommendationId': 'a0000002', 'approver': '示例 PM（PM）'}])

    def test_prefers_datagateway(self):
        sources = FakeSources(gateway={'0991.HK': (104.0, '2026-11-27', 'wind'), 'NVDA.N': (190.0, '2026-11-27', 'wind')},
                              fx={'HKD': (0.9, '2026-11-27', 'wind'), 'USD': (7.1, '2026-11-27', 'wind')})
        d = gather.gather(sources, BINDINGS, self.day)
        self.assertEqual(d['securities']['991 HK']['close'], 104.0)
        self.assertEqual(d['securities']['NVDA US']['wind'], 'NVDA.N')
        self.assertEqual(d['fx'][1:], [['HKD', 0.9], ['USD', 7.1]])
        self.assertIn('DataGateway', d['priceNote'])

    def test_refuses_missing_or_absurd_inputs(self):
        with self.assertRaisesRegex(gather.GatherError, '缺少汇率'):
            gather.gather(FakeSources(), BINDINGS, self.day)
        with self.assertRaisesRegex(gather.GatherError, '超出合理范围'):
            gather.gather(FakeSources(), BINDINGS, self.day, fx_override='HKD=85,USD=6.66')
        with self.assertRaisesRegex(gather.GatherError, '持仓标的缺少收盘价'):
            gather.gather(FakeSources(bars={}), BINDINGS, self.day, fx_override='HKD=0.85,USD=6.66')

    def test_refreshes_scores_before_reading_and_survives_a_failed_refresh(self):
        sources = FakeSources()
        d = gather.gather(sources, BINDINGS, self.day, fx_override='HKD=0.85,USD=6.66')
        self.assertEqual(sources.calls, ['refresh', 'export'])
        self.assertFalse(any(k == '评分刷新' for k, _ in d['notes']))
        down = FakeSources(refresh_error=urllib.error.HTTPError('u', 503, 'Service Unavailable', {}, None))
        d = gather.gather(down, BINDINGS, self.day, fx_override='HKD=0.85,USD=6.66')
        self.assertEqual(down.calls, ['refresh', 'export'])
        self.assertTrue(any(k == '评分刷新' and '503' in v for k, v in d['notes']))
        by = {r['id']: r for r in d['recommendations']}
        self.assertEqual(by['a0000001']['hit'], '是')  # the saved score is still used

    def test_score_refresh_pages_by_ticker_until_done(self):
        sources = gather.Sources('https://alpha.example/', 'tok')
        pages = [{'scored': 2, 'nextTicker': '01810.HK'}, {'scored': 1}]
        seen = []

        def fake(method, url, token=None, body=None, timeout=40):
            seen.append((method, url, token))
            return pages.pop(0)
        with mock.patch.object(gather, 'http_json', fake):
            self.assertEqual(sources.refresh_scores(OWNER), 3)
            self.assertEqual([m for m, _, _ in seen], ['POST', 'POST'])
            self.assertTrue(seen[0][1].startswith('https://alpha.example/api/integrations/feishu/scores/refresh?owner='))
            self.assertTrue(seen[0][1].endswith('&afterTicker='))
            self.assertTrue(seen[1][1].endswith('&afterTicker=01810.HK'))
            self.assertEqual(seen[0][2], 'tok')
            pages[:] = [{'scored': 0, 'nextTicker': 'B'}, {'scored': 0, 'nextTicker': 'A'}]
            with self.assertRaisesRegex(ValueError, '游标'):
                sources.refresh_scores(OWNER)

    def test_scheduled_run_skips_a_day_without_closes(self):
        self.assertIsNone(gather.gather(FakeSources(), BINDINGS, dt.date(2026, 11, 28), scheduled=True,
                                        fx_override='HKD=0.85,USD=6.66'))


class WorkbookTest(unittest.TestCase):
    def pipeline(self, data):
        with tempfile.TemporaryDirectory() as tmp:
            built, final = Path(tmp) / 'b.xlsx', Path(tmp) / 'f.xlsx'
            build.build(data, str(built))
            _, errors = evaluate.evaluate(str(built), str(final))
            return errors, verify.verify(data, str(final)), run.figures(str(final), data.ANALYSTS)

    def test_fixed_capital_is_independent_of_input(self):
        raw = json.loads((HERE / 'fixtures' / 'example.json').read_text(encoding='utf-8'))
        raw.update(nav=42, navNote='unused sample note')
        data = model.from_dict(raw)
        with tempfile.TemporaryDirectory() as tmp:
            built = Path(tmp) / 'b.xlsx'
            build.build(data, str(built))
            wb = openpyxl.load_workbook(built)
            self.assertEqual(wb['summary']['H4'].value, '固定名义本金（元）')
            self.assertEqual(wb['summary']['K4'].value, 100_000_000)
            self.assertIn('固定名义本金', wb['summary']['K4'].comment.text)
            self.assertIn('固定名义本金', [row[0] for row in wb['说明'].values])
            for _, _, _, _, n, e in build.layout(data.ANALYSTS)[0]:
                self.assertEqual(wb['summary'][f'{e}21'].value, f'=IFERROR({n}21/$K$4,0)')

    def test_example_fixture_has_no_formula_errors_or_mismatches(self):
        errors, problems, groups = self.pipeline(model.load(HERE / 'fixtures' / 'example.json'))
        self.assertEqual((errors, problems), ([], []))
        pooled = groups[0]
        self.assertEqual((pooled['label'], pooled['held'], pooled['valid'], pooled['adopted'], pooled['withdrawn'], pooled['trades']),
                         ('全组', 5, 10, 9, 1, 9))
        self.assertAlmostEqual(pooled['hitRate'], 2 / 3)

    def test_gathered_data_reconciles_with_the_formal_position(self):
        raw = gather.gather(FakeSources(), BINDINGS, dt.date(2026, 11, 27), fx_override='HKD=0.8,USD=7.0')
        errors, problems, groups = self.pipeline(model.from_dict(raw))
        self.assertEqual((errors, problems), ([], []))
        for group in groups[:2]:
            self.assertAlmostEqual(group['long'], 100 * 26.0 * 0.8 / 100_000_000)
        self.assertEqual((groups[1]['held'], groups[1]['adopted'], groups[2]['withdrawn']), (1, 1, 1))

    def test_verify_reports_a_formal_position_that_disagrees(self):
        raw = json.loads((HERE / 'fixtures' / 'example.json').read_text(encoding='utf-8'))
        raw['positions'] = [{'ticker': '991 HK', 'shares': 20000, 'avgCost': 99.0, 'realizedPnl': 0, 'attributedOnly': True},
                            {'ticker': '992 HK', 'shares': 1, 'avgCost': 1, 'realizedPnl': 0, 'attributedOnly': False}]
        _, problems, _ = self.pipeline(model.from_dict(raw))
        self.assertEqual(problems, ['formal position 991 HK avg cost: want 99.0, got 25.204'])


class BitableTest(unittest.TestCase):
    def test_rows_mirror_the_workbook_and_fit_the_schema(self):
        data = model.load(HERE / 'fixtures' / 'example.json')
        with tempfile.TemporaryDirectory() as tmp:
            built, final = Path(tmp) / 'b.xlsx', Path(tmp) / 'f.xlsx'
            build.build(data, str(built))
            evaluate.evaluate(str(built), str(final))
            payload = bitable.export(data, str(final))
            groups = run.figures(str(final), data.ANALYSTS)
        tables = {t['name']: t for t in payload['tables']}
        self.assertEqual(list(tables), ['每日汇总', '当前持仓', '模拟成交', '建议台账'])
        types = {1: str, 2: (int, float), 3: str, 5: int}
        for t in payload['tables']:
            declared = {f['field_name']: f['type'] for f in t['fields']}
            self.assertEqual(t['fields'][0]['field_name'], t['key'])  # the key is the primary field
            keys = [r[t['key']] for r in t['rows']]
            self.assertEqual(len(keys), len(set(keys)), t['name'])
            for r in t['rows']:
                for field, value in r.items():
                    self.assertIsInstance(value, types[declared[field]], (t['name'], field))
        for row in tables['每日汇总']['rows']:
            self.assertEqual(row['固定名义本金（元）'], model.NOTIONAL_CAPITAL_RMB)
        pooled = tables['每日汇总']['rows'][0]
        self.assertEqual(pooled['汇总键'], '2026-11-26 全组')
        self.assertAlmostEqual(pooled['Long（%）'], groups[0]['long'] * 100)
        self.assertEqual((pooled['持仓只数'], pooled['已采纳'], pooled['模拟成交笔数']), (5, 9, 9))
        self.assertEqual(len(tables['每日汇总']['rows']), 4)
        held = {r['持仓键']: r for r in tables['当前持仓']['rows']}
        for row in held.values():
            self.assertAlmostEqual(row['Exp（%）'], row['人民币市值（元）'] / model.NOTIONAL_CAPITAL_RMB * 100)
        self.assertNotIn('全组 ZZEX US', held)  # closed positions are not current holdings
        self.assertEqual((held['全组 9894 HK']['股数'], held['分析师A 9894 HK']['股数'], held['分析师C 9894 HK']['股数']), (30000, 20000, 10000))
        self.assertEqual(len(tables['模拟成交']['rows']), 9)
        sold = next(r for r in tables['模拟成交']['rows'] if r['成交编号'] == 't07')
        self.assertEqual(sold['方向'], '卖出')
        self.assertGreater(sold['已实现盈亏·分析师（元）'], 0)
        recs = {r['建议编号']: r for r in tables['建议台账']['rows']}
        self.assertEqual(recs['r10']['状态'], '已撤回')
        self.assertNotIn('目标价', recs['r05'])  # '-' in the workbook stays blank
        self.assertEqual(recs['r01']['提交时间'], bitable.ms(dt.datetime(2026, 10, 20, 10, 5)))


if __name__ == '__main__':
    unittest.main()
