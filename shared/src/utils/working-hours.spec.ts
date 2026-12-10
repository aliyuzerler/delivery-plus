import { isOpenNow, isWorkingHoursTime, nextOpening, workingTimeToMinutes, type WorkingHours } from './working-hours';

/** Faz 5.2: wall-clock hours are read in Istanbul time (UTC+3, no DST since 2016). */
/** 10 Dec 2026 is a Thursday (ISO weekday 3); 11 Dec 2026 is a Friday. */
const thursday = (opens: string, closes: string, isOpen = true): WorkingHours => ({ day: 3, opens, closes, isOpen });
const at = (utcHour: number, utcMinute: number, utcDay = 10): Date => new Date(Date.UTC(2026, 11, utcDay, utcHour, utcMinute));

describe('isWorkingHoursTime', () => {
  it('accepts HH:mm and rejects everything else', () => {
    expect(isWorkingHoursTime('00:00')).toBe(true);
    expect(isWorkingHoursTime('23:59')).toBe(true);
    expect(isWorkingHoursTime('9:00')).toBe(false);
    expect(isWorkingHoursTime('24:00')).toBe(false);
    expect(isWorkingHoursTime('09:60')).toBe(false);
    expect(isWorkingHoursTime('09:00:00')).toBe(false);
  });

  it('converts to minutes since midnight', () => {
    expect(workingTimeToMinutes('00:00')).toBe(0);
    expect(workingTimeToMinutes('09:30')).toBe(570);
    expect(workingTimeToMinutes('23:59')).toBe(1439);
  });
});

describe('isOpenNow', () => {
  it('is open inside a same-day shift (Istanbul 12:00 = UTC 09:00)', () => {
    expect(isOpenNow([thursday('09:00', '23:00')], at(9, 0))).toBe(true);
  });

  it('is closed before opening and after closing', () => {
    expect(isOpenNow([thursday('09:00', '23:00')], at(5, 59))).toBe(false);
    expect(isOpenNow([thursday('09:00', '23:00')], at(20, 1))).toBe(false);
  });

  it('reads the hours in Istanbul wall-clock, not UTC', () => {
    // 23:30 Istanbul = 20:30 UTC: still inside 09:00→23:59.
    expect(isOpenNow([thursday('09:00', '23:59')], at(20, 30))).toBe(true);
  });

  it('treats opens == closes as the 24-hour shift', () => {
    expect(isOpenNow([thursday('00:00', '00:00')], at(12, 0))).toBe(true);
  });

  it('covers the overnight shift on its late side (same day) and early side (next day)', () => {
    // Thursday 22:00 → 02:00: 23:00 Thursday is open, 01:00 *Friday* is open too.
    expect(isOpenNow([thursday('22:00', '02:00')], at(20, 0))).toBe(true);
    expect(isOpenNow([thursday('22:00', '02:00')], at(22, 0))).toBe(true); // Friday 01:00 Istanbul
  });

  it('stays closed on the day marked closed', () => {
    expect(isOpenNow([thursday('09:00', '23:00', false)], at(9, 0))).toBe(false);
  });

  it('answers false when no rule covers the day', () => {
    // Friday 11 Dec (day 4) has no entry; Thursday's hours must not leak into it beyond the overnight tail.
    expect(isOpenNow([thursday('09:00', '23:00')], at(9, 30, 11))).toBe(false); // Friday 12:30 Istanbul
  });
});

describe('nextOpening', () => {
  it('finds today’s later opening', () => {
    // Istanbul 07:00, opens 09:00 today.
    expect(nextOpening([thursday('09:00', '23:00')], at(4, 0))).toEqual({ day: 3, opens: '09:00' });
  });

  it('skips to the next open day when today’s opening has passed', () => {
    // Istanbul 23:00 on Thursday; next entry is Monday 09:00.
    const monday: WorkingHours = { day: 0, opens: '09:00', closes: '23:00', isOpen: true };
    expect(nextOpening([thursday('09:00', '23:00'), monday], at(20, 0))).toEqual({ day: 0, opens: '09:00' });
  });

  it('answers null when the restaurant never opens', () => {
    expect(nextOpening([thursday('09:00', '23:00', false)], at(12, 0))).toBeNull();
  });
});
