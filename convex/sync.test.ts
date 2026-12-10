/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function fixture() {
  const backend = convexTest(schema, modules);
  const records = await backend.run(async (ctx) => {
    const userA = await ctx.db.insert("users", { email: "a@example.com" });
    const userB = await ctx.db.insert("users", { email: "b@example.com" });
    const sessionA = await ctx.db.insert("authSessions", { userId: userA, expirationTime: Date.now() + 60_000 });
    const sessionB = await ctx.db.insert("authSessions", { userId: userB, expirationTime: Date.now() + 60_000 });
    return { userA, userB, sessionA, sessionB };
  });
  const identity = (userId: string, sessionId: string) => backend.withIdentity({
    subject: `${userId}|${sessionId}`,
    issuer: "https://test.convex.site",
    tokenIdentifier: `https://test.convex.site|${userId}|${sessionId}`,
  });
  return { backend, ...records, identity };
}

describe("account-owned sync records", () => {
  it("rejects unauthenticated status and writes", async () => {
    const backend = convexTest(schema, modules);
    const expectedOwnerId = await backend.run((ctx) => ctx.db.insert("users", {}));
    await expect(backend.mutation(api.sync.status, { expectedOwnerId })).rejects.toThrow("Authentication required");
    await expect(backend.mutation(api.sync.applyOperation, {
      expectedOwnerId,
      operationId: "op", recordId: "mous9iti_tasks", value: "[]", baseRevision: 0,
    })).rejects.toThrow("Authentication required");
  });

  it("rejects sync reads and writes for an expired authenticated session", async () => {
    const data = await fixture();
    await data.backend.run((ctx) => ctx.db.patch("authSessions", data.sessionA, {
      expirationTime: Date.now() - 1,
    }));
    const accountA = data.identity(data.userA, data.sessionA);
    await expect(accountA.mutation(api.sync.page, {
      expectedOwnerId: data.userA,
      afterSequence: 0,
    })).rejects.toThrow("Session is no longer available");
    await expect(accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "expired-write",
      recordId: "mous9iti_tasks",
      value: "[]",
      baseRevision: 0,
    })).rejects.toThrow("Session is no longer available");
  });

  it("isolates status and records by verified owner, ignoring client-supplied owners", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    const accountB = data.identity(data.userB, data.sessionB);
    await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "a-task", recordId: "mous9iti_tasks", value: '[{"id":"a"}]', baseRevision: 0,
    });
    expect(await accountB.mutation(api.sync.status, { expectedOwnerId: data.userB })).toEqual({ configured: true, hasRecords: false, hasMore: false, hasConflicts: false });
    await accountB.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userB,
      operationId: "b-task", recordId: "mous9iti_tasks", value: '[{"id":"b"}]', baseRevision: 0,
    });
    const pageA = await accountA.mutation(api.sync.page, { expectedOwnerId: data.userA, afterSequence: 0 });
    const pageB = await accountB.mutation(api.sync.page, { expectedOwnerId: data.userB, afterSequence: 0 });
    expect(pageA.records[0].value).toBe('[{"id":"a"}]');
    expect(pageB.records[0].value).toBe('[{"id":"b"}]');
    await expect(accountA.mutation(api.sync.applyOperation, {
      operationId: "forged", recordId: "mous9iti_tasks", value: "[]", baseRevision: 1,
      expectedOwnerId: data.userB,
    } as never)).rejects.toThrow();
  });

  it("treats retries as idempotent and does not replay an old payload", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    const operation = { expectedOwnerId: data.userA, operationId: "retry-me", recordId: "Mousi9ti_settings_v1" as const, value: '{"theme":"dark"}', baseRevision: 0 };
    expect(await accountA.mutation(api.sync.applyOperation, operation))
      .toEqual({ revision: 1, conflict: false, duplicate: false });
    await accountA.mutation(api.sync.applyOperation, {
      ...operation, value: '{"theme":"light"}', baseRevision: 0,
    });
    expect(await accountA.mutation(api.sync.page, { expectedOwnerId: data.userA, afterSequence: 0 })).toMatchObject({
      records: [{ value: '{"theme":"dark"}', revision: 1, sequence: 1 }],
    });
  });

  it("applies accepted-write last-write-wins while retaining overwritten versions", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "first", recordId: "mous9iti_tasks", value: '[{"id":"first"}]', baseRevision: 0,
    });
    expect(await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "second", recordId: "mous9iti_tasks", value: '[{"id":"second"}]', baseRevision: 0,
    })).toEqual({ revision: 2, conflict: true, duplicate: false });
    expect(await accountA.mutation(api.sync.page, { expectedOwnerId: data.userA, afterSequence: 0 })).toMatchObject({
      records: [{ value: '[{"id":"second"}]', revision: 2, sequence: 2 }],
    });
    expect(await accountA.mutation(api.sync.conflicts, { expectedOwnerId: data.userA })).toMatchObject({
      records: [{ value: '[{"id":"first"}]', revision: 1 }],
    });
  });

  it("retains deletion tombstones and acknowledges delete retries", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "create", recordId: "mous9iti_tasks", value: "[]", baseRevision: 0,
    });
    const deletion = { expectedOwnerId: data.userA, operationId: "delete", recordId: "mous9iti_tasks" as const, value: null, baseRevision: 1 };
    expect(await accountA.mutation(api.sync.applyOperation, deletion))
      .toEqual({ revision: 2, conflict: false, duplicate: false });
    expect(await accountA.mutation(api.sync.applyOperation, deletion))
      .toEqual({ revision: 2, conflict: false, duplicate: true });
    expect(await accountA.mutation(api.sync.page, { expectedOwnerId: data.userA, afterSequence: 0 })).toMatchObject({
      records: [{ deleted: true, value: null, revision: 2, sequence: 2 }],
    });
    expect(await accountA.mutation(api.sync.conflicts, { expectedOwnerId: data.userA })).toMatchObject({
      records: [{ deleted: false, value: "[]" }],
    });
  });

  it("does not resurrect a tombstone from a stale offline write", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "create-before-delete",
      recordId: "mous9iti_tasks",
      value: "[]",
      baseRevision: 0,
    });
    await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "delete-record",
      recordId: "mous9iti_tasks",
      value: null,
      baseRevision: 1,
    });
    expect(await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "stale-offline-edit",
      recordId: "mous9iti_tasks",
      value: '[{"id":"stale"}]',
      baseRevision: 1,
    })).toEqual({ revision: 2, conflict: true, duplicate: false });
    expect((await accountA.mutation(api.sync.page, {
      expectedOwnerId: data.userA,
      afterSequence: 0,
    })).records[0]).toMatchObject({ deleted: true, value: null, revision: 2 });
    const archived = (await accountA.mutation(api.sync.conflicts, { expectedOwnerId: data.userA })).records
      .find((record) => record.operationId === "stale-offline-edit");
    expect(archived).toMatchObject({ value: '[{"id":"stale"}]', deleted: false });
  });

  it("restores an archived version only for its owner and archives the displaced version", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    const accountB = data.identity(data.userB, data.sessionB);
    await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "before", recordId: "Mousi9ti_settings_v1", value: '{"theme":"dark"}', baseRevision: 0,
    });
    await accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "after", recordId: "Mousi9ti_settings_v1", value: '{"theme":"light"}', baseRevision: 0,
    });
    const conflict = (await accountA.mutation(api.sync.conflicts, { expectedOwnerId: data.userA })).records[0];
    await expect(accountB.mutation(api.sync.restoreConflict, {
      expectedOwnerId: data.userB, conflictId: conflict.id, operationId: "forged-restore",
    })).rejects.toThrow("Archived version is unavailable");

    const restored = await accountA.mutation(api.sync.restoreConflict, {
      expectedOwnerId: data.userA, conflictId: conflict.id, operationId: "restore-dark",
    });
    expect(restored).toMatchObject({
      value: '{"theme":"dark"}', deleted: false, revision: 3,
    });
    await accountA.mutation(api.sync.restoreConflict, {
      expectedOwnerId: data.userA, conflictId: conflict.id, operationId: "restore-dark",
    });
    expect((await accountA.mutation(api.sync.page, { expectedOwnerId: data.userA, afterSequence: 0 })).records[0].revision).toBe(3);
    expect((await accountA.mutation(api.sync.conflicts, { expectedOwnerId: data.userA })).records.length).toBe(2);
  });

  it("bounds pages and rejects payloads above the document-safe limit", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    await expect(accountA.mutation(api.sync.applyOperation, {
      expectedOwnerId: data.userA,
      operationId: "too-large", recordId: "mous9iti_tasks", value: "x".repeat(700_001), baseRevision: 0,
    })).rejects.toThrow("too large to sync");
    expect(await accountA.mutation(api.sync.page, { expectedOwnerId: data.userA, afterSequence: 0 })).toEqual({
      records: [], nextSequence: 0, hasMore: false,
    });
  });

  it("enforces separate per-account read and write request limits", async () => {
    const data = await fixture();
    const accountA = data.identity(data.userA, data.sessionA);
    const windowStartedAt = Math.floor(Date.now() / 60_000) * 60_000;
    await data.backend.run(async (ctx) => {
      await ctx.db.insert("syncRateLimits", {
        ownerId: data.userA,
        kind: "read",
        windowStartedAt,
        count: 90,
      });
    });

    await expect(
      accountA.mutation(api.sync.page, { expectedOwnerId: data.userA, afterSequence: 0 }),
    ).rejects.toThrow("SYNC_RATE_LIMIT");
    await expect(
      accountA.mutation(api.sync.applyOperation, {
        expectedOwnerId: data.userA,
        operationId: "write-allowed",
        recordId: "mous9iti_tasks",
        value: "[]",
        baseRevision: 0,
      }),
    ).resolves.toMatchObject({ revision: 1 });

    await data.backend.run(async (ctx) => {
      const writeLimit = await ctx.db
        .query("syncRateLimits")
        .withIndex("by_ownerId_and_kind", (q) =>
          q.eq("ownerId", data.userA).eq("kind", "write"),
        )
        .unique();
      if (!writeLimit) throw new Error("Expected write rate-limit state");
      await ctx.db.patch("syncRateLimits", writeLimit._id, { count: 40 });
    });
    await expect(
      accountA.mutation(api.sync.applyOperation, {
        expectedOwnerId: data.userA,
        operationId: "write-blocked",
        recordId: "mous9iti_tasks",
        value: "updated",
        baseRevision: 1,
      }),
    ).rejects.toThrow("SYNC_RATE_LIMIT");
  });
});