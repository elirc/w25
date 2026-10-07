# Trace lab

## Lab 1 — the six lab cases

| Scenario | Existing state | First deciding check | Repository writes | Audit / result |
|---|---|---|---|---|
| Other user release | ACTIVE, owner differs | owner check, `lockService.ts:197` | none | none / `LOCK_NOT_OWNER` (403) |
| Owner release | ACTIVE, owner matches | `canRelease` passes, `:208` | save RELEASED, version 2 | `LOCK_RELEASED` / ok |
| Expired renewal | EXPIRED, owner | `canRenew` fails, `:150` | none | none / `LOCK_EXPIRED` (409) |
| Eligible conflict | RELEASED | `canReacquire` true, then repository conflict | contention save | `LOCK_CONFLICT` / `LOCK_VERSION_CONFLICT` (409, 250 ms) |
| Active acquire | ACTIVE | `canReacquire` false, `:47` | none | none / `LOCK_HELD` (409, 500 ms) |
| Admin release | ACTIVE, role ADMIN | override at `:195`, then `canRelease` | save RELEASED, version 2 | `LOCK_RELEASED` with `adminOverride: true` |

The fourth and fifth rows are the key contrast: both look "busy" to a client, but one is decided
before storage and the other is discovered by storage. The lab's `expireLocks` returns no rows, so
the table omits cleanup audits; in the running app every row is preceded by `expireActiveLocks`.

## Lab 2 — a live acquire against the seed

The seed has one ACTIVE lock, `JOB:inventory-sync-nightly`, owned by Nina, version 7, lease
45 seconds after the process started (`src/lib/db/mockData.ts:56-77`).

| Time | Request | Expected |
| --- | --- | --- |
| < 45 s after start | Olivia acquires `JOB` / `inventory-sync-nightly` | `LOCK_HELD`, 500 ms; no audit |
| > 45 s | same request, OPTIMISTIC | first `LOCK_EXPIRED` audit (actor Nina, version 8), then acquisition succeeds: version 9, `acquisitionCount` 4, audit `LOCK_ACQUIRED` |
| > 45 s | Nina renews the old lock id | `LOCK_NOT_OWNER` if Olivia now owns it; `LOCK_EXPIRED` if nobody reacquired |

**Check:** explain where the 45-second boundary comes from (`addSeconds(now, 45)` at
`mockData.ts:71`, evaluated when the module loads) and why the version jumps by two.

## Lab 3 — serialization

Add a log line at the start and end of the operation inside `MockStore.runSerialized`
(`src/lib/db/mockStore.ts:64-84`) in a scratch copy, then run the dashboard simulation with
`requestCount: 4`, PESSIMISTIC, `holdDurationMs: 500`. Record the start/end pairs.
**Check:** pairs for the same scope never overlap; requests arriving while a holder sleeps get
`LOCK_HELD` from the repository (so they *do* write a contention audit, unlike Lab 1's policy
refusal, because `canReacquire` passed when they read a RELEASED or EXPIRED row before the holder
acquired — or `LOCK_HELD` from policy, with no audit, if they read the ACTIVE row).

For production, add database-level traces showing the version predicate and transaction boundary.
A service trace proves response and call ordering; it cannot prove a fake repository behaves like a
real concurrent database.
