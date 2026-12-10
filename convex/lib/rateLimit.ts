import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

const WINDOW_MS = 60_000;
const READ_LIMIT_PER_MINUTE = 90;
const WRITE_LIMIT_PER_MINUTE = 40;

export async function enforceSyncRateLimit(
	ctx: MutationCtx,
	ownerId: Id<"users">,
	kind: "read" | "write",
) {
	const now = Date.now();
	const windowStartedAt = Math.floor(now / WINDOW_MS) * WINDOW_MS;
	const limit = kind === "read" ? READ_LIMIT_PER_MINUTE : WRITE_LIMIT_PER_MINUTE;
	const existing = await ctx.db
		.query("syncRateLimits")
		.withIndex("by_ownerId_and_kind", (q) =>
			q.eq("ownerId", ownerId).eq("kind", kind),
		)
		.unique();

	if (!existing || existing.windowStartedAt !== windowStartedAt) {
		if (existing) {
			await ctx.db.patch("syncRateLimits", existing._id, {
				windowStartedAt,
				count: 1,
			});
		} else {
			await ctx.db.insert("syncRateLimits", {
				ownerId,
				kind,
				windowStartedAt,
				count: 1,
			});
		}
		return;
	}

	if (existing.count >= limit) {
		throw new ConvexError(
			"SYNC_RATE_LIMIT: Sync request limit reached. Try again in about a minute.",
		);
	}
	await ctx.db.patch("syncRateLimits", existing._id, {
		count: existing.count + 1,
	});
}
