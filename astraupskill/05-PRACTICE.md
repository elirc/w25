# Graduated practice

**Level 1:** An ACTIVE lock is requested by another user with `fallbackAction: QUEUE`. Predict the response code, retry delay, and repository calls. Explain why no contention metric is written.

**Level 2:** An owner releases an ACTIVE lock at version 1. Predict state, version, audit event, actor, and reason metadata. Then identify the result if the lock was EXPIRED instead.

**Level 3:** A RELEASED lock is requested in OPTIMISTIC mode and the repository returns `VERSION_CONFLICT`. List every write and audit operation, then contrast its response code with `LOCK_HELD`.

**Level 4:** Change the session role to ADMIN and user id to a different user. Predict the release audit metadata. Explain why this is a deliberate override rather than a bypass of state eligibility.

**Level 5:** Modify the expiry adapter to return one expired lock before renewal. Predict the extra `LOCK_EXPIRED` audit and decide whether a real implementation should make cleanup and the requested mutation atomic. Write one provider-backed check for that decision. Attempt each prediction before opening the solutions.