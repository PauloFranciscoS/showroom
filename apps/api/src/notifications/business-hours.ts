export type DayHours = { open: string; close: string };
/** 0=domingo … 6=sábado */
export type BusinessHoursMap = Record<string, DayHours>;

export const DEFAULT_BUSINESS_HOURS: BusinessHoursMap = {
  '1': { open: '08:00', close: '22:00' },
  '2': { open: '08:00', close: '22:00' },
  '3': { open: '08:00', close: '22:00' },
  '4': { open: '08:00', close: '22:00' },
  '5': { open: '08:00', close: '22:00' },
  '6': { open: '08:00', close: '22:00' },
};

function zonedParts(date: Date, timeZone: string) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = Object.fromEntries(
    dtf.formatToParts(date).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]),
  );
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: weekdayMap[parts.weekday!] ?? 0,
  };
}

function parseHm(hm: string) {
  const [h, m] = hm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Converte data civil no fuso para Date UTC aproximado (suficiente para agendamento). */
function zonedCivilToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const parts = zonedParts(utcGuess, timeZone);
  const asMinutes = parts.hour * 60 + parts.minute;
  const want = hour * 60 + minute;
  const deltaMin = want - asMinutes;
  return new Date(utcGuess.getTime() + deltaMin * 60_000);
}

export function isWithinBusinessHours(
  date: Date,
  hours: BusinessHoursMap | null | undefined,
  timeZone: string,
): boolean {
  const map = hours && Object.keys(hours).length ? hours : DEFAULT_BUSINESS_HOURS;
  const p = zonedParts(date, timeZone);
  const day = map[String(p.weekday)];
  if (!day) return false;
  const mins = p.hour * 60 + p.minute;
  return mins >= parseHm(day.open) && mins < parseHm(day.close);
}

/**
 * Se `desired` estiver dentro do horário, devolve-o.
 * Senão, próximo instante de abertura.
 * Se o resultado for >= `deadline`, devolve null.
 */
export function adjustToBusinessHours(
  desired: Date,
  hours: BusinessHoursMap | null | undefined,
  timeZone: string,
  deadline: Date,
): Date | null {
  const map = hours && Object.keys(hours).length ? hours : DEFAULT_BUSINESS_HOURS;
  let candidate = desired;

  for (let i = 0; i < 14; i++) {
    if (candidate.getTime() >= deadline.getTime()) return null;
    if (isWithinBusinessHours(candidate, map, timeZone)) {
      return candidate.getTime() >= deadline.getTime() ? null : candidate;
    }
    const p = zonedParts(candidate, timeZone);
    const today = map[String(p.weekday)];
    const mins = p.hour * 60 + p.minute;

    if (today && mins < parseHm(today.open)) {
      candidate = zonedCivilToUtc(
        timeZone,
        p.year,
        p.month,
        p.day,
        Math.floor(parseHm(today.open) / 60),
        parseHm(today.open) % 60,
      );
      continue;
    }

    // próximo dia com horário
    const next = new Date(candidate.getTime() + 24 * 60 * 60 * 1000);
    const np = zonedParts(next, timeZone);
    for (let d = 0; d < 7; d++) {
      const probe = new Date(next.getTime() + d * 24 * 60 * 60 * 1000);
      const pp = zonedParts(probe, timeZone);
      const dayHours = map[String(pp.weekday)];
      if (!dayHours) continue;
      candidate = zonedCivilToUtc(
        timeZone,
        pp.year,
        pp.month,
        pp.day,
        Math.floor(parseHm(dayHours.open) / 60),
        parseHm(dayHours.open) % 60,
      );
      break;
    }
  }

  return null;
}
