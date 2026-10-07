# Separate solutions and review rubric

## Answers

**Level 1.** `LOCK_HELD`, `retryAfterMs: 500`, `fallbackAction: "QUEUE"`
(`lockService.ts:256-269`). Repository calls: `expireLocks`, `getByScopeKey` — no acquisition,
save or audit when expiry returns no rows. No contention metric because the request never reached
storage; it was refused by `canReacquire` at line 47 (lab case 5).

**Level 2.** Saved RELEASED, version 2, `lastReleasedAt` set; audit `LOCK_RELEASED` by the owner
with `{ reason, adminOverride: false }` (lines 218-235). EXPIRED: `LOCK_EXPIRED`, no save
(lines 208-216).

**Level 3.** `expireLocks`, `getByScopeKey`, `acquireOptimistically` -> conflict, `getByScopeKey`
again, save with `contentionCount + 1`, audit `LOCK_CONFLICT` with `{ scopeKey, reason }`; response
`LOCK_VERSION_CONFLICT`, 250 ms (lines 75-105). Level 1 had none of those writes.

**Level 4.** Release audit metadata `{ reason, adminOverride: true }`, actor = the admin. Renewal
succeeds too (line 139 allows ADMIN), but its audit metadata is only `{ leaseExpiresAt }` — there
is no override marker. An ADMIN cannot release an EXPIRED lock: the override bypasses ownership,
not `canRelease` (line 208).

**Level 5.** `LOCK_EXPIRED` (cleanup, actor = the expired lock's owner) is written first, then the
renewal's own result. In a real store the cleanup is independent work on possibly other rows;
making it atomic with the request is not required, but the request must observe the cleanup's
effect on its own row — which it does here because both run in one synchronous sequence. A
provider-backed test should assert both audits and their order.

**Level 6.** `LOCK_NOT_OWNER` — ownership (line 139) is checked before eligibility (line 150).

**Level 7.** `user_ops_olivia`, an OPERATOR (`session.ts:16`, `:28`;
`src/lib/db/mockData.ts:26-32`), with `locks:read`, `locks:write` and `locks:simulate`. The safer
default is to throw `AuthenticationError` when the header is absent.

**Level 8.** Each acquisition reads the version outside the serialized section (line 45), then
queues on the scope chain. The first runs, sees no row (or a non-ACTIVE one), and wins. The second
then runs; if a row existed at read time its expected version is now stale -> `VERSION_CONFLICT`;
if no row existed it passed expected version 0, the row exists now with version 1 ->
`VERSION_CONFLICT` as well (the version check at `lockRepository.ts:58` precedes the ACTIVE check).
Either way the loser records contention.

## Senior-review findings

Found by reading; none executed.

1. **Fail-open identity.** No header -> OPERATOR with write access (`src/lib/auth/session.ts:16`,
   `:28`). Any header naming a seeded user is accepted without proof.
2. **`locks:force_release` is dead.** Defined for ADMIN (`src/lib/auth/permissions.ts:15`) but the
   override checks `session.user.role === "ADMIN"` directly (`lockService.ts:139`, `:195`). Adding a
   new privileged role would silently not get the override.
3. **Unaudited admin renewal.** ADMIN may renew any lock (line 139) without an `adminOverride`
   marker in the audit (lines 167-175).
4. **Renew/release are not serialized.** They read and `save` without `mutateScope`
   (lines 127-165, 183-224). Safe in this synchronous mock; with a real store a release could
   overwrite an acquisition that committed between read and write. Use a version predicate.
5. **Reads write.** `listLocks` runs expiry (line 34), so `GET /api/locks` mutates state and writes
   audits.
6. **`ownerDisplayName` carries a user id.** `LOCK_NOT_OWNER` and `LOCK_HELD` put
   `lock.ownerUserId` into a field named `ownerDisplayName` (lines 145, 203, 266).
7. **Simulation impersonates.** `SimulationService.run` acquires and releases as the seeded
   operators, not as the caller (`src/services/simulationService.ts:31-35`, `:42-52`), on whatever
   scope the caller names — including real scope keys if they are free.
8. **Audit with `lockId: "unknown"`.** If the contention re-read finds no row, the audit uses the
   literal `"unknown"` (line 86), which would violate the foreign key in the Prisma schema
   (`prisma/schema.prisma:88`).

## Review rubric

Credit a submission that distinguishes ACTIVE policy refusal from a repository race, cites the
exact service lines, and states the adapter limits. Reject a test that calls only `canReacquire`,
copies the service algorithm, or stubs the state machine. The six lab cases earn service-contract
credit, not distributed-lock credit. Ask for a real-repository test before accepting claims about
version atomicity, rollback, or cross-process ownership. A new fallback action touches the Zod enum
(`src/lib/validation/lockSchemas.ts:24`), the domain type (`src/domain/locks/types.ts:22`), the
response shape and the clients — review all four.
