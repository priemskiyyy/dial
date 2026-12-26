// The longest that a duration can say, 24 days.
const LONGEST = 2_147_483;

/** Two headers of one name come as a list, and then the longest counts. */
const SECONDS = /^\d+(?:\.\d+)?(?:, *\d+(?:\.\d+)?)*$/;

/** Every way to write a date in HTTP has a time in it. Without one, `Date` would take "7, 7" for a day in July. */
const parseWait = (value: string, now: number) => {
  if (SECONDS.test(value)) {
    return Math.max(...value.split(",").map((one) => Number.parseFloat(one)));
  }

  if (/\d:\d{2}/.test(value)) {
    return (Date.parse(value) - now) / 1_000;
  }

  return NaN;
};

/** Whole seconds, at least one. `null` when they did not say, or said something that is neither seconds nor a date. */
export const parseRetryAfter = (value: string | null, now: number) => {
  if (value === null) {
    return null;
  }

  const seconds = Math.ceil(parseWait(value, now));

  if (Number.isNaN(seconds)) {
    return null;
  }

  return Math.min(Math.max(1, seconds), LONGEST);
};
