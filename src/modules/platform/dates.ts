/** Calendar dates travel as `YYYY-MM-DD` and are stored as midnight UTC. */

const DAY = 24 * 60 * 60 * 1000;
export const toDay = (d: Date) => d.toISOString().slice(0, 10);
export const fromDay = (day: string) => new Date(`${day}T00:00:00Z`);
/** False for days that do not exist: JavaScript reads 30 February as 2 March. */
export const isRealDay = (day: string) => {
  const d = fromDay(day);
  return !Number.isNaN(d.getTime()) && toDay(d) === day;
};
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
