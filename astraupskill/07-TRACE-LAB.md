# Trace lab

| Scenario | Existing state | Policy branch | Repository writes | Audit/result |
|---|---|---|---|---|
| Other user release | ACTIVE, owner differs | `canRelease`/owner refusal | none | LOCK_NOT_OWNER |
| Owner release | ACTIVE, owner matches | eligible | save version 2 | LOCK_RELEASED, ok |
| Expired renewal | EXPIRED | `canRenew` refusal | none | LOCK_EXPIRED |
| Eligible conflict | RELEASED | `canReacquire` true | contention save | LOCK_CONFLICT and VERSION_CONFLICT |
| Active acquire | ACTIVE | `canReacquire` false | none | LOCK_HELD |
| Admin release | ACTIVE, role ADMIN | override plus eligibility | save version 2 | adminOverride audit |

The fourth and fifth rows are the key trace contrast. Both can feel like busy but one is decided before repository acquisition and the other is discovered after an eligible request reaches storage. The current fixture's expiry adapter returns no rows, so the table omits cleanup audit events. Run [the lab](../tests/runtime-lock-service-lab.test.mjs), then add a call log around `expireLocks` to see that every public operation starts with expiry cleanup. For production, add database-level traces showing version predicates and transaction boundaries. A service trace proves response and call ordering; it cannot prove a fake repository would behave like a real concurrent database.