/**
 * cron-explain-kit
 * Parse cron expressions, explain them in plain English, and compute
 * next run times. Zero dependencies, ESM, Node >= 18 (also runs in
 * browsers — only standard Date/Intl-free logic is used).
 *
 * Semantics follow Vixie cron (the crontab on Linux):
 *  - Five fields: minute hour day-of-month month day-of-week.
 *  - If BOTH day-of-month and day-of-week are restricted (not "*"),
 *    a day matches when EITHER field matches (the famous OR rule).
 *  - Day-of-week 0 and 7 both mean Sunday.
 *  - Times are interpreted in local time, like system cron.
 */

const MONTH_NAMES = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

const DOW_NAMES = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
};

const MONTH_LABELS = [
  "", "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DOW_LABELS = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

const SHORTCUTS = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

const SECOND_FIELD = { key: "second", label: "second", min: 0, max: 59, names: null };

const FIELDS = [
  { key: "minute", label: "minute", min: 0, max: 59, names: null },
  { key: "hour", label: "hour", min: 0, max: 23, names: null },
  { key: "dayOfMonth", label: "day-of-month", min: 1, max: 31, names: null },
  { key: "month", label: "month", min: 1, max: 12, names: MONTH_NAMES },
  { key: "dayOfWeek", label: "day-of-week", min: 0, max: 7, names: DOW_NAMES },
];

function fail(message) {
  throw new Error(`Invalid cron expression: ${message}`);
}

function parseValue(token, field) {
  const upper = token.toUpperCase();
  if (field.names && upper in field.names) return field.names[upper];
  if (!/^\d+$/.test(token)) {
    fail(`"${token}" is not a valid ${field.label} value`);
  }
  const value = Number(token);
  if (value < field.min || value > field.max) {
    fail(
      `${field.label} value ${value} is out of range (${field.min}-${field.max})`,
    );
  }
  return value;
}

function parseField(text, field) {
  const values = new Set();

  for (const part of text.split(",")) {
    if (part === "") fail(`empty item in ${field.label} field "${text}"`);

    const [rangePart, stepPart, ...extra] = part.split("/");
    if (extra.length > 0) fail(`too many "/" in ${field.label} item "${part}"`);

    let step = 1;
    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart) || Number(stepPart) < 1) {
        fail(`step "${stepPart}" in ${field.label} must be a positive integer`);
      }
      step = Number(stepPart);
    }

    let low;
    let high;
    if (rangePart === "*") {
      low = field.min;
      high = field.max;
    } else if (rangePart.includes("-")) {
      const bounds = rangePart.split("-");
      if (bounds.length !== 2 || bounds[0] === "" || bounds[1] === "") {
        fail(`malformed range "${rangePart}" in ${field.label}`);
      }
      low = parseValue(bounds[0], field);
      high = parseValue(bounds[1], field);
      if (low > high) {
        fail(`range "${rangePart}" in ${field.label} starts after it ends`);
      }
    } else {
      low = parseValue(rangePart, field);
      // "2/5" means "2-max/5" in Vixie cron.
      high = stepPart !== undefined ? field.max : low;
    }

    for (let value = low; value <= high; value += step) {
      // Day-of-week 7 is an alias for Sunday (0).
      values.add(field.key === "dayOfWeek" && value === 7 ? 0 : value);
    }
  }

  return [...values].sort((a, b) => a - b);
}

/**
 * Parse a cron expression into structured fields.
 *
 * @param {string} expr e.g. "0 9 * * 1-5" or "@daily"
 * @returns {{minute:number[], hour:number[], dayOfMonth:number[],
 *            month:number[], dayOfWeek:number[]}}
 *          Sorted arrays of matching values (day-of-week: 0 = Sunday).
 * @throws {Error} with a clear message on invalid input.
 */
export function parseCron(expr) {
  return parseInternal(expr).fields;
}

function parseInternal(expr) {
  if (typeof expr !== "string" || expr.trim() === "") {
    fail("expression must be a non-empty string");
  }

  let text = expr.trim().replace(/\s+/g, " ");
  const shortcut = SHORTCUTS[text.toLowerCase()];
  if (text.startsWith("@")) {
    if (!shortcut) {
      fail(
        `unknown shortcut "${text}" (supported: ${Object.keys(SHORTCUTS).join(", ")})`,
      );
    }
    text = shortcut;
  }

  const parts = text.split(" ");
  // 5 fields (standard) or 6 with a leading seconds field (Quartz-style).
  if (parts.length !== 5 && parts.length !== 6) {
    fail(
      `expected 5 fields (minute hour day-of-month month day-of-week) ` +
        `or 6 with leading seconds, got ${parts.length} in "${expr.trim()}"`,
    );
  }
  const hasSeconds = parts.length === 6;
  const offset = hasSeconds ? 1 : 0;

  const fields = {};
  if (hasSeconds) fields.second = parseField(parts[0], SECOND_FIELD);
  FIELDS.forEach((field, index) => {
    fields[field.key] = parseField(parts[index + offset], field);
  });

  return {
    fields,
    raw: parts.slice(offset),
    rawSecond: hasSeconds ? parts[0] : null,
    hasSeconds,
    domRestricted: parts[2 + offset] !== "*",
    dowRestricted: parts[4 + offset] !== "*",
  };
}

