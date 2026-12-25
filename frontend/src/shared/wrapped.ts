/** The last day of a calendar that starts on `startDate` (YYYY-MM-DD) and lasts `dayCount` days. */
export function lastDay(startDate: string, dayCount: number): string {
  const [year, month, day] = startDate.split('-').map(Number)
  return new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, (day ?? 1) + dayCount - 1)).toISOString().slice(0, 10)
}

/** Today's date where the reader is, as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** A published calendar is wrapped once its last day is behind it: nothing is left to unlock. */
export function isWrapped(calendar: { status: string; start_date: string; day_count: number }, now = new Date()): boolean {
  return calendar.status === 'published' && lastDay(calendar.start_date, calendar.day_count) < localToday(now)
}
