import type { Appointment } from './model.ts';
const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export function mexicoWallTime(now: number) { return formatter.format(new Date(now)).replace(' ', 'T'); }
export function futureAppointment(item: Pick<Appointment, 'date' | 'status' | 'phase'>, now: number): boolean {
  if (!['pending', 'confirmed'].includes(item.status) || !['pending', 'confirmed'].includes(item.phase)) return false;
  const date = item.date.replace(' ', 'T');
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(date)) return Number.isFinite(Date.parse(date)) && Date.parse(date) > now;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date)) return false;
  return date.padEnd(19, ':00').slice(0, 19) > mexicoWallTime(now);
}
export function countFutureAppointments(items: Pick<Appointment, 'date' | 'status' | 'phase'>[], now: number) { return items.filter(item => futureAppointment(item, now)).length; }
