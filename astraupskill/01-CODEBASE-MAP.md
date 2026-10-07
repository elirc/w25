# Codebase map

## 1. Request entry

Every route calls `createRouteContext(request, permission)` first
(`src/lib/http/routeContext.ts:20-29`): `resolveSession` picks the actor from `x-demo-user-id`
(default `user_ops_olivia`, `src/lib/auth/session.ts:16`, `:28`), loads the user from the store,
and derives permissions from the role (`src/lib/auth/permissions.ts:14-18`). Only then is the body
parsed with Zod. A `LockActionResponse` failure is mapped to HTTP by `statusForLockFailure`
(`src/lib/http/lockApiResponse.ts:14-29`): 404 not found, 403 not owner, 409 for held / expired /
version conflict / invalid transition / not active.

| Route | Permission | Service call |
| --- | --- | --- |
| `GET /api/locks` (`src/app/api/locks/route.ts:18-31`) | `locks:read` | `DashboardService.getDashboard` |
| `POST /api/locks` (`route.ts:33-48`) | `locks:write` | `LockService.acquireLock`, 201 on success |
| `POST /api/locks/[id]/renew` (`src/app/api/locks/[lockId]/renew/route.ts:17-36`) | `locks:write` | `renewLock` |
| `POST /api/locks/[id]/release` (`src/app/api/locks/[lockId]/release/route.ts:17-36`) | `locks:write` | `releaseLock` |
| `POST /api/simulations` (`src/app/api/simulations/route.ts:16-26`) | `locks:simulate` | `SimulationService.run` |
| `GET /api/session` (`src/app/api/session/route.ts:15-24`) | none | returns session + all users |

## 2. Acquire (`src/services/lockService.ts:40-122`)

1. `expireActiveLocks(now)` (line 42) — any ACTIVE lock past its lease becomes EXPIRED with
   version + 1 (`src/repositories/lockRepository.ts:84-100`) and gets a `LOCK_EXPIRED` audit
   attributed to its owner (`lockService.ts:240-254`).
2. Read by scope key (`lockService.ts:44-45`).
3. `canReacquire(existing)` — true when there is no row or the row is not ACTIVE
   (`lockStateMachine.ts:23-25`). False -> `conflictResponse`: `LOCK_HELD`, `retryAfterMs: 500`,
   the caller's `fallbackAction` echoed back, no write, no audit (lines 47-49, 256-269).
4. Mode branch (lines 52-73). OPTIMISTIC passes the version it just read; PESSIMISTIC passes none.
   Both run inside `mutateScope`, which chains operations per scope key through
   `MockStore.runSerialized` (`src/lib/db/mockStore.ts:64-84`). Inside, optimistic returns
   `VERSION_CONFLICT` if the stored version moved (`lockRepository.ts:58-60`) and both return
   `LOCK_HELD` if the row is ACTIVE (lines 62-64, 76-78).
5. On failure (lines 75-107): re-read, `contentionCount += 1`, save, audit `LOCK_CONFLICT`, then
   `LOCK_VERSION_CONFLICT` (250 ms) or `LOCK_HELD` (500 ms).
6. On success: `upsertAcquiredLock` (`lockRepository.ts:102-128`) reuses the row id, sets ACTIVE,
   a fresh `ownerToken`, `acquisitionCount + 1`, `version + 1`; the service audits
   `LOCK_ACQUIRED` (`lockService.ts:109-121`).

## 3. Renew (`lockService.ts:124-178`) and release (`:180-238`)

Same shape for both: expire, `getById`, 404 if missing, owner check, eligibility, save with
`version + 1`, audit.

| Step | Renew | Release |
| --- | --- | --- |
| Owner check | `ownerUserId !== user.id && role !== "ADMIN"` -> `LOCK_NOT_OWNER` (139-148) | same rule, via `isAdminOverride` (195-206) |
| Eligibility | `canRenew`: ACTIVE only (150-158) | `canRelease`: ACTIVE only (208-216) |
| Refusal code | `LOCK_EXPIRED` if EXPIRED, else `INVALID_TRANSITION` | same |
| Write | new `leaseExpiresAt = now + seconds` (160-165) | state RELEASED, `lastReleasedAt` (218-224) |
| Audit | `LOCK_RENEWED` with the new expiry (167-175) | `LOCK_RELEASED` with `reason` and `adminOverride` (226-235) |

Note the order: ownership is checked **before** eligibility, so a non-owner gets
`LOCK_NOT_OWNER` even for an EXPIRED lock.

## 4. Reads and the simulation

`DashboardService.getDashboard` (`src/services/dashboardService.ts:25-46`) calls
`lockService.listLocks`, which runs expiry first — so a GET can write. `SimulationService.run`
(`src/services/simulationService.ts:30-95`) fires up to 12 staggered acquire/hold/release attempts
(30 ms apart, line 40) as the seeded operators.

## Exercise

**Goal:** locate the single place where two concurrent acquisitions are ordered.
**Check:** name the method and lines (`MockStore.runSerialized`, `mockStore.ts:64-84`) and explain
what `scopeChains` stores (the tail promise of the last queued operation per scope key).
