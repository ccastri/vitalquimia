// Período de las métricas de /admin/campanas, en hora de Colombia. 1 = solo hoy.
export const PERIODS = [1, 7, 14, 30, 90] as const;

const bogotaDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(d);

/** Días válidos (por defecto 7) y fechas "AAAA-MM-DD" desde/hasta. */
export function periodRange(dias: unknown, now = new Date()) {
  const d = PERIODS.find((p) => String(p) === String(dias)) ?? 7;
  return { dias: d, since: bogotaDay(new Date(now.getTime() - (d - 1) * 86_400_000)), until: bogotaDay(now) };
}
