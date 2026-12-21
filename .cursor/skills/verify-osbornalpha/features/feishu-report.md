# Feishu group connector: Excel report and approvals (`integrations/feishu`)

The Feishu connector is a separate Node process (`npm run feishu:formal`), not part of the Next.js app. A Feishu group member @-mentions the assistant; the connector replies in the group, and the group's custom bot posts the Excel report card. It is driven by `scripts/feishu.sh`, not by `drive.mjs`, and needs no running app, browser, Supabase or Feishu account.

## Sub-features
- **Export command** (#345): `@助手 导出报表` from a bound analyst or the PM starts the workbook. The generator (`xlsx-report/run.py`) reads the formal export, builds and recalculates the workbook, checks it against the formal positions, uploads it to the formal site (`PUT /api/integrations/feishu/reports/<name>`), and the custom bot posts a card with 下载 Excel + 打开正式站. The workflow does not reply to the message.
- **Score refresh before the report** (#348): `POST /api/integrations/feishu/scores/refresh` runs before the export is read. If it fails the report still goes out and the 说明 sheet says the saved scores were used.
- **Report requests are the workbook** (#350): 「生成一份报告」, 「帮我出一份全组分析报告」 and workflow-routed wordings like 「看看全组的分析报告」 start the same workbook. The text group report (`generate-report.mjs`, `feishu-published-report.mjs`, `npm run feishu:report`) is gone. A non-member gets 「群报表仅限本群已绑定的分析师和 PM 导出。」; with `FEISHU_XLSX_REPORT_ENABLED` unset the answer is 「群报表暂未开启。」 and nothing is read.
- **Codes the group already gave** (#351, on main since #361): when the bot lists candidates for a name (「「zedwave」查到 …。你指哪一只？可以直接回代码。」), a reply naming a listed code in any letter case or inside a longer reply (「zed」「ZED，模拟成交价12.25」「标的代码zed」), or 「就是这个」 for a single candidate, completes the draft even when the model reads the reply as chat; the summary shows the full listing name (「ZED（Zedwave Demo Class A Common Stock） · US · 买入」). One listing in the stated market whose name starts with the analyst's words is selected without asking. A sized order that gives only a reference price fills at it and the summary says 「（按参考价）」; an explicit fill price still wins. A failed security-master lookup is retried once; if it fails again the answer is 「证券主表这次没有响应…」 instead of asking for the market.
- **Approvals the group already gave** (#351, on main since #361): a bare PM 「同意」 approves the only pending summary and names it (「已收到你的确认（… · 01810.HK …）」); with several pending it lists them and 「同意 2」 replied to that list approves only the second; 「不同意，原因」 closes a summary and a later 「同意」 cannot register it.

## How to get to it (user POV)
In the bound Feishu group, @ the assistant with one of the phrases above. The report arrives as a card from the group's custom bot; a code or 「就是这个」 is a reply under the bot's candidate question; approvals are replies under the assistant's summary message (or 「同意 N」 under its pending list).

## Driving it with `scripts/feishu.sh`
```bash
S=.cursor/skills/verify-osbornalpha/scripts
$S/feishu.sh                                          # the checkout the skill lives in
OSB_FEISHU_ROOT=/path/to/pr-head $S/feishu.sh         # a PR head worktree (needs node_modules, e.g. a symlink)
```
`feishu-drive.mjs` runs the real `createFormalFeishuWorkflow().receive()` with normalised group events and the real Python generator (venv under `~/.cache/osbornalpha-verify/xlsx-venv`, rebuilt when `requirements.txt` changes; first run needs network for pip). Only the edges are replaced:
- the formal site is a loopback server (export, scores/refresh, report upload, kline, search, simulation), and it enforces the ingest bearer token;
- the custom-bot webhook is a syntactically valid but fake `open.feishu.cn` URL that a fetch guard captures; any other non-loopback request is refused and fails the last check. Nothing reaches a real group;
- the model (`extractWithModel`) and the security master (`searchSecurity`) are canned for the approval and code scenarios.

Checks (22): export command → one xlsx uploaded with token; sheets `summary`/`Trade`/`建议台账`/`说明`; card title and buttons and download link; refresh-before-export order; no workflow reply; redelivery makes no second workbook; refresh failure still sends with the 说明 note; failed upload posts no card; three report wordings; text report retired; non-member refusal; switched-off answer; four approval scenarios; 「zed」 and 「就是这个」 under the candidate list complete the draft at the reference price; a twice-failed lookup is retried once and reported; nothing left the machine. A run takes about 3 minutes (the generator recalculates every formula). Evidence: `feishu-results.json` and the workbooks under `$OSB_EVIDENCE_ROOT/feishu-<UTC stamp>-<sha>-<pid>/`.

The driver asserts the behaviour on `main` since #361 (`e92367b3`); it has no SKIPs. On a checkout older than #361 (where #351 never landed, see #361) the #351 approval and code checks fail: verify such a head with the skill copy in that checkout, not this one.

## Gotchas
- **Blocked offline, not proven:** a real Feishu group and custom bot (webhook signing, card rendering, keyword rule), the real LLM (extraction and chat quality, local Ollama / 百炼 fallback, incl. the #421 backup-model chain where `FEISHU_LLM_FALLBACK_MODEL` lists several models and a spent free-tier model hands over to the next), external provider prices and FX (the driver uses daily bars and `FEISHU_REPORT_FX`), the Bitable sync (`FEISHU_REPORT_BITABLE_URL`, covered only by `feishu-xlsx-report.test.mjs`), the shared-login link rewrite, the scheduled 16:30 run and launchd, and the formal site's own routes switched on (they need Supabase; see Limits).
- The report date is the last weekday close (before 16:30 Beijing) or today, and the loopback site serves a flat close for every day, so prices are fixtures, not market data.
- A second on-demand report from the same workflow instance within a minute is dropped by design; the driver opens a fresh workflow per scenario.
- The report requests share the generator's single-flight lock: do not send two requests to one instance and expect two cards.
- These checks overlap the repo's own `node --test integrations/feishu` suite on purpose: that suite mocks the edges per test; this one drives the whole path (workflow → Python generator → upload → card) once, the way the group does.
