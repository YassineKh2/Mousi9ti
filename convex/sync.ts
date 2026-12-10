import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { enforceSyncRateLimit } from "./lib/rateLimit";
import { requireAccount } from "./lib/requireAccount";

const syncRecordId = v.union(
  v.literal("Mousi9ti_settings_v1"),
  v.literal("Mousi9ti_timer_preferences_v1"),
  v.literal("Mousi9ti_dashboard_layout_v1"),
  v.literal("Mousi9ti_dashboard_layout_v2"),
  v.literal("Mousi9ti_sessions_v1"),
  v.literal("Mousi9ti_streak_v1"),
  v.literal("fretmaster_streak_v1"),
  v.literal("Mousi9ti_task_activities_v1"),
  v.literal("Mousi9ti_practice_activities_v1"),
  v.literal("Mousi9ti_task_time_attributions_v1"),
  v.literal("Mousi9ti_chord_selections_v1"),
  v.literal("Mousi9ti_custom_chords_v1"),
  v.literal("Mousi9ti_saved_progressions"),
  v.literal("mous9iti_tasks"),
  v.literal("mous9iti_weekly_schedule"),
  v.literal("mous9iti_custom_tags"),
);

const syncRecord = v.object({
  recordId: syncRecordId,
  revision: v.number(),
  sequence: v.number(),
  value: v.union(v.string(), v.null()),
  deleted: v.boolean(),
  operationId: v.string(),
  updatedAt: v.number(),
});

export const status = mutation({
  args: { expectedOwnerId: v.id("users") },
  returns: v.object({ configured: v.boolean(), hasRecords: v.boolean(), hasMore: v.boolean(), hasConflicts: v.boolean() }),
  handler: async (ctx, args) => {
    const { ownerId } = await requireAccount(ctx);
    if (ownerId !== args.expectedOwnerId) throw new ConvexError("Account changed; retry with the active account");
    await enforceSyncRateLimit(ctx, ownerId, "read");
    const records = await ctx.db
      .query("syncRecords")
      .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", ownerId))
      .take(101);
    const conflicts = await ctx.db.query("syncConflicts")
      .withIndex("by_ownerId_and_archivedAt", (q) => q.eq("ownerId", ownerId))
      .take(1);
    return { configured: true, hasRecords: records.length > 0, hasMore: records.length > 100, hasConflicts: conflicts.length > 0 };
  },
});

