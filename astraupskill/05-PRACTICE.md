# Graduated practice

Answers in 06. Keep `src/services/lockService.ts` and `src/services/lockStateMachine.ts` open.

**Level 1 — policy refusal.**
**Goal:** predict a refusal that never touches storage.
An ACTIVE lock is requested by another user with `fallbackAction: QUEUE`.
**Check:** response code, `retryAfterMs`, `fallbackAction`, and the list of repository calls
(state why no contention metric is written).

**Level 2 — owner release.**
**Goal:** predict an accepted mutation.
An owner releases an ACTIVE lock at version 1.
**Check:** resulting state, version, audit event type, actor and metadata keys; then the result if
the lock had been EXPIRED instead.

**Level 3 — storage race.**
**Goal:** list every write on the contention path.
A RELEASED lock is requested in OPTIMISTIC mode and the repository returns `VERSION_CONFLICT`.
**Check:** every save and audit in order, and how the response differs from Level 1.

**Level 4 — admin override.**
**Goal:** separate authorization override from eligibility.
An ADMIN with a different user id releases the lock, then renews a different user's ACTIVE lock.
**Check:** release audit metadata; renewal audit metadata; whether an ADMIN can release an EXPIRED
lock.

**Level 5 — expiry first.**
**Goal:** see cleanup as part of every request.
Change the fixture's `expireLocks` to return one expired lock, then call `renewLock`.
**Check:** the audit list in order, and a decision (with reason) on whether cleanup and the
requested mutation should be one atomic unit in a real store.

**Level 6 — ordering of checks.**
**Goal:** know which refusal wins.
A non-owner OPERATOR renews an EXPIRED lock.
**Check:** the code returned and the line that decides it.

**Level 7 — identity.**
**Goal:** review the session boundary.
Read `src/lib/auth/session.ts:16-40`.
**Check:** what identity a request with no `x-demo-user-id` header gets, what it may do, and what
the safer default is.

**Level 8 — real concurrency.**
**Goal:** reason about `runSerialized`.
Two OPTIMISTIC acquisitions for the same free scope start in the same tick.
**Check:** describe the order in which they enter `mockStore.ts:64-84`, what each repository call
sees, and which codes come back.

Attempt each prediction before opening the solutions.
