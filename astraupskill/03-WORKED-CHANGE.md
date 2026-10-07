# Worked runtime lab

## Why a lab and not a fix

The review found the service's main paths coherent: refusals happen before writes, accepted
mutations increment the version and audit, and the two kinds of "busy" are distinct. The existing
Vitest files cover pieces (see 04) but nothing ran the whole service contract without the Vitest
toolchain. The staged change adds `tests/runtime-lock-service-lab.test.mjs` and the shared loader;
no file under `src/` changed.

## The fixture

`tests/runtime-lock-service-lab.test.mjs:9-17`:

- `repo.getById` and `repo.getByScopeKey` both return the single fixture `lock`.
- `repo.expireLocks` returns `[]` — no cleanup audits in any case.
- `repo.save` records the value and returns it.
- `repo.acquireOptimistically` always returns `{ ok: false, reason: "VERSION_CONFLICT" }`;
  `acquirePessimistically` returns `{ ok: false, reason: "LOCKED" }`.
- The two repository modules are stubbed as empty classes so their imports load; the real
  instances are passed to the `LockService` constructor (line 16), which accepts them as
  parameters (`src/services/lockService.ts:27-30`).
- The audit repository is `{ create: event => audits.push(event) }`.

`session(userId)` (line 7) builds an OPERATOR session; case 6 sets `role = "ADMIN"` on one.

## Case by case

| # | Lines | Input | Source path | Assertions |
| --- | --- | --- | --- | --- |
| 1 | 19-23 | ACTIVE lock owned by `owner`, release by `other` | `lockService.ts:197-206` | `LOCK_NOT_OWNER`; no save; no audit |
| 2 | 25-29 | same lock, release by `owner` | `:208-235` | ok; saved state RELEASED, version 2; audit `LOCK_RELEASED` |
| 3 | 31-35 | EXPIRED lock, renew by owner | `:150-158` | `LOCK_EXPIRED`; no save |
| 4 | 37-41 | RELEASED lock, OPTIMISTIC acquire by `other` | `:47` passes, `:54` returns conflict, `:75-105` | `LOCK_VERSION_CONFLICT`; saved `contentionCount` 1; audit `LOCK_CONFLICT` |
| 5 | 43-47 | ACTIVE lock, OPTIMISTIC acquire by `other` | `:47-49`, `:256-269` | `LOCK_HELD`, `retryAfterMs` 500, `fallbackAction` QUEUE; no save; no audit |
| 6 | 48-55 | ACTIVE lock; ADMIN release, then owner renew on a fresh fixture | `:195-235`, `:160-175` | release ok, audit `adminOverride: true`, actor `admin`; renew ok, ISO `leaseExpiresAt`, version 2, audit `LOCK_RENEWED` |

Cases 4 and 5 are the lesson's centre: same request, different stored state, different boundary.
Case 5 never reaches the repository mock — if it did, the mock would have answered
`VERSION_CONFLICT` and the assertion on `LOCK_HELD` would fail.

## What the draft got wrong

The first version stubbed `canReacquire` to always return true and supplied a time helper that
returned a `Date`. With the first stub, case 5 would have shown a version conflict for an ACTIVE
lock — the opposite of the real policy. With the second, case 6's `typeof leaseExpiresAt ===
"string"` check would have been testing the double. The accepted lab stubs neither
(`src/services/lockStateMachine.ts` and `src/lib/utils/time.ts` load from source).

## Exercise

**Goal:** prove the real state machine is loaded.
**Check:** list the stub keys at `tests/runtime-lock-service-lab.test.mjs:12-15` and confirm that
`@/services/lockStateMachine`, `@/lib/utils/time` and `@/domain/locks/types` are not among them.
