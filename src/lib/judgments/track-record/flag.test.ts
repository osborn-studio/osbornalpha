import { expect, it } from 'vitest';
import { ledgerEnabled, trackRecordEnabled } from './flag';

it.each([
  ['0', '0', false, false],
  ['0', '1', false, true],
  ['1', '0', true, true],
  ['1', '1', true, true],
  ['true', 'true', false, false],
] as const)('page=%s ledger=%s', (page, ledger, showPage, runLedger) => {
  const env = { ...process.env, TRACK_RECORD_ENABLED: page, TRACK_RECORD_LEDGER_ENABLED: ledger };
  expect(trackRecordEnabled(env)).toBe(showPage);
  expect(ledgerEnabled(env)).toBe(runLedger);
});
