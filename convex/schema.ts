import { defineSchema, defineTable } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { v } from "convex/values";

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

export default defineSchema({
	...authTables,
	authVerifiers: authTables.authVerifiers.index("sessionId", ["sessionId"]),
	accountDeletionChallenges: defineTable({
		userId: v.id("users"),
		sessionId: v.id("authSessions"),
		codeHash: v.string(),
		expiresAt: v.number(),
		attempts: v.number(),
		windowStartedAt: v.number(),
		requestCount: v.number(),
	}).index("by_userId", ["userId"]),
	accountDeletionJobs: defineTable({
		userId: v.id("users"),
	}).index("by_userId", ["userId"]),
	syncRecords: defineTable({
		ownerId: v.id("users"),
		recordId: syncRecordId,
		revision: v.number(),
		sequence: v.number(),
		value: v.union(v.string(), v.null()),
		deleted: v.boolean(),
		operationId: v.string(),
		updatedAt: v.number(),
	})
		.index("by_ownerId_and_recordId", ["ownerId", "recordId"])
		.index("by_ownerId_and_sequence", ["ownerId", "sequence"]),
	syncWorkspaces: defineTable({
		ownerId: v.id("users"),
		sequence: v.number(),
	}).index("by_ownerId", ["ownerId"]),
	syncOperationReceipts: defineTable({
		ownerId: v.id("users"),
		operationId: v.string(),
		recordId: syncRecordId,
		revision: v.number(),
		conflict: v.boolean(),
	}).index("by_ownerId_and_operationId", ["ownerId", "operationId"]),
	syncSetupReceipts: defineTable({
		ownerId: v.id("users"),
		setupId: v.string(),
	}).index("by_ownerId_and_setupId", ["ownerId", "setupId"]),
	syncConflicts: defineTable({
		ownerId: v.id("users"),
		recordId: syncRecordId,
		revision: v.number(),
		value: v.union(v.string(), v.null()),
		deleted: v.boolean(),
		operationId: v.string(),
		archivedAt: v.number(),
	})
		.index("by_ownerId_and_recordId", ["ownerId", "recordId"])
		.index("by_ownerId_and_archivedAt", ["ownerId", "archivedAt"]),
	syncRateLimits: defineTable({
		ownerId: v.id("users"),
		kind: v.union(v.literal("read"), v.literal("write")),
		windowStartedAt: v.number(),
		count: v.number(),
	}).index("by_ownerId_and_kind", ["ownerId", "kind"]),
	passwordResetRateLimits: defineTable({
		accountId: v.id("authAccounts"),
		windowStartedAt: v.number(),
		count: v.number(),
	}).index("by_accountId", ["accountId"]),
	emailVerificationRateLimits: defineTable({
		accountId: v.id("authAccounts"),
		windowStartedAt: v.number(),
		count: v.number(),
	}).index("by_accountId", ["accountId"]),
	pendingEmailVerification: defineTable({
		userId: v.id("users"),
	}).index("by_userId", ["userId"]),
	// Present only while an account created after this marker was introduced has never had sync data written.
	newAccountSyncSetup: defineTable({
		userId: v.id("users"),
	}).index("by_userId", ["userId"]),
});