export const preview = mutation({
  args: { expectedOwnerId: v.id("users") },
  returns: v.object({
    collections: v.array(v.object({ recordId: syncRecordId, revision: v.number(), deleted: v.boolean(), bytes: v.number() })),
    hasMore: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { ownerId } = await requireAccount(ctx);
    if (ownerId !== args.expectedOwnerId) throw new ConvexError("Account changed; retry with the active account");
    await enforceSyncRateLimit(ctx, ownerId, "read");
    const records = await ctx.db.query("syncRecords")
      .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", ownerId))
      .take(101);
    return {
      collections: records.slice(0, 100).map((record) => ({
        recordId: record.recordId,
        revision: record.revision,
        deleted: record.deleted,
        bytes: record.value === null ? 0 : new TextEncoder().encode(record.value).byteLength,
      })),
      hasMore: records.length > 100,
    };
  },
});

export const page = mutation({
  args: { expectedOwnerId: v.id("users"), afterSequence: v.number() },
  returns: v.object({ records: v.array(syncRecord), nextSequence: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    const { ownerId } = await requireAccount(ctx);
    if (ownerId !== args.expectedOwnerId) throw new ConvexError("Account changed; retry with the active account");
    await enforceSyncRateLimit(ctx, ownerId, "read");
    const query = ctx.db.query("syncRecords")
      .withIndex("by_ownerId_and_sequence", (q) => q.eq("ownerId", ownerId).gt("sequence", args.afterSequence))
      .order("asc");
    const records = await query.take(101);
    const page = records.slice(0, 100).map(({ recordId, revision, sequence, value, deleted, operationId, updatedAt }) =>
      ({ recordId, revision, sequence, value, deleted, operationId, updatedAt }),
    );
    return {
      records: page,
      nextSequence: page.at(-1)?.sequence ?? args.afterSequence,
      hasMore: records.length > 100,
    };
  },
});

export const conflicts = mutation({
  args: { expectedOwnerId: v.id("users"), recordId: v.optional(syncRecordId) },
  returns: v.object({ records: v.array(v.object({
    id: v.id("syncConflicts"), recordId: syncRecordId, revision: v.number(),
    value: v.union(v.string(), v.null()), deleted: v.boolean(), operationId: v.string(), archivedAt: v.number(),
  })), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    const { ownerId } = await requireAccount(ctx);
    if (ownerId !== args.expectedOwnerId) throw new ConvexError("Account changed; retry with the active account");
    await enforceSyncRateLimit(ctx, ownerId, "read");
    const records = args.recordId
      ? await ctx.db.query("syncConflicts")
        .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", ownerId).eq("recordId", args.recordId!))
        .order("desc").take(101)
      : await ctx.db.query("syncConflicts")
        .withIndex("by_ownerId_and_archivedAt", (q) => q.eq("ownerId", ownerId))
        .order("desc").take(101);
    return {
      records: records.slice(0, 100).map(({ _id, recordId, revision, value, deleted, operationId, archivedAt }) =>
        ({ id: _id, recordId, revision, value, deleted, operationId, archivedAt }),
      ),
      hasMore: records.length > 100,
    };
  },
});

export const applyOperation = mutation({
  args: {
    expectedOwnerId: v.id("users"),
    operationId: v.string(),
    recordId: syncRecordId,
    value: v.union(v.string(), v.null()),
    baseRevision: v.number(),
  },
  returns: v.object({ revision: v.number(), conflict: v.boolean(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const { ownerId } = await requireAccount(ctx);
    if (ownerId !== args.expectedOwnerId) throw new ConvexError("Account changed; retry with the active account");
    await enforceSyncRateLimit(ctx, ownerId, "write");
    if (args.operationId.length < 1 || args.operationId.length > 128) {
      throw new ConvexError("Invalid operation ID");
    }
    if (args.value !== null && new TextEncoder().encode(args.value).byteLength > 700_000) {
      throw new ConvexError("This local collection is too large to sync as one record");
    }

    const receipt = await ctx.db.query("syncOperationReceipts")
      .withIndex("by_ownerId_and_operationId", (q) => q.eq("ownerId", ownerId).eq("operationId", args.operationId))
      .unique();
    if (receipt) {
      if (receipt.recordId !== args.recordId) throw new ConvexError("Operation ID was reused for another record");
      return { revision: receipt.revision, conflict: receipt.conflict, duplicate: true };
    }

    const current = await ctx.db.query("syncRecords")
      .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", ownerId).eq("recordId", args.recordId))
      .unique();
    const workspace = await ctx.db.query("syncWorkspaces")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
      .unique();
    const sequence = (workspace?.sequence ?? 0) + 1;
    if (workspace) await ctx.db.patch("syncWorkspaces", workspace._id, { sequence });
    else await ctx.db.insert("syncWorkspaces", { ownerId, sequence });
    const currentRevision = current?.revision ?? 0;
    const conflict = args.baseRevision !== currentRevision;
    if (current?.deleted && args.value !== null && conflict) {
      await ctx.db.insert("syncConflicts", {
        ownerId,
        recordId: args.recordId,
        revision: current.revision,
        value: args.value,
        deleted: false,
        operationId: args.operationId,
        archivedAt: Date.now(),
      });
      await ctx.db.insert("syncOperationReceipts", {
        ownerId,
        operationId: args.operationId,
        recordId: args.recordId,
        revision: current.revision,
        conflict: true,
      });
      return { revision: current.revision, conflict: true, duplicate: false };
    }
    if (current && (conflict || args.value === null)) {
      await ctx.db.insert("syncConflicts", {
        ownerId,
        recordId: current.recordId,
        revision: current.revision,
        value: current.value,
        deleted: current.deleted,
        operationId: current.operationId,
        archivedAt: Date.now(),
      });
    }

    const revision = currentRevision + 1;
    const updatedAt = Date.now();
    const record = {
      ownerId,
      recordId: args.recordId,
      revision,
      sequence,
      value: args.value,
      deleted: args.value === null,
      operationId: args.operationId,
      updatedAt,
    };
    if (current) await ctx.db.replace("syncRecords", current._id, record);
    else await ctx.db.insert("syncRecords", record);
    await ctx.db.insert("syncOperationReceipts", {
      ownerId,
      operationId: args.operationId,
      recordId: args.recordId,
      revision,
      conflict,
    });
    return { revision, conflict, duplicate: false };
  },
});

export const restoreConflict = mutation({
  args: { expectedOwnerId: v.id("users"), conflictId: v.id("syncConflicts"), operationId: v.string() },
  returns: syncRecord,
  handler: async (ctx, args) => {
    const { ownerId } = await requireAccount(ctx);
    if (ownerId !== args.expectedOwnerId) throw new ConvexError("Account changed; retry with the active account");
    await enforceSyncRateLimit(ctx, ownerId, "write");
    const receipt = await ctx.db.query("syncOperationReceipts")
      .withIndex("by_ownerId_and_operationId", (q) => q.eq("ownerId", ownerId).eq("operationId", args.operationId))
      .unique();
    if (receipt) {
      const current = await ctx.db.query("syncRecords")
        .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", ownerId).eq("recordId", receipt.recordId))
        .unique();
      if (!current) throw new ConvexError("Restored record is unavailable");
      return {
        recordId: current.recordId,
        revision: current.revision,
        sequence: current.sequence,
        value: current.value,
        deleted: current.deleted,
        operationId: current.operationId,
        updatedAt: current.updatedAt,
      };
    }
    const archived = await ctx.db.get("syncConflicts", args.conflictId);
    if (!archived || archived.ownerId !== ownerId) {
      throw new ConvexError("Archived version is unavailable");
    }
    const current = await ctx.db.query("syncRecords")
      .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", ownerId).eq("recordId", archived.recordId))
      .unique();
    const workspace = await ctx.db.query("syncWorkspaces")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
      .unique();
    const sequence = (workspace?.sequence ?? 0) + 1;
    if (workspace) await ctx.db.patch("syncWorkspaces", workspace._id, { sequence });
    else await ctx.db.insert("syncWorkspaces", { ownerId, sequence });
    if (current) {
      await ctx.db.insert("syncConflicts", {
        ownerId,
        recordId: current.recordId,
        revision: current.revision,
        value: current.value,
        deleted: current.deleted,
        operationId: current.operationId,
        archivedAt: Date.now(),
      });
    }
    const updatedAt = Date.now();
    const revision = (current?.revision ?? 0) + 1;
    const record = {
      ownerId,
      recordId: archived.recordId,
      revision,
      sequence,
      value: archived.value,
      deleted: archived.deleted,
      operationId: args.operationId,
      updatedAt,
    };
    if (current) await ctx.db.replace("syncRecords", current._id, record);
    else await ctx.db.insert("syncRecords", record);
    await ctx.db.insert("syncOperationReceipts", {
      ownerId,
      operationId: args.operationId,
      recordId: archived.recordId,
      revision,
      conflict: false,
    });
    return {
      recordId: record.recordId,
      revision: record.revision,
      sequence: record.sequence,
      value: record.value,
      deleted: record.deleted,
      operationId: record.operationId,
      updatedAt: record.updatedAt,
    };
  },
});