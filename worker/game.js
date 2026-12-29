export const PITY_THRESHOLD = 10;
export const TIMEZONE_CHANGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function normalizeTimeZone(timeZone) {
  if (typeof timeZone !== "string" || !timeZone.trim()) {
    return "UTC";
  }
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone.trim()
    }).resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function getZonedDateParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") {
      parts[part.type] = Number(part.value);
    }
  }
  return parts;
}

export function getDayInfoForTimezone(timeZone = "UTC", date = new Date()) {
  const tz = normalizeTimeZone(timeZone);
  const nowUtc = date.toISOString();

  if (tz === "UTC") {
    const dayKey = nowUtc.split("T")[0];
    const nextMidnightMs = Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + 1,
      0, 0, 0, 0
    );
    return {
      nowUtc,
      dayKey,
      timeZone: "UTC",
      nextResetUtc: new Date(nextMidnightMs).toISOString()
    };
  }

  const zoned = getZonedDateParts(date, tz);
  const dayKey = `${String(zoned.year).padStart(4, "0")}-${String(zoned.month).padStart(2, "0")}-${String(zoned.day).padStart(2, "0")}`;

  // Target 00:00:00 of the next local calendar day in `tz`
  const nextLocalDate = new Date(Date.UTC(zoned.year, zoned.month - 1, zoned.day + 1, 0, 0, 0, 0));
  const targetLocalAsUtcMs = nextLocalDate.getTime();

  // Two-pass offset refinement handles DST transitions accurately
  const firstParts = getZonedDateParts(new Date(targetLocalAsUtcMs), tz);
  const firstLocalAsUtcMs = Date.UTC(
    firstParts.year,
    firstParts.month - 1,
    firstParts.day,
    firstParts.hour,
    firstParts.minute,
    firstParts.second,
    0
  );
  const refinedMs = targetLocalAsUtcMs + (targetLocalAsUtcMs - firstLocalAsUtcMs);

  const secondParts = getZonedDateParts(new Date(refinedMs), tz);
  const secondLocalAsUtcMs = Date.UTC(
    secondParts.year,
    secondParts.month - 1,
    secondParts.day,
    secondParts.hour,
    secondParts.minute,
    secondParts.second,
    0
  );
  const nextMidnightMs = refinedMs + (targetLocalAsUtcMs - secondLocalAsUtcMs);

  return {
    nowUtc,
    dayKey,
    timeZone: tz,
    nextResetUtc: new Date(nextMidnightMs).toISOString()
  };
}

export function getUtcDayInfo(date = new Date()) {
  return getDayInfoForTimezone("UTC", date);
}

export function canUpdateUserTimeZone(
  currentTimeZone,
  nextTimeZone,
  lastUpdatedAtUtc,
  now = new Date()
) {
  if (typeof nextTimeZone !== "string" || !nextTimeZone.trim()) {
    return false;
  }
  const nextTz = normalizeTimeZone(nextTimeZone);
  if (!currentTimeZone) {
    return true;
  }
  const curTz = normalizeTimeZone(currentTimeZone);
  if (curTz === nextTz) {
    return false;
  }
  if (!lastUpdatedAtUtc) {
    return true;
  }
  const lastMs = Date.parse(lastUpdatedAtUtc);
  if (Number.isNaN(lastMs)) {
    return true;
  }
  return now.getTime() - lastMs >= TIMEZONE_CHANGE_COOLDOWN_MS;
}

export function computePityCount(pulls) {
  let count = 0;
  for (const pull of pulls) {
    if ((pull.rarity || "").toLowerCase() === "common") {
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

export function selectPullPool(items, currentPity, pityThreshold = PITY_THRESHOLD) {
  const guaranteedHighTier = currentPity >= pityThreshold - 1;
  if (!guaranteedHighTier) {
    return items;
  }
  const highTier = items.filter(
    (item) => item.rarity === "rare" || item.rarity === "secret"
  );
  return highTier.length > 0 ? highTier : items;
}

function defaultRandomUint32() {
  const randomBuffer = new Uint32Array(1);
  crypto.getRandomValues(randomBuffer);
  return randomBuffer[0];
}

/**
 * CSPRNG weighted item selection. Accepts an optional randomUint32Fn for deterministic testing.
 */
export function rollItem(items, randomUint32Fn = defaultRandomUint32) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Cannot roll from an empty item pool.");
  }

  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) {
    return items[0];
  }

  let randomVal = (randomUint32Fn() / 4294967296) * totalWeight;
  for (const item of items) {
    if (randomVal < item.weight) return item;
    randomVal -= item.weight;
  }
  return items[0];
}