/** True when `expr` is a syntactically valid cron expression. */
export function isValidCron(expr) {
  try {
    parseInternal(expr);
    return true;
  } catch {
    return false;
  }
}

function dayMatches(parsed, date) {
  const domMatch = parsed.fields.dayOfMonth.includes(date.getDate());
  const dowMatch = parsed.fields.dayOfWeek.includes(date.getDay());
  if (parsed.domRestricted && parsed.dowRestricted) {
    return domMatch || dowMatch; // Vixie cron OR rule
  }
  return domMatch && dowMatch;
}

/**
 * True when `date` matches the cron expression (seconds are ignored).
 * Uses local time, like system cron.
 */
export function matchesCron(expr, date) {
  const parsed = parseInternal(expr);
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) {
    throw new TypeError("date must be a valid Date or date string");
  }
  return (
    (!parsed.hasSeconds ||
      parsed.fields.second.includes(value.getSeconds())) &&
    parsed.fields.minute.includes(value.getMinutes()) &&
    parsed.fields.hour.includes(value.getHours()) &&
    parsed.fields.month.includes(value.getMonth() + 1) &&
    dayMatches(parsed, value)
  );
}

/**
 * Compute the next `count` run times strictly after `from`.
 * 6-field expressions resolve to the second; 5-field to the minute.
 *
 * @param {string} expr
 * @param {{from?: Date|string, count?: number}} [options]
 * @returns {Date[]} ascending.
 * @throws {Error} if no run exists within ~5 years (e.g. "0 0 30 2 *").
 */
export function nextRuns(expr, options = {}) {
  return searchRuns(expr, options, 1);
}

/** The single next run time strictly after `from` (default: now). */
export function nextRun(expr, options = {}) {
  return nextRuns(expr, { ...options, count: 1 })[0];
}

/**
 * Compute the previous `count` run times strictly before `from`,
 * most recent first. Mirror of nextRuns (same ~5-year cap per run).
 */
export function previousRuns(expr, options = {}) {
  return searchRuns(expr, options, -1);
}

function searchRuns(expr, options, dir) {
  const { from = new Date(), count = 5 } = options;
  if (!Number.isInteger(count) || count < 1) {
    throw new TypeError("count must be a positive integer");
  }
  const start = from instanceof Date ? new Date(from) : new Date(from);
  if (Number.isNaN(start.getTime())) {
    throw new TypeError("from must be a valid Date or date string");
  }

  const parsed = parseInternal(expr);
  const { minute, hour, month } = parsed.fields;
  const second = parsed.hasSeconds ? parsed.fields.second : [0];

  // First candidate: the next/previous whole unit strictly past `from`.
  const cursor = new Date(start);
  if (parsed.hasSeconds) {
    cursor.setMilliseconds(0);
    if (dir > 0 || cursor.getTime() === start.getTime()) {
      cursor.setSeconds(cursor.getSeconds() + dir);
    }
  } else {
    cursor.setSeconds(0, 0);
    if (dir > 0 || cursor.getTime() === start.getTime()) {
      cursor.setMinutes(cursor.getMinutes() + dir);
    }
  }

  const makeDeadline = (base) => {
    const d = new Date(base);
    d.setFullYear(d.getFullYear() + 5 * dir);
    return d;
  };
  let deadline = makeDeadline(start);

  const results = [];
  while (results.length < count) {
    if (dir > 0 ? cursor > deadline : cursor < deadline) {
      fail(
        `no run time found within 5 years ${dir > 0 ? "after" : "before"} ` +
          `the start for "${expr.trim()}"`,
      );
    }

    if (!month.includes(cursor.getMonth() + 1)) {
      if (dir > 0) {
        cursor.setDate(1);
        cursor.setHours(0, 0, 0, 0);
        cursor.setMonth(cursor.getMonth() + 1);
      } else {
        // Last second of the previous month.
        cursor.setDate(0);
        cursor.setHours(23, 59, parsed.hasSeconds ? 59 : 0, 0);
      }
      continue;
    }
    if (!dayMatches(parsed, cursor)) {
      cursor.setDate(cursor.getDate() + dir);
      if (dir > 0) cursor.setHours(0, 0, 0, 0);
      else cursor.setHours(23, 59, parsed.hasSeconds ? 59 : 0, 0);
      continue;
    }
    if (!hour.includes(cursor.getHours())) {
      if (dir > 0) cursor.setHours(cursor.getHours() + 1, 0, 0, 0);
      else cursor.setHours(cursor.getHours() - 1, 59, parsed.hasSeconds ? 59 : 0, 0);
      continue;
    }
    if (!minute.includes(cursor.getMinutes())) {
      if (dir > 0) cursor.setMinutes(cursor.getMinutes() + 1, 0, 0);
      else cursor.setMinutes(cursor.getMinutes() - 1, parsed.hasSeconds ? 59 : 0, 0);
      continue;
    }
    if (!second.includes(cursor.getSeconds())) {
      cursor.setSeconds(cursor.getSeconds() + dir, 0);
      continue;
    }

    results.push(new Date(cursor));
    if (parsed.hasSeconds) cursor.setSeconds(cursor.getSeconds() + dir);
    else cursor.setMinutes(cursor.getMinutes() + dir);
    // Each subsequent run gets its own ~5-year search window, so rare
    // schedules (Feb 29) can return several runs spanning >5 years.
    deadline = makeDeadline(cursor);
  }
  return results;
}

