# Content boundary: what may enter this repository

This repository is public. Everything committed here — code, tests, fixtures, documents, commit messages, pull request titles and descriptions — is readable by anyone and stays in history after it is removed from the tree. Decide whether something belongs here on that basis.

## Rules

1. **Fixtures and example data are invented, or public.** Test fixtures, seed files, screenshots and examples contain either made-up values produced by a generator, or data taken from a public source whose terms allow redistribution, with the source named next to it. Data obtained by scaling, perturbing, renaming or sampling real non-public data is not invented data and does not belong here.
2. **No non-public information about any third party.** Nothing that belongs to a customer, an employer or a partner: no figures, holdings, trades, internal research, names of non-public systems, and nothing derived from them. A derivative still counts if it could not have been produced without the original, if the original can be inferred from it, or if it carries knowledge only that party has. Aggregation, anonymisation, added noise, trained weights and distilled rules do not change this.
3. **No identifiers of non-public systems.** No hostnames, private addresses, tailnet names, cloud instance ids, interface paths, or credential variable names of systems outside this product. Deployment-specific locations are supplied by environment configuration and described in neutral terms ("a company host").
4. **This product should not hold credentials for other private systems.** The goal is that code here calls only the sources registered in the source catalog (`src/lib/sources/catalog.ts`) and this product's own services. New code must meet this. Existing exceptions are being removed; until then each one is recorded in the private register (rule 5).
5. **Cross-system data flows are referred to by register id only.** Flows between this product and any other system are approved and recorded in a private register before they are built. Where code or a document here has to mention one, it cites the register id and nothing else.
6. **User data stays in this product.** User accounts, holdings, trades and query history are not exported to other systems, and other systems' user data is not imported.

## Register a flow

Before implementation, record the flow in the private register. Include its stable ID, classification, endpoints, form, frequency, storage, audience, authorization basis, approver, approval date, next review date and status. Check that the approval is current and covers the intended use. Keep pending or expired flows disabled. Only the ID belongs in public references.

## The automated check

`npm run check:boundary` runs in CI on every pull request. It scans tracked text files, the commit messages in the pull request, and the pull request title and description for:

- terms on a confidential term list. The list is not stored in this repository; CI reads it from a repository secret, and maintainers keep a local copy. Without the list the term scan is skipped. Once enforcement is switched on for this repository (a repository variable), a missing list fails the check in CI instead;
- network identifiers of non-public systems (tailnet domains, private address ranges, cloud instance id patterns). Exceptions for test inputs and documentation labels are listed in `scripts/ci/content-boundary.allow.json`.

For a local check, set `CONTENT_BOUNDARY_TERMS_FILE` to a private text file outside the checkout or use `~/.config/osborn/content-boundary-terms.txt`. Use one term per line. Blank lines and lines starting with `#` are ignored. The `CONTENT_BOUNDARY_TERMS` environment variable takes precedence, including when empty. In CI the secret has that same name. Set `CONTENT_BOUNDARY_REQUIRE_TERMS=true` to fail if no terms load, including on fork runs without secrets. Never paste terms into command arguments, logs or issue reports.

Use `npm run check:boundary -- --commit-range origin/main..HEAD` to include local commit messages. The term check covers all tracked UTF-8 text without NUL bytes. The network check skips lock files, snapshots, build output, its own test vectors and the baseline. Neither check inspects images or binary attachments.

A hit is reported as file, line and rule, without printing the matched term.

Existing hits are recorded in `scripts/ci/content-boundary.baseline.json` as path, rule and count. The baseline may only shrink: new hits fail the check, and when a hit is removed the baseline is lowered in the same change.

## If the check stops your change

Remove the content rather than rewording around the check. If it is a fixture, replace it with generated data. If you believe the hit is a false positive, ask a maintainer; do not add to the baseline or the allow list yourself.
