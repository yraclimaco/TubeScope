const HOUR = 3_600_000;

/** The chart is pulled once a day, so data older than this means an update was missed. */
export const DELAYED_AFTER_HOURS = 36;

export function isDelayed(capturedAt: string, now: number): boolean {
  return now - Date.parse(capturedAt) > DELAYED_AFTER_HOURS * HOUR;
}

export function age(capturedAt: string, now: number): string {
  const hours = Math.floor(Math.max(0, now - Date.parse(capturedAt)) / HOUR);
  if (hours < 1) return "less than an hour ago";
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `${Math.floor(hours / 24)} days ago`;
}
