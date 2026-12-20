export interface CronFields {
  /** Matching seconds, 0-59 — only present for 6-field expressions. */
  second?: number[];
  /** Matching minutes, 0-59, sorted. */
  minute: number[];
  /** Matching hours, 0-23, sorted. */
  hour: number[];
  /** Matching days of the month, 1-31, sorted. */
  dayOfMonth: number[];
  /** Matching months, 1-12, sorted. */
  month: number[];
  /** Matching days of the week, 0-6 (0 = Sunday), sorted. */
  dayOfWeek: number[];
  /** True when day-of-month contained `L` (last day of the month). */
  lastDayOfMonth?: boolean;
  /** Days given as `nW`, e.g. `15W` = weekday nearest the 15th. */
  nearestWeekday?: number[];
  /** True when day-of-month contained `LW` (last weekday of the month). */
  lastWeekdayOfMonth?: boolean;
  /** Weekdays (0-6) given as `nL`, e.g. `5L` = last Friday of the month. */
  lastDayOfWeek?: number[];
  /** Weekdays given as `n#k`, e.g. `FRI#2` = second Friday of the month. */
  nthDayOfWeek?: { dayOfWeek: number; nth: number }[];
}

export interface NextRunsOptions {
  /** Start searching strictly after this moment. Defaults to now. */
  from?: Date | string;
  /** How many run times to return. Defaults to 5. */
  count?: number;
}

/**
 * Parse a cron expression into structured fields.
 * Supports *, */n, a-b, a-b/n, lists, JAN-DEC / SUN-SAT names, and
 * @daily/@hourly/@weekly/@monthly/@yearly/@midnight shortcuts.
 * Throws an Error with a clear message on invalid input.
 */
export declare function parseCron(expr: string): CronFields;

/** True when `expr` is a syntactically valid cron expression. */
export declare function isValidCron(expr: string): boolean;

/**
 * Explain a cron expression in plain English.
 * Example: explainCron("0 9 * * 1-5") -> "At 09:00, Monday through Friday"
 */
export declare function explainCron(expr: string): string;

/**
 * Compute the next run times strictly after `from` (local time,
 * minute resolution, Vixie day-of-month/day-of-week OR semantics).
 * Throws if no run exists within ~5 years.
 */
export declare function nextRuns(expr: string, options?: NextRunsOptions): Date[];
export declare function nextRun(expr: string, options?: NextRunsOptions): Date;
export declare function previousRuns(expr: string, options?: NextRunsOptions): Date[];

/** True when `date` matches the expression (seconds ignored, local time). */
export declare function matchesCron(expr: string, date: Date | string): boolean;

export interface ZonedRunsOptions extends NextRunsOptions {
  /** IANA timezone name, e.g. "Asia/Riyadh" or "America/New_York". */
  timeZone: string;
}

/**
 * Next run times interpreting the expression in an IANA timezone.
 * Spring-forward gap wall times are skipped; ambiguous fall-back
 * times fire once, at their first occurrence.
 */
export declare function nextRunsInTimezone(
  expr: string,
  options: ZonedRunsOptions,
): Date[];
export declare function previousRunsInTimezone(
  expr: string,
  options: ZonedRunsOptions,
): Date[];
export declare function matchesCronInTimezone(
  expr: string,
  date: Date | string,
  timeZone: string,
): boolean;

export interface CronValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  suggestions: string[];
  explanation: string | null;
}

/** Validate without throwing; errors come with fix suggestions. */
export declare function validateCron(expr: string): CronValidation;

export type CronFieldSpec =
  | number
  | string
  | Array<number | string>
  | { every: number; from?: number | string }
  | { from: number | string; to: number | string; step?: number }
  | { range: [number | string, number | string]; step?: number };

export interface CronSpec {
  second?: CronFieldSpec;
  minute?: CronFieldSpec;
  hour?: CronFieldSpec;
  dayOfMonth?: CronFieldSpec;
  /** Alias of dayOfMonth. */
  dom?: CronFieldSpec;
  month?: CronFieldSpec;
  dayOfWeek?: CronFieldSpec;
  /** Alias of dayOfWeek. */
  dow?: CronFieldSpec;
}

/** Build (and validate) a cron expression from named parts. */
export declare function buildCron(spec?: CronSpec): string;

declare const mawid: {
  parseCron: typeof parseCron;
  isValidCron: typeof isValidCron;
  explainCron: typeof explainCron;
  nextRuns: typeof nextRuns;
  matchesCron: typeof matchesCron;
  nextRun: typeof nextRun;
  previousRuns: typeof previousRuns;
  nextRunsInTimezone: typeof nextRunsInTimezone;
  previousRunsInTimezone: typeof previousRunsInTimezone;
  matchesCronInTimezone: typeof matchesCronInTimezone;
  validateCron: typeof validateCron;
  buildCron: typeof buildCron;
};
export default mawid;
