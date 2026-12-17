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

declare const cronExplainKit: {
  parseCron: typeof parseCron;
  isValidCron: typeof isValidCron;
  explainCron: typeof explainCron;
  nextRuns: typeof nextRuns;
  matchesCron: typeof matchesCron;
  nextRun: typeof nextRun;
  previousRuns: typeof previousRuns;
};
export default cronExplainKit;
