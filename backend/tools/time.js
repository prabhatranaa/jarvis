/**
 * time.js
 * Returns the real current time/date, optionally in a given IANA time
 * zone (e.g. "America/New_York"). Falls back to server local time if no
 * time zone is given or the given one is invalid.
 */

async function getCurrentTime({ timezone } = {}) {
  const now = new Date();
  let zone = timezone;

  try {
    if (zone) {
      // Validate the timezone by attempting to format with it.
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
    }
  } catch {
    zone = undefined; // invalid tz string — fall back rather than throw
  }

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  return {
    iso: now.toISOString(),
    formatted: formatter.format(now),
    timezone: zone || "server local time",
  };
}

module.exports = { getCurrentTime };
