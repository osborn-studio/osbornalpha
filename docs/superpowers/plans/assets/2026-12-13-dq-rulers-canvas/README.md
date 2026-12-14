# /admin/dq rulers · Claude Design artboards

Canvas: https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg (section 12, "评测尺子与数据质量闭环").
Spec: `docs/superpowers/specs/2026-12-08-evals-dq-loop-design.md`.

| Artboard | Covers |
|---|---|
| `Dq-Rulers.dc.html` | Desktop 1440, Chinese: five ruler tiles, needs-attention list, freshness table, reconciliation, gold sets and eval runs, quarantine entry |
| `Dq-Quarantine.dc.html` | Disposition by reason: per-reason state, rule panel (preview, samples, approve), log |
| `Dq-States.dc.html` | Tile states (pass, fail, not measured, stale), dataset status vocabulary, no access, partial read failure, short trend, daily alert copy |
| `M-Dq-Rulers.dc.html` | Phone 390: read-only overview; approval of bulk dispositions stays on desktop |

Values in square brackets are placeholders read from the database at runtime. A ruler that has never
run shows "未量" (not measured), never 0. Status colours: brass for attention, rose for errors; red and
green are reserved for asset moves. The English version uses the same layout through i18n keys and is
not drawn separately.
