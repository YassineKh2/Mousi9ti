export function getRateLimitMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const passwordResetMarker = "PASSWORD_RESET_RATE_LIMIT";
  const syncMarker = "SYNC_RATE_LIMIT";
  const passwordResetIndex = message.indexOf(passwordResetMarker);
  if (passwordResetIndex !== -1) {
    return message
      .slice(passwordResetIndex + passwordResetMarker.length)
      .replace(/^:\s*/, "");
  }
  const syncIndex = message.indexOf(syncMarker);
  if (syncIndex !== -1) {
    const detail = message
      .slice(syncIndex + syncMarker.length)
      .replace(/^:\s*/, "");
    return `${detail} Your local changes remain saved and will retry automatically.`;
  }
  return undefined;
}
