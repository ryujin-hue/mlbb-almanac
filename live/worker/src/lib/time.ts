export function toIsoNow(): string {
  return new Date().toISOString();
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function nextDailyUtcIso(cronHourUtc: number, nowMs = Date.now()): string {
  const now = new Date(nowMs);
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(cronHourUtc);

  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }

  return next.toISOString();
}

/** Kira masa UTC seterusnya bagi cron berkala setiap `intervalHours` jam. */
export function nextCronUtcIso(intervalHours = 4, nowMs = Date.now()): string {
  const step = Math.max(1, Math.min(24, Math.floor(intervalHours)));
  const now = new Date(nowMs);
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  const currentHour = now.getUTCHours();
  const nextHour = (Math.floor(currentHour / step) + 1) * step;
  if (nextHour >= 24) {
    next.setUTCDate(next.getUTCDate() + 1);
    next.setUTCHours(nextHour - 24);
  } else {
    next.setUTCHours(nextHour);
  }
  return next.toISOString();
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
