/**
 * Faz 5.2: weekly working hours. Everything is expressed in the restaurant's local wall-clock
 * time, which for this platform is Europe/Istanbul (DECISIONS 004): `opens`/`closes` are
 * "HH:mm" strings, `day` is 0 (Monday) … 6 (Sunday) to match the ISO week the rest of the
 * platform uses. `closes` may be earlier than `opens` — that is the overnight shift
 * (e.g. 22:00 → 02:00), spanning into the next day.
 */
export type WorkingDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type WorkingHours = {
  /** 0 = Monday … 6 = Sunday (ISO weekday - 1). */
  day: WorkingDay;
  /** "HH:mm", wall-clock Istanbul. */
  opens: string;
  /** "HH:mm"; earlier than `opens` means the shift crosses midnight. */
  closes: string;
  /** false = the restaurant is closed that day (opens/closes are kept for the UI). */
  isOpen: boolean;
};

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** True for a well-formed "HH:mm" wall-clock time. */
export function isWorkingHoursTime(value: string): boolean {
  return TIME_PATTERN.test(value);
}

/** "HH:mm" → minutes since midnight; throws on a malformed time (validate first). */
export function workingTimeToMinutes(value: string): number {
  const match = TIME_PATTERN.exec(value);
  if (!match) throw new Error(`Invalid working-hours time: ${value}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Whether a restaurant is open at `now`, given its weekly hours. `now` is evaluated in
 * Europe/Istanbul wall-clock time (DECISIONS 004) — the platform's single business timezone.
 *
 * The overnight shift makes "now" ambiguous by one day, so both candidates are checked:
 * a Friday 01:30 order is inside Friday's 22:00→02:00 shift only when that shift started
 * Thursday — that is the *previous* ISO weekday's entry. An empty (or all-closed) list
 * means no working-hours rule is configured: the caller keeps its own default.
 */
export function isOpenNow(hours: WorkingHours[], now: Date = new Date()): boolean {
  // Istanbul is UTC+3 year-round (no DST since 2016), so wall-clock time is UTC + 180 minutes.
  const wall = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const weekday = (wall.getUTCDay() + 6) % 7; // 0 = Monday … 6 = Sunday
  const minutes = wall.getUTCHours() * 60 + wall.getUTCMinutes();

  const byDay = new Map<number, WorkingHours>();
  for (const entry of hours) byDay.set(entry.day, entry);

  const today = byDay.get(weekday);
  if (today?.isOpen) {
    const from = workingTimeToMinutes(today.opens);
    const to = workingTimeToMinutes(today.closes);
    if (from === to) return true; // "09:00"→"09:00" is the 24h shift
    // Same-day coverage: an ordinary shift covers [opens, closes); an overnight shift
    // (opens > closes) covers everything from `opens` to midnight.
    if (from < to ? minutes >= from && minutes < to : minutes >= from) return true;
  }

  const yesterday = byDay.get((weekday + 6) % 7);
  if (yesterday?.isOpen) {
    const from = workingTimeToMinutes(yesterday.opens);
    const to = workingTimeToMinutes(yesterday.closes);
    // Only an overnight shift (closes <= opens) reaches into today: the early minutes
    // before `closes` are its tail. An ordinary yesterday shift never does.
    if (to <= from && minutes < to) return true;
  }
  return false;
}

/**
 * The next time the restaurant opens after `now` (Istanbul wall-clock), or null when it is
 * already open / never opens. Used for customer-facing "Opens at HH:mm" hints. Simple by
 * design: it walks at most 7 days ahead and ignores seconds.
 */
export function nextOpening(hours: WorkingHours[], now: Date = new Date()): { day: WorkingDay; opens: string } | null {
  const wall = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  let weekday = (wall.getUTCDay() + 6) % 7;
  let minutes = wall.getUTCHours() * 60 + wall.getUTCMinutes();

  for (let step = 0; step <= 7; step += 1) {
    const entry = hours.find((candidate) => candidate.day === weekday);
    if (entry && entry.isOpen) {
      const from = workingTimeToMinutes(entry.opens);
      if (step === 0 ? from > minutes : true) {
        return { day: entry.day, opens: entry.opens };
      }
    }
    weekday = (weekday + 1) % 7;
    minutes = -1; // any opening time on a later day is in the future
  }
  return null;
}
