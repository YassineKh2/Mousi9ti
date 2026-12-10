import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("retry account deletions", { minutes: 5 }, internal.account.retryDeletions, {});

export default crons;