/* ------------------------------------------------------------------ */
/* Plain-English explanation                                          */
/* ------------------------------------------------------------------ */

function pad(value) {
  return String(value).padStart(2, "0");
}

function joinList(items) {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * Describe a sorted value list, compressing consecutive runs of 3+
 * into "X through Y" using the supplied label function.
 */
function describeValues(values, label) {
  const groups = [];
  let runStart = values[0];
  let previous = values[0];
  const flush = () => {
    if (previous - runStart >= 2) {
      groups.push(`${label(runStart)} through ${label(previous)}`);
    } else {
      for (let v = runStart; v <= previous; v++) groups.push(label(v));
    }
  };
  for (const value of values.slice(1)) {
    if (value === previous + 1) {
      previous = value;
    } else {
      flush();
      runStart = value;
      previous = value;
    }
  }
  flush();
  return joinList(groups);
}

function isFullRange(values, min, max) {
  return values.length === max - min + 1;
}

function stepOf(rawField) {
  const match = /^\*\/(\d+)$/.exec(rawField);
  return match ? Number(match[1]) : null;
}

function explainTime(parsed) {
  const { minute, hour } = parsed.fields;
  const minuteStep = stepOf(parsed.raw[0]);
  const hourStep = stepOf(parsed.raw[1]);
  const everyMinute = isFullRange(minute, 0, 59);
  const everyHour = isFullRange(hour, 0, 23);

  if (everyMinute && everyHour) return "Every minute";
  if (minuteStep && everyHour) {
    return minuteStep === 1 ? "Every minute" : `Every ${minuteStep} minutes`;
  }
  if (everyMinute && hourStep) {
    return `Every minute, every ${hourStep} hours`;
  }
  if (everyMinute) {
    return `Every minute during ${describeValues(hour, (h) => `${pad(h)}:00`)}`;
  }
  if (everyHour) {
    return `At minute ${joinList(minute.map(String))} past every hour`;
  }
  if (minuteStep) {
    return `Every ${minuteStep} minutes during ${describeValues(hour, (h) => `${pad(h)}:00`)}`;
  }

  const times = [];
  for (const h of hour) {
    for (const m of minute) times.push(`${pad(h)}:${pad(m)}`);
  }
  if (times.length <= 12) return `At ${joinList(times)}`;
  return `At minute ${joinList(minute.map(String))} of ${describeValues(hour, (h) => `${pad(h)}:00`)}`;
}

/**
 * Explain a cron expression in plain English.
 * Example: explainCron("0 9 * * 1-5") -> "At 09:00, Monday through Friday"
 */
export function explainCron(expr) {
  const parsed = parseInternal(expr);
  const { dayOfMonth, month, dayOfWeek } = parsed.fields;

  let timeText = explainTime(parsed);
  if (parsed.hasSeconds) {
    const secs = parsed.fields.second;
    const step = stepOf(parsed.rawSecond);
    if (isFullRange(secs, 0, 59)) {
      timeText = `Every second (${timeText.charAt(0).toLowerCase()}${timeText.slice(1)})`;
    } else if (!(secs.length === 1 && secs[0] === 0)) {
      const label = step && step > 1
        ? `Every ${step} seconds`
        : `At second ${joinList(secs.map(String))}`;
      timeText = `${label}, ${timeText.charAt(0).toLowerCase()}${timeText.slice(1)}`;
    }
  }
  const parts = [timeText];

  const domText = parsed.domRestricted
    ? `on day ${describeValues(dayOfMonth, String)} of the month`
    : null;
  const dowText = parsed.dowRestricted
    ? describeValues(dayOfWeek, (d) => DOW_LABELS[d])
    : null;

  if (domText && dowText) {
    // Both restricted: Vixie cron runs when either matches.
    parts.push(`${domText} or ${dowText}`);
  } else if (domText || dowText) {
    parts.push(domText ?? dowText);
  } else if (!parts[0].startsWith("Every") && !parts[0].includes("every hour")) {
    parts.push("every day");
  }

  if (!isFullRange(month, 1, 12)) {
    parts.push(`in ${describeValues(month, (m) => MONTH_LABELS[m])}`);
  }

  return parts.join(", ");
}

export default {
  parseCron,
  isValidCron,
  explainCron,
  nextRuns,
  matchesCron,
  nextRun,
  previousRuns,
};
