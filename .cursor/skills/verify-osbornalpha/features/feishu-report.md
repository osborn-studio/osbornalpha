# Feishu group connector: Excel report and approvals (`integrations/feishu`)

The Feishu connector is a separate Node process (`npm run feishu:formal`), not part of the Next.js app. A Feishu group member @-mentions the assistant; the connector replies in the group, and the group's custom bot posts the Excel report card. It is driven by `scripts/feishu.sh`, not by `drive.mjs`, and needs no running app, browser, Supabase or Feishu account.

## Sub-features
- **Export command** (#345): `@助手 导出报表` from a bound analyst or the PM starts the workbook. The generator (`xlsx-report/run.py`) reads the formal export, builds and recalculates the workbook, checks it against the formal positions, uploads it to the formal site (`PUT /api/integrations/feishu/reports/<name>`), and the custom bot posts a card with 下载 Excel + 打开正式站. The workflow does not reply to the message.
- **Score refresh before the report** (#348): `POST /api/integrations/feishu/scores/refresh` runs before the export is read. If it fails the report still goes out and the 说明 sheet says the saved scores were used.
- **Report requests are the workbook** (#350): 「生成一份报告」, 「帮我出一份全组分析报告」 and workflow-routed wordings like 「看看全组的分析报告」 start the same workbook. The text group report (`generate-report.mjs`, `feishu-published-report.mjs`, `npm run feishu:report`) is gone. A non-member gets 「群报表仅限本群已绑定的分析师和 PM 导出。」; with `FEISHU_XLSX_REPORT_ENABLED` unset the answer is 「群报表暂未开启。」 and nothing is read.
- **Approvals the group already gave** (#351): a bare PM 「同意」 approves the only pending summary and names it (「已收到你的确认（… · 01810.HK …）」); with several pending it lists them and 「同意 2」 replied to that list approves only the second; 「不同意，原因」 closes a summary and a later 「同意」 cannot register it.

## How to get to it (user POV)
In the bound Feishu group, @ the assistant with one of the phrases above. The report arrives as a card from the group's custom bot; approvals are replies under the assistant's summary message.

## Driving it with `scripts/feishu.sh`
```bash
S=.cursor/skills/verify-osbornalpha/scripts
$S/feishu.sh                                          # the checkout the skill lives in
OSB_FEISHU_ROOT=/path/to/pr-head $S/feishu.sh         # a PR head worktree (needs node_modules, e.g. a symlink)
```
`feishu-drive.mjs` runs the real `createFormalFeishuWorkflow().receive()` with normalised group events and the real Python generator (venv under `~/.cache/osbornalpha-verify/xlsx-venv`, rebuilt when `requirements.txt` changes; first run needs network for pip). Only the edges are replaced:
- the formal site is a loopback server (export, scores/refresh, report upload, kline, search, simulation), and it enforces the ingest bearer token;
- the custom-bot webhook is a syntactically valid but fake `open.feishu.cn` URL that a fetch guard captures; any other non-loopback request is refused and fails the last check. Nothing reaches a real group;
- the model is canned (`extractWithModel`) for the approval scenarios.

Checks (19 on a checkout with #350 and #351): export command → one xlsx uploaded with token; sheets `summary`/`Trade`/`建议台账`/`说明`; card title and buttons and download link; refresh-before-export order; no workflow reply; redelivery makes no second workbook; refresh failure still sends with the 说明 note; failed upload posts no card; three report wordings; text report retired; non-member refusal; switched-off answer; four approval scenarios; nothing left the machine. A run takes about 3 minutes (the generator recalculates every formula). Evidence: `feishu-results.json` and the workbooks under `$OSB_EVIDENCE_ROOT/feishu-<UTC stamp>-<sha>-<pid>/`.

Checks for behaviour a checkout does not contain yet (the #350 report-request checks, the #351 approval checks) are **SKIP**, not pass; the driver detects them by source probes (`HAS` in `feishu-drive.mjs`). Delete the probes when #350 and #351 are on main.

## Gotchas
- **Blocked offline, not proven:** a real Feishu group and custom bot (webhook signing, card rendering, keyword rule), the real LLM (extraction and chat quality, local Ollama / 百炼 fallback), DataGateway / DaoPlatform prices, FX and fund size (the driver uses daily bars, `FEISHU_REPORT_FX`, `FEISHU_REPORT_NAV`), the Bitable sync (`FEISHU_REPORT_BITABLE_URL`, covered only by `feishu-xlsx-report.test.mjs`), the shared-login link rewrite, the scheduled 16:30 run and launchd, and the formal site's own routes switched on (they need Supabase; see Limits).
- The report date is the last weekday close (before 16:30 Beijing) or today, and the loopback site serves a flat close for every day, so prices are fixtures, not market data.
- A second on-demand report from the same workflow instance within a minute is dropped by design; the driver opens a fresh workflow per scenario.
- The report requests share the generator's single-flight lock: do not send two requests to one instance and expect two cards.
- These checks overlap the repo's own `node --test integrations/feishu` suite on purpose: that suite mocks the edges per test; this one drives the whole path (workflow → Python generator → upload → card) once, the way the group does.
