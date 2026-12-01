import { Temporal } from "@js-temporal/polyfill";

export function dayInZone(now: Date, timezone: string) {
  return Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(timezone).toPlainDate().toString();
}

export function validZone(timezone: string) {
  try {
    if (/^[+-]/.test(timezone)) return false;
    dayInZone(new Date(), timezone);
    return true;
  } catch { return false; }
}

export function addDays(day: string, days: number) {
  return Temporal.PlainDate.from(day).add({ days }).toString();
}

export function tomorrowWindow(now: Date, timezone: string, minimumDay?: string) {
  const tomorrow = addDays(dayInZone(now, timezone), 1);
  const date = minimumDay && minimumDay > tomorrow ? minimumDay : tomorrow;
  return openWindow(date, timezone);
}

function windowTime(day: string, timezone: string, minute: number) {
  const date = Temporal.PlainDate.from(day);
  return Number(date.toPlainDateTime({ hour: minute >= 30 ? 9 : 8, minute: (minute + 30) % 60 })
    .toZonedDateTime(timezone).epochMilliseconds);
}

function openWindow(day: string, timezone: string) {
  const minute = Math.floor(Math.random() * 10);
  return new Date(windowTime(day, timezone, minute)).toISOString();
}

export function withinWindow(now: Date, timezone: string) {
  const local = Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(timezone);
  const minute = local.hour * 60 + local.minute;
  return minute >= 8 * 60 + 30 && minute < 9 * 60 + 30;
}

export function firstWindow(now: Date, timezone: string) {
  const day = dayInZone(now, timezone);
  const proposed = Math.max(now.getTime(), windowTime(day, timezone, Math.floor(Math.random() * 10)));
  return proposed < windowTime(day, timezone, 60)
    ? new Date(proposed).toISOString()
    : tomorrowWindow(now, timezone);
}

export function sendSpacing(now: Date) {
  return new Date(now.getTime() + (240 + Math.floor(Math.random() * 301)) * 1000).toISOString();
}
