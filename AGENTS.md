# DEVFORGE Agent Defaults

## Planning = interview first

For any request that introduces a new system, mechanic, data model, route, progression, or several tradeoffs:

1. Do not write code or a long final plan immediately.
2. Ask 3–6 concrete decision questions.
3. Each question gets 2–4 options; put the recommended option first.
4. Look up repo facts yourself; only ask the user about decisions.
5. Wait for answers, restate what is settled, and ask the next round.
6. Only write the plan after the decision tree is settled.

Use the installed skill `devforge-planning` for the full protocol.  
Small, reversible fixes can be done directly when the request is unambiguous.

## Prototype branches are reference, not production

Branches from `cursor/*`, Grok, or another coding agent are **prototypes** unless the user explicitly says otherwise.

- Do not merge a prototype branch directly into `main`.
- Do not treat its UI, routes, persistence, or copy as final.
- Extract reusable pieces: domain rules, pure functions, tests, type shapes.
- Rewrite UI, routing, account state, persistence, and any rule that conflicts with the current spec.
- If the prototype is based on an old `main`, create a fresh branch from current `main` and cherry-pick only the reusable files.
- Re-run the prototype's tests after extraction; then add tests for the rewritten behavior.

## Current truth

- Current handover suite: [`docs/handover/README.md`](docs/handover/README.md)
- Do not trust root `HANDOFF.md`; it is a historical snapshot.
- Before changing routes, models, homepage, or shared decoration, read the matching handover volume.
- Do not commit server IPs, SSH keys, `.env`, or admin credentials.
- Manual deployment is the current operational convention.

## When finishing a feature

Update the matching handover volume:

```text
route/layout     → docs/handover/02
DB/API/migration → docs/handover/03
content/editor   → docs/handover/04
planning/models  → docs/handover/05
deploy/backup    → docs/handover/06
boundaries       → docs/handover/07
new recipe       → docs/handover/08
```
