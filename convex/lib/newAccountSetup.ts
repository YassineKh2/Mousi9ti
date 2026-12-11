import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Removes the new-account marker; returns whether one existed. */
export async function consumeNewAccountMarker(ctx: Pick<MutationCtx, "db">, userId: Id<"users">) {
  const markers = await ctx.db.query("newAccountSyncSetup")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(10);
  for (const marker of markers) await ctx.db.delete("newAccountSyncSetup", marker._id);
  return markers.length > 0;
}
