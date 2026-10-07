# Concepts: policy gates and persistence races

## 1. Two boundaries, two failures

A lock request crosses two correctness boundaries.

1. **Policy.** `canReacquire` (`src/services/lockStateMachine.ts:23-25`) decides on the record the
   service read. An ACTIVE lock is held -> `LOCK_HELD` before any repository mutation
   (`src/services/lockService.ts:47-49`).
2. **Storage.** The repository re-reads inside a serialized section and applies its own rule
   (`src/repositories/lockRepository.ts:54-67`). It can still say `VERSION_CONFLICT` after policy
   said yes, because another acquisition committed in between.

Collapsing the two loses information. Policy refusal means "someone holds this; retry in ~500 ms or
use your fallback". Storage contention means "you raced and lost; re-read and retry in ~250 ms",
and it is the only case that increments `contentionCount` and writes `LOCK_CONFLICT`
(`lockService.ts:75-95`).

## 2. Serialization per scope key

`MockStore.runSerialized` (`src/lib/db/mockStore.ts:64-84`) is a promise chain per scope key: each
operation awaits the previous tail, runs, then releases its gate. That is the mock's stand-in for a
row lock or a compare-and-set `UPDATE ... WHERE version = ?`. Only `acquireOptimistically` and
`acquirePessimistically` use it. Renew, release, expiry and the contention-metric update call
`save` directly. In this single-process mock those paths contain no `await` between read and save,
so they still cannot interleave; with a real database they would need the same version predicate.

## 3. Versions

Every accepted mutation increments `version`: acquire (`lockRepository.ts:118`), renew
(`lockService.ts:163`), release (`:221`), expiry (`lockRepository.ts:92`). The contention-metric
save (`lockService.ts:80-82`) does **not** increment it. Optimistic acquisition compares the version
the service read at line 45 with the stored version inside the serialized section.

## 4. Leases and expiry

A lease is `now + leaseDurationSeconds` (5-300, `src/lib/validation/lockSchemas.ts:23`). Nothing
expires on a timer: every public operation, including the dashboard read, calls
`expireActiveLocks` first (`lockService.ts:34`, `:42`, `:126`, `:182`), which turns lapsed ACTIVE
rows into EXPIRED and audits each one as its owner. Consequences:

- An owner who renews one second late gets `LOCK_EXPIRED` — expiry ran first.
- An EXPIRED lock is reacquirable by anyone (`canReacquire` is true for any non-ACTIVE state).
- A read request can produce audit rows.

## 5. Ownership and the admin override

Renew and release both allow the owner or any ADMIN (`lockService.ts:139`, `:195-197`). Only release
records the override in its audit metadata (`adminOverride`, line 233); an ADMIN renewing someone
else's lease leaves no such marker. The `locks:force_release` permission exists
(`src/lib/auth/permissions.ts:15`) but nothing checks it — the override is a role-name comparison.

## 6. What the lab can and cannot show

The lab supplies a repository whose `getById`/`getByScopeKey` return a fixed record and whose
`acquireOptimistically` always reports `VERSION_CONFLICT` (`tests/runtime-lock-service-lab.test.mjs:11`).
It therefore proves the service's ordering and response contract for those inputs. It cannot show
that `runSerialized` actually serializes, that two real acquirers produce exactly one winner, or
what a durable store would do on a failed audit.

## Exercise

**Goal:** separate the retry hints.
**Check:** for an ACTIVE lock and for a RELEASED lock whose version changes under you, write the
response code, `retryAfterMs`, whether `contentionCount` changes, and whether an audit is written
(ACTIVE: `LOCK_HELD`, 500, no, no; raced: `LOCK_VERSION_CONFLICT`, 250, yes, yes).
