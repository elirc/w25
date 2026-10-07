# Testing and debugging

## The runtime lab

Run from the project root:

```
node --experimental-vm-modules --test tests/runtime-lock-service-lab.test.mjs
```

It needs no installed packages (the loader allows only `node:crypto`, `node:util`, `node:buffer`
as real imports). Test names are a trace index; 03 maps each to source lines.

## The Vitest suite (`npm test`, `package.json:10`)

| File | Single test |
| --- | --- |
| `src/services/__tests__/lockStateTransitions.test.ts:11` | rejects renewing a lock after it has already been released |
| `src/services/__tests__/lockOwnershipIsolation.test.ts:11` | blocks one operator from releasing another operator's active lock |
| `src/lib/validation/__tests__/lockSchemas.test.ts:5` | `acquireLockSchema` rejects lease durations that are too short |
| `src/app/api/simulations/__tests__/route.test.ts:5` | rejects a VIEWER who tries to run the simulator |

These were not executed for this documentation pass. Together with the lab they cover one test per
concern; there is no Vitest test for acquisition at all.

## Classify the response first

| Code | Boundary | First place to look |
| --- | --- | --- |
| `LOCK_NOT_FOUND` | read | the id; expiry does not delete rows |
| `LOCK_NOT_OWNER` | authorization | `lockService.ts:139` / `:197`; is the caller the owner or ADMIN? |
| `LOCK_EXPIRED` | lifecycle | did `expireActiveLocks` just flip it? compare `leaseExpiresAt` with now |
| `INVALID_TRANSITION` | lifecycle | renewing or releasing a RELEASED/STALE lock |
| `LOCK_HELD` | policy or storage | 500 ms; came from `canReacquire` (no audit) or the repository (audit `LOCK_CONFLICT` with `reason: "LOCK_HELD"`) |
| `LOCK_VERSION_CONFLICT` | storage | 250 ms; contention audit present |
| 401 `Unknown demo actor` | session | the `x-demo-user-id` header value (`src/lib/auth/session.ts:28-34`) |
| 403 `Role X cannot perform` | permission | `src/lib/auth/permissions.ts:14-18` |

## Debugging hints tied to the code

- An ACTIVE fixture showing contention saves means `canReacquire` was bypassed or stubbed — check
  that the branch at `lockService.ts:47` still runs first.
- An owner release without version 2 means the mutation object or the fixture's `save` changed.
- An admin release audit without `adminOverride` means the flag is no longer derived from
  `session.user.role` (line 195).
- Unexpected `LOCK_EXPIRED` audits on a dashboard refresh are normal: `listLocks` runs expiry
  (line 34).

## Blind spots

- No test runs `MockStore.runSerialized` with two overlapping acquisitions and asserts one winner.
- No test covers expiry producing audits before the requested action (the lab's `expireLocks`
  returns `[]`).
- No test covers ADMIN renewing someone else's lease, or the default-actor fallback.
- No route-level test for locks, renew or release.

## Exercise

**Goal:** design the missing concurrency test.
**Check:** a sketch that creates one real `LockService` over the real store, calls `acquireLock`
twice concurrently in OPTIMISTIC mode on the same free scope, and asserts exactly one `ok: true`
and one failure — plus a statement of which failure code you expect (with no ACTIVE row at read
time, the second call's repository sees an ACTIVE row and returns `LOCK_HELD`, unless its version
read is already stale, in which case `VERSION_CONFLICT`).
