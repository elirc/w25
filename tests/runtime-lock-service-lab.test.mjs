import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadTypeScript } from "./helpers/load-typescript.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const session = userId => ({ user: { id: userId, serviceName: "svc", displayName: userId, role: "OPERATOR" } });

async function fixture(lock) {
  const saves = [], audits = [];
  const repo = { getById: () => lock, getByScopeKey: () => lock, list: () => [lock], expireLocks: () => [], save: value => { saves.push(value); return value; }, acquireOptimistically: async () => ({ ok: false, reason: "VERSION_CONFLICT" }), acquirePessimistically: async () => ({ ok: false, reason: "LOCKED" }) };
  const service = await loadTypeScript("src/services/lockService.ts", { root, stubs: {
    "@/repositories/lockRepository": { LockRepository: class {} },
    "@/repositories/lockAuditRepository": { LockAuditRepository: class {} },
  }, globals: {} });
  return { service: new service.LockService(repo, { create: event => audits.push(event) }), saves, audits };
}

test("non-owner release refuses without save or audit", async () => {
  const f = await fixture({ id: "l1", ownerUserId: "owner", ownerService: "svc", state: "ACTIVE", version: 1, scopeKey: "JOB:j1" });
  const result = await f.service.releaseLock(session("other"), "l1", { reason: "x" });
  assert.equal(result.failure.code, "LOCK_NOT_OWNER"); assert.equal(f.saves.length, 0); assert.equal(f.audits.length, 0);
});

test("owner release writes a released version and audit", async () => {
  const f = await fixture({ id: "l1", ownerUserId: "owner", ownerService: "svc", state: "ACTIVE", version: 1, scopeKey: "JOB:j1" });
  const result = await f.service.releaseLock(session("owner"), "l1", { reason: "done" });
  assert.equal(result.ok, true); assert.equal(f.saves[0].state, "RELEASED"); assert.equal(f.saves[0].version, 2); assert.equal(f.audits[0].eventType, "LOCK_RELEASED");
});

test("expired renewal refuses without mutating the lock", async () => {
  const f = await fixture({ id: "l1", ownerUserId: "owner", ownerService: "svc", state: "EXPIRED", version: 4, scopeKey: "JOB:j1" });
  const result = await f.service.renewLock(session("owner"), "l1", { leaseDurationSeconds: 30 });
  assert.equal(result.failure.code, "LOCK_EXPIRED"); assert.equal(f.saves.length, 0);
});

test("repository version conflict after eligible reacquire returns retry contract and audit", async () => {
  const f = await fixture({ id: "l1", ownerUserId: "owner", ownerService: "svc", state: "RELEASED", version: 1, scopeKey: "JOB:j1", contentionCount: 0, updatedAt: "" });
  const result = await f.service.acquireLock(session("other"), { scopeType: "JOB", scopeId: "j1", resourceLabel: "Job", mode: "OPTIMISTIC", leaseDurationSeconds: 20, fallbackAction: "QUEUE" });
  assert.equal(result.failure.code, "LOCK_VERSION_CONFLICT"); assert.equal(f.saves[0].contentionCount, 1); assert.equal(f.audits[0].eventType, "LOCK_CONFLICT");
});

test('active lock is refused by actual policy before repository contention writes',async()=>{
 const f=await fixture({id:'l1',ownerUserId:'owner',ownerService:'svc',state:'ACTIVE',version:1,scopeKey:'JOB:j1'});
 const result=await f.service.acquireLock(session('other'),{scopeType:'JOB',scopeId:'j1',resourceLabel:'Job',mode:'OPTIMISTIC',leaseDurationSeconds:20,fallbackAction:'QUEUE'});
 assert.equal(result.failure.code,'LOCK_HELD');assert.equal(result.failure.retryAfterMs,500);assert.equal(result.failure.fallbackAction,'QUEUE');assert.equal(f.saves.length,0);assert.equal(f.audits.length,0);
});
test('admin override releases another owner and real renewal helper returns an ISO timestamp',async()=>{
 const lock={id:'l1',ownerUserId:'owner',ownerService:'svc',state:'ACTIVE',version:1,scopeKey:'JOB:j1'};
 const f=await fixture(lock);const admin=session('admin');admin.user.role='ADMIN';
 assert.equal((await f.service.releaseLock(admin,'l1',{reason:'operator recovery'})).ok,true);
 assert.equal(f.audits[0].metadata.adminOverride,true);assert.equal(f.audits[0].actorUserId,'admin');
 const renew=await fixture(lock);const result=await renew.service.renewLock(session('owner'),'l1',{leaseDurationSeconds:30});
 assert.equal(result.ok,true);assert.equal(typeof result.lock.leaseExpiresAt,'string');assert.ok(Number.isFinite(Date.parse(result.lock.leaseExpiresAt)));assert.equal(result.lock.version,2);assert.equal(renew.audits[0].eventType,'LOCK_RENEWED');
});
