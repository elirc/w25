# Verification and limits

## What was executed (historical record)

One command, recorded in [evidence/results.json](evidence/results.json):

```text
node --experimental-vm-modules --test tests/runtime-lock-service-lab.test.mjs
```

Recorded result: `"passed": true`, `"executedTests": 6`, `"exitCode": 0`, 7.04 s, run on
2026-09-22 in a staging copy (the `cwd` is a staging directory, not this clone). The log the JSON
names (`crud-b05-astra-runtime.log`) is not committed; only the JSON is. Nothing was re-run while
this documentation was refined.

## What the six cases execute

The real `LockService` (`src/services/lockService.ts`), state machine, scope-key helper
(`src/domain/locks/types.ts:156-158`) and time helper (`src/lib/utils/time.ts`), with explicit
in-memory repository and audit doubles (`tests/runtime-lock-service-lab.test.mjs:9-17`). Cases are
tabulated in 03.

## Limits (from results.json, still accurate)

- No Next route, real repository persistence, expiry scan, multi-process contention or durable
  audit was executed. The expiry adapter returns an empty list, so zero-audit claims hold only when
  no cleanup rows are returned.
- The draft replaced `canReacquire` with "always true" and used a Date-returning time double; the
  accepted tests load the real modules.
- No production code changed; this lab is not a correctness certification of the lock system.

## Not executed for this documentation pass

`npm test` (four Vitest files), `next build`, the UI, and every finding in 06.

## How to reproduce

From the repo root, on a Node version whose `node:module` exports `stripTypeScriptTypes`, run the
command above. **Check:** six passing tests; an `Unstubbed external dependency` error means
`lockService.ts` gained an import the fixture does not stub.
