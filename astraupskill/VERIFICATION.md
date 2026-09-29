# Verification and limits

Executed command from the staged w25 project:

```text
node --experimental-vm-modules --test tests/runtime-lock-service-lab.test.mjs
```

The updated runtime lab passes six cases: non-owner release has no save or audit; owner release writes RELEASED version 2 and audits; expired renewal refuses without mutation; eligible RELEASED reacquire reaches a repository VERSION_CONFLICT and records contention plus conflict audit; ACTIVE acquisition returns LOCK_HELD before repository contention writes; and an ADMIN release plus owner renewal verifies override metadata and an ISO lease expiry. Results are recorded in the root-owned check artifacts and the staged evidence log.

The lab executes the real LockService, state machine, and time helper with explicit in-memory repository and audit doubles. The expiry adapter returns an empty list, so zero-audit claims apply only when no cleanup rows are returned. It does not execute a durable repository, API routes, a database version predicate, transaction rollback, or multiple workers. No production correctness blanket is claimed. Before release, run the project's normal typecheck and provider-backed tests, especially for optimistic contention and cleanup persistence.
## Astra execution evidence

The captured focused production-source suite executed 6 tests: all passed, zero failed and zero skipped. Read the [captured output](evidence/crud-b05-astra-runtime.log) and [exact command and limits](evidence/results.json). Earlier check records remain preserved in the workspace.
