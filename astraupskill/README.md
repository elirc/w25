# W25 lock state machine course

w25 (`package.json:2`, `lock-orchestrator-lab`) is a Next.js 15 app that models distributed-lock
leases in memory: actors acquire, renew and release locks on a scope key (`JOB:...`,
`RESOURCE:...`, `USER:...`), leases expire, contention is counted, and every accepted change is
audited. Persistence is an in-process `MockStore` (`src/lib/db/mockStore.ts:15-105`); the Prisma
schema (`prisma/schema.prisma:53-91`) describes what a real database would hold but nothing calls
Prisma.

## What this course teaches

The lifecycle lives in [lockService.ts](../src/services/lockService.ts) and the eligibility rules
in [lockStateMachine.ts](../src/services/lockStateMachine.ts) (three one-line functions,
lines 14-25). Every public operation first expires stale ACTIVE leases, then checks the record,
the caller, and eligibility, then writes and audits.

The central distinction is between two kinds of "busy":

- **Policy refusal** — the state machine says no before storage is touched (`LOCK_HELD` from
  `canReacquire`, `LOCK_EXPIRED`, `LOCK_NOT_OWNER`).
- **Storage contention** — the request was eligible, but the repository's serialized
  compare-and-set lost (`VERSION_CONFLICT` -> `LOCK_VERSION_CONFLICT`).

They carry different retry hints (500 ms vs 250 ms, `lockService.ts:264` and `:102`) and only the
second increments the contention metric and writes a `LOCK_CONFLICT` audit.

## The lab

No production code was changed. The improvement is an executable lab,
[runtime-lock-service-lab.test.mjs](../tests/runtime-lock-service-lab.test.mjs), that loads the
real `LockService`, state machine, scope-key helper and time helper through
`tests/helpers/load-typescript.mjs` and stubs only the two repositories. Six cases: non-owner
release, owner release, expired renewal, eligible reacquire losing a version race, active lock
refused before storage, and admin release plus owner renewal.

A first draft replaced `canReacquire` with "always true" and used a Date-returning time double;
both would have taught behaviour the code does not have. The accepted lab uses the real modules.

## Chapters

1. [01-CODEBASE-MAP](01-CODEBASE-MAP.md) — every operation, hop by hop.
2. [02-CONCEPTS](02-CONCEPTS.md) — policy gate vs storage race, leases, serialization.
3. [03-WORKED-CHANGE](03-WORKED-CHANGE.md) — the lab, case by case.
4. [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) — the lab plus the four Vitest files.
5. [05-PRACTICE](05-PRACTICE.md) then [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md).
6. [07-TRACE-LAB](07-TRACE-LAB.md).
7. [VERIFICATION](VERIFICATION.md).

## Limits up front

The fixture's `expireLocks` returns `[]`, so "zero audits" in the lab only holds when no stale row
is cleaned up. The lab proves service ordering and response contracts, not database
compare-and-set, rollback, or multiple processes. 06 lists issues found while reading, including a
request with no identity header being treated as an OPERATOR (`src/lib/auth/session.ts:16`, `:28`).
