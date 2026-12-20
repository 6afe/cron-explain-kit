/**
 * mawid · موعد (formerly cron-explain-kit)
 * Parse cron expressions, explain them in plain English, and compute
 * next run times — in local time or any IANA timezone. Zero
 * dependencies, ESM, Node >= 18 (also runs in browsers).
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
 * Pull Quartz-style day tokens out of a day-of-month / day-of-week
 * field: `L` (last day of month), `15W` (weekday nearest the 15th),
 * `LW` (last weekday of month), `5L` (last Friday), `FRI#2`
 * (second Friday). Returns the remaining plain text for parseField.
 */
function extractSpecials(text, field, specials) {
  const rest = [];
  for (const item of text.split(",")) {
    if (field.key === "dayOfMonth" && item.toUpperCase() === "L") {
      specials.lastDom = true;
      continue;
    }
    if (field.key === "dayOfMonth" && item.toUpperCase() === "LW") {
      specials.lastWeekday = true;
      continue;
    }
    if (field.key === "dayOfMonth") {
      const nearest = /^(\d+)W$/i.exec(item);
      if (nearest) {
        specials.nearestWeekday.push(parseValue(nearest[1], field));
        continue;
      }
      if (/W/i.test(item)) {
        fail(`"${item}" in ${field.label}: W must be "LW" (last weekday) or a day number like "15W" (weekday nearest the 15th)`);
      }
    }
    if (field.key === "dayOfWeek") {
      const last = /^([A-Za-z]+|\d)L$/i.exec(item);
      if (last && (last[1].toUpperCase() in DOW_NAMES || /^\d$/.test(last[1]))) {
        const day = parseValue(last[1], field);
        specials.lastDow.push(day === 7 ? 0 : day);
        continue;
      }
      const nth = /^([^#]+)#(\d+)$/.exec(item);
      if (nth) {
        const day = parseValue(nth[1], field);
        const n = Number(nth[2]);
        if (n < 1 || n > 5) fail(`"${item}" in ${field.label}: the occurrence after "#" must be 1-5`);
        specials.nth.push({ dayOfWeek: day === 7 ? 0 : day, nth: n });
        continue;
      }
    }
    rest.push(item);
  }
  return rest.join(",");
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
  const specials = { lastDom: false, lastDow: [], nth: [], nearestWeekday: [], lastWeekday: false };
  if (hasSeconds) fields.second = parseField(parts[0], SECOND_FIELD);
  FIELDS.forEach((field, index) => {
    let text = parts[index + offset];
    if (field.key === "dayOfMonth" || field.key === "dayOfWeek") {
      if (text === "?") text = "*"; // Quartz/Spring/AWS "no specific value"
      else text = extractSpecials(text, field, specials);
    }
    fields[field.key] = text === "" ? [] : parseField(text, field);
  });
  if (specials.lastDom) fields.lastDayOfMonth = true;
  if (specials.nearestWeekday.length) fields.nearestWeekday = [...new Set(specials.nearestWeekday)].sort((a, b) => a - b);
  if (specials.lastWeekday) fields.lastWeekdayOfMonth = true;
  if (specials.lastDow.length) fields.lastDayOfWeek = [...new Set(specials.lastDow)].sort((a, b) => a - b);
  if (specials.nth.length) fields.nthDayOfWeek = specials.nth;

  return {
    fields,
    raw: parts.slice(offset),
    rawSecond: hasSeconds ? parts[0] : null,
    hasSeconds,
    specials,
    domRestricted: parts[2 + offset] !== "*" && parts[2 + offset] !== "?",
    dowRestricted: parts[4 + offset] !== "*" && parts[4 + offset] !== "?",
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

/**
 * Day-of-month that `nW` fires on in the given month: the Mon-Fri
 * weekday nearest to day `n`, never crossing into a neighbouring
 * month (Saturday the 1st fires Monday the 3rd, Sunday the 31st
 * fires Friday the 29th). Null when the month has no day `n`.
 */
function nearestWeekdayDay(year, monthIndex, n) {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  if (n > daysInMonth) return null;
  const weekday = new Date(year, monthIndex, n).getDay();
  if (weekday === 6) return n === 1 ? 3 : n - 1; // Saturday -> Friday (or Monday 3rd)
  if (weekday === 0) return n === daysInMonth ? n - 2 : n + 1; // Sunday -> Monday (or Friday)
  return n;
}

function lastWeekdayDay(year, monthIndex) {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const weekday = new Date(year, monthIndex, daysInMonth).getDay();
  if (weekday === 6) return daysInMonth - 1;
  if (weekday === 0) return daysInMonth - 2;
  return daysInMonth;
}

function dayMatches(parsed, date) {
  const day = date.getDate();
  const weekday = date.getDay();
  const { lastDom, lastDow, nth, nearestWeekday, lastWeekday } = parsed.specials;
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const domMatch = parsed.fields.dayOfMonth.includes(day) ||
    (lastDom && day === daysInMonth) ||
    (lastWeekday && day === lastWeekdayDay(date.getFullYear(), date.getMonth())) ||
    nearestWeekday.some((n) => day === nearestWeekdayDay(date.getFullYear(), date.getMonth(), n));
  const dowMatch = parsed.fields.dayOfWeek.includes(weekday) ||
    (lastDow.includes(weekday) && day + 7 > daysInMonth) ||
    nth.some((item) => item.dayOfWeek === weekday && Math.ceil(day / 7) === item.nth);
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

function searchRuns(expr, options, dir, maxCount = 10000) {
  const { from = new Date(), count = 5 } = options;
  if (!Number.isInteger(count) || count < 1 || count > maxCount) {
    throw new TypeError("count must be an integer between 1 and 10000");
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

  const { lastDom, lastDow, nth, nearestWeekday, lastWeekday } = parsed.specials;
  const ordinal = (n) => ["", "first", "second", "third", "fourth", "fifth"][n];
  let domText = null;
  if (parsed.domRestricted) {
    const items = [];
    if (dayOfMonth.length) items.push(`day ${describeValues(dayOfMonth, String)}`);
    for (const n of nearestWeekday) items.push(`the weekday nearest day ${n}`);
    if (lastWeekday) items.push("the last weekday");
    if (lastDom) items.push("the last day");
    domText = `on ${joinList(items)} of the month`;
  }
  let dowText = null;
  if (parsed.dowRestricted) {
    const items = [];
    if (dayOfWeek.length) items.push(describeValues(dayOfWeek, (d) => DOW_LABELS[d]));
    for (const d of lastDow) items.push(`the last ${DOW_LABELS[d]} of the month`);
    for (const item of nth) items.push(`the ${ordinal(item.nth)} ${DOW_LABELS[item.dayOfWeek]} of the month`);
    dowText = joinList(items);
  }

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

/* ------------------------------------------------------------------ */
/* Timezone-aware runs (IANA zones via Intl, still zero dependencies) */
/* ------------------------------------------------------------------ */

const formatterCache = new Map();

function zonedFormatter(timeZone) {
  if (typeof timeZone !== "string" || timeZone.trim() === "") {
    throw new TypeError("timeZone must be an IANA timezone name like \"Asia/Riyadh\"");
  }
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        hourCycle: "h23",
      });
    } catch {
      throw new TypeError(`unknown timezone: ${timeZone} (use an IANA name like Asia/Riyadh)`);
    }
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock components of an instant in `timeZone`. */
function wallParts(date, timeZone) {
  const parts = {};
  for (const part of zonedFormatter(timeZone).formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  // Some environments report midnight as hour 24 with h23; normalize.
  if (parts.hour === 24) parts.hour = 0;
  return parts; // { year, month, day, hour, minute, second }
}

function sameWall(a, b) {
  return a.year === b.year && a.month === b.month && a.day === b.day &&
    a.hour === b.hour && a.minute === b.minute && a.second === b.second;
}

/**
 * Instant (ms) whose wall clock in `timeZone` reads exactly `wall`,
 * or null when that wall time never occurs (spring-forward gap).
 * Ambiguous wall times (fall-back) resolve to their first occurrence,
 * so a schedule fires once, not twice.
 */
function wallToUtcMs(wall, timeZone) {
  const target = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const seen = wallParts(new Date(guess), timeZone);
    const seenAsUtc = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute, seen.second);
    const diff = target - seenAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  if (!sameWall(wallParts(new Date(guess), timeZone), wall)) return null; // gap
  // Fall-back ambiguity: an earlier instant may read the same wall time.
  for (const delta of [30 * 60_000, 60 * 60_000, 2 * 60 * 60_000]) {
    if (sameWall(wallParts(new Date(guess - delta), timeZone), wall)) {
      return guess - delta;
    }
  }
  return guess;
}

function zonedRuns(expr, options, dir) {
  const { timeZone, from = new Date(), count = 5 } = options ?? {};
  zonedFormatter(timeZone); // validates early with a clear error
  if (!Number.isInteger(count) || count < 1 || count > 10000) {
    throw new TypeError("count must be an integer between 1 and 10000");
  }
  const start = from instanceof Date ? new Date(from) : new Date(from);
  if (Number.isNaN(start.getTime())) {
    throw new TypeError("from must be a valid Date or date string");
  }
  parseInternal(expr); // validate before searching

  // Search in "wall-clock space": a fake local Date whose components
  // read like the zoned wall clock, then convert each hit back.
  const wall = wallParts(start, timeZone);
  let cursor = new Date(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  const results = [];
  for (let batch = 0; batch < 200 && results.length < count; batch++) {
    const wanted = count - results.length + 4; // buffer for gap/filtered hits
    const candidates = searchRuns(expr, { from: cursor, count: wanted }, dir, 10004);
    for (const candidate of candidates) {
      const candidateWall = {
        year: candidate.getFullYear(), month: candidate.getMonth() + 1,
        day: candidate.getDate(), hour: candidate.getHours(),
        minute: candidate.getMinutes(), second: candidate.getSeconds(),
      };
      const ms = wallToUtcMs(candidateWall, timeZone);
      if (ms === null) continue; // wall time skipped by a DST jump
      if (dir > 0 ? ms <= start.getTime() : ms >= start.getTime()) continue;
      if (results.length && (dir > 0 ? ms <= results[results.length - 1].getTime()
                                      : ms >= results[results.length - 1].getTime())) continue;
      results.push(new Date(ms));
      if (results.length === count) break;
    }
    cursor = candidates[candidates.length - 1];
  }
  if (results.length < count) {
    fail(`no run time found within 5 years ${dir > 0 ? "after" : "before"} the start for "${String(expr).trim()}" in ${timeZone}`);
  }
  return results;
}

/**
 * Next `count` run times strictly after `from`, interpreting the
 * expression in the given IANA `timeZone` (e.g. "Asia/Riyadh",
 * "America/New_York") instead of local time. Returns real `Date`s
 * (UTC instants) whose wall clock in that zone matches the schedule.
 * Wall times that fall in a spring-forward gap are skipped;
 * ambiguous fall-back times fire once, at their first occurrence.
 */
export function nextRunsInTimezone(expr, options = {}) {
  return zonedRuns(expr, options, 1);
}

/** Previous run times in an IANA timezone, most recent first. */
export function previousRunsInTimezone(expr, options = {}) {
  return zonedRuns(expr, options, -1);
}

/** True when `date` matches `expr` read in the given IANA timezone. */
export function matchesCronInTimezone(expr, date, timeZone) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) {
    throw new TypeError("date must be a valid Date or date string");
  }
  const wall = wallParts(value, timeZone);
  const fake = new Date(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return matchesCron(expr, fake);
}

/* ------------------------------------------------------------------ */
/* Validation with actionable suggestions                             */
/* ------------------------------------------------------------------ */

function levenshtein(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return rows[a.length][b.length];
}

function closestName(token, names) {
  let best = null;
  let bestDistance = Infinity;
  for (const name of Object.keys(names)) {
    const distance = levenshtein(token.toUpperCase(), name);
    if (distance < bestDistance) { best = name; bestDistance = distance; }
  }
  return bestDistance <= 2 ? best : null;
}

/**
 * Validate without throwing, and explain how to fix what's wrong.
 *
 * @returns {{valid: boolean, errors: string[], warnings: string[],
 *   suggestions: string[], explanation: string|null}}
 * Warnings flag schedules that parse but surprise: the DOM/DOW OR
 * rule, `*\/1`, steps wider than the field, and dates that can
 * never occur (e.g. February 30 — reported as an error).
 */
export function validateCron(expr) {
  const errors = [];
  const warnings = [];
  const suggestions = [];
  const done = () => ({
    valid: errors.length === 0,
    errors, warnings, suggestions,
    explanation: errors.length === 0 ? explainCron(expr) : null,
  });

  if (typeof expr !== "string" || expr.trim() === "") {
    errors.push("expression must be a non-empty string");
    suggestions.push('try "0 9 * * 1-5" (09:00 on weekdays) or "@daily"');
    return done();
  }
  const text = expr.trim().replace(/\s+/g, " ");

  if (text.startsWith("@")) {
    if (SHORTCUTS[text.toLowerCase()]) return done();
    errors.push(`unknown shortcut "${text}"`);
    const names = Object.fromEntries(Object.keys(SHORTCUTS).map((k) => [k.slice(1).toUpperCase(), 1]));
    const close = closestName(text.slice(1), names);
    if (close) suggestions.push(`did you mean "@${close.toLowerCase()}"?`);
    suggestions.push(`supported shortcuts: ${Object.keys(SHORTCUTS).join(", ")}`);
    return done();
  }

  const parts = text.split(" ");
  if (parts.length === 4) {
    errors.push("expected 5 fields (minute hour day-of-month month day-of-week), got 4");
    suggestions.push(`missing a field — e.g. "${text} *" adds "every day of week", or "* ${text}" adds "every minute"`);
    return done();
  }
  if (parts.length === 7) {
    errors.push("expected 5 fields (or 6 with leading seconds), got 7");
    suggestions.push(`Quartz-style year fields are not supported — drop the last field: "${parts.slice(0, 6).join(" ")}"`);
    return done();
  }
  if (parts.length !== 5 && parts.length !== 6) {
    errors.push(`expected 5 fields (minute hour day-of-month month day-of-week) or 6 with leading seconds, got ${parts.length}`);
    return done();
  }

  const hasSeconds = parts.length === 6;
  const fieldDefs = hasSeconds ? [SECOND_FIELD, ...FIELDS] : FIELDS;
  const fixedParts = [...parts];
  let changed = false;

  fieldDefs.forEach((field, index) => {
    const fixedItems = parts[index].split(",").map((item) => {
      const [rangePart, stepPart] = item.split("/");
      if (stepPart !== undefined) {
        const step = Number(stepPart);
        if (Number.isInteger(step) && step === 1 && rangePart === "*") {
          warnings.push(`${field.label} "*/1" is redundant — "*" means the same`);
        } else if (Number.isInteger(step) && step > field.max - field.min + 1) {
          warnings.push(`${field.label} step ${step} is wider than the whole ${field.min}-${field.max} range; only the first value will ever match`);
        }
      }
      const fixToken = (token) => {
        if (/^[A-Za-z]+$/.test(token) && field.names && !(token.toUpperCase() in field.names)) {
          const close = closestName(token, field.names);
          if (close) {
            suggestions.push(`"${token}" is not a ${field.label} name — did you mean "${close}"?`);
            changed = true;
            return close;
          }
          return token;
        }
        if (/^\d+$/.test(token)) {
          const value = Number(token);
          if (value < field.min || value > field.max) {
            const clamped = Math.min(field.max, Math.max(field.min, value));
            suggestions.push(`${field.label} value ${value} is out of range (${field.min}-${field.max}) — closest valid value is ${clamped}`);
            changed = true;
            return String(clamped);
          }
        }
        return token;
      };
      let fixedRange = rangePart;
      if (rangePart.includes("-")) {
        const [lo, hi] = rangePart.split("-").map(fixToken);
        const loValue = field.names?.[lo.toUpperCase()] ?? Number(lo);
        const hiValue = field.names?.[hi.toUpperCase()] ?? Number(hi);
        if (Number.isFinite(loValue) && Number.isFinite(hiValue) && loValue > hiValue) {
          suggestions.push(`${field.label} range "${rangePart}" starts after it ends — did you mean "${hi}-${lo}"?`);
          changed = true;
          fixedRange = `${hi}-${lo}`;
        } else {
          fixedRange = `${lo}-${hi}`;
        }
      } else if (rangePart !== "*") {
        fixedRange = fixToken(rangePart);
      }
      return stepPart === undefined ? fixedRange : `${fixedRange}/${stepPart}`;
    });
    fixedParts[index] = fixedItems.join(",");
  });
  if (changed && isValidCron(fixedParts.join(" "))) {
    suggestions.push(`closest valid expression: "${fixedParts.join(" ")}" (${explainCron(fixedParts.join(" "))})`);
  }

  let parsed;
  try {
    parsed = parseInternal(text);
  } catch (error) {
    errors.push(error.message.replace(/^Invalid cron expression: /, ""));
    return done();
  }

  if (parsed.domRestricted && parsed.dowRestricted) {
    warnings.push("both day-of-month and day-of-week are restricted: Vixie cron runs when EITHER matches (OR rule), not when both do");
  }
  // Dates that can never occur (only when the day is pinned by
  // day-of-month alone — with the OR rule a weekday can still fire).
  if (parsed.domRestricted && !parsed.dowRestricted &&
      (parsed.fields.dayOfMonth.length || parsed.specials.nearestWeekday.length)) {
    const monthLengths = { 1: 31, 2: 29, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 };
    const pinnedDays = [...parsed.fields.dayOfMonth, ...parsed.specials.nearestWeekday];
    const possible = parsed.specials.lastDom || parsed.specials.lastWeekday ||
      parsed.fields.month.some((month) =>
        pinnedDays.some((day) => day <= monthLengths[month]));
    if (!possible) {
      errors.push("this date can never occur (e.g. February 30), so the job would never run");
      suggestions.push("check the day-of-month against the month lengths; February has 29 days only in leap years");
    }
  }
  return done();
}

/* ------------------------------------------------------------------ */
/* Cron builder                                                       */
/* ------------------------------------------------------------------ */

function buildField(value, field) {
  if (value === undefined || value === null || value === "*") return "*";
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < field.min || value > field.max) {
      throw new RangeError(`${field.label} must be an integer between ${field.min} and ${field.max}`);
    }
    return String(value);
  }
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    if (value.length === 0) throw new RangeError(`${field.label} list must not be empty`);
    return value.map((item) => buildField(item, field)).join(",");
  }
  if (typeof value === "object") {
    const step = value.every ?? value.step;
    const from = value.from ?? (Array.isArray(value.range) ? value.range[0] : undefined);
    const to = value.to ?? (Array.isArray(value.range) ? value.range[1] : undefined);
    if (from !== undefined && to !== undefined) {
      const range = `${buildField(from, field)}-${buildField(to, field)}`;
      return step === undefined ? range : `${range}/${step}`;
    }
    if (step !== undefined) {
      if (!Number.isInteger(step) || step < 1) {
        throw new RangeError(`${field.label} step must be a positive integer`);
      }
      return from === undefined ? `*/${step}` : `${buildField(from, field)}/${step}`;
    }
  }
  throw new TypeError(`${field.label} must be a number, string, array, or { every } / { from, to, step } object`);
}

/**
 * Build a cron expression from named parts instead of counting
 * asterisks. Each field accepts a number, a cron string ("1-5",
 * "MON-FRI"), an array ([1, 15]), `{ every: 15 }`, or
 * `{ from: 9, to: 17, step: 2 }`. Omitted fields default to "*";
 * pass `second` for a 6-field expression. The result is validated
 * before it is returned.
 *
 * @example
 * buildCron({ minute: 0, hour: 9, dayOfWeek: "1-5" }) // "0 9 * * 1-5"
 * buildCron({ minute: { every: 15 }, hour: { from: 9, to: 17 } })
 */
export function buildCron(spec = {}) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw new TypeError("spec must be an object like { minute: 0, hour: 9, dayOfWeek: '1-5' }");
  }
  const pick = (...keys) => {
    for (const key of keys) if (spec[key] !== undefined) return spec[key];
    return undefined;
  };
  const fields = [
    buildField(pick("minute", "minutes"), FIELDS[0]),
    buildField(pick("hour", "hours"), FIELDS[1]),
    buildField(pick("dayOfMonth", "dom", "day"), FIELDS[2]),
    buildField(pick("month", "months"), FIELDS[3]),
    buildField(pick("dayOfWeek", "dow", "weekday", "weekdays"), FIELDS[4]),
  ];
  const second = pick("second", "seconds");
  const expr = second === undefined
    ? fields.join(" ")
    : `${buildField(second, SECOND_FIELD)} ${fields.join(" ")}`;
  parseInternal(expr); // throws a descriptive error on a bad spec
  return expr;
}

export default {
  parseCron,
  isValidCron,
  explainCron,
  nextRuns,
  matchesCron,
  nextRun,
  previousRuns,
  nextRunsInTimezone,
  previousRunsInTimezone,
  matchesCronInTimezone,
  validateCron,
  buildCron,
};
