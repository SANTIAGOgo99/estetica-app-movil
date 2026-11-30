import { object } from '../api/client.ts';
export type Stylist = { id: number; name: string };
export function decodeBookingStaff(value: unknown): Stylist[] {
  const response = object(value);
  if (!Array.isArray(response.staff)) throw Error('No se pudo consultar el equipo de estilistas.');
  const ids = new Set<number>();
  return response.staff.map(value => {
    const person = object(value), id = Number(person.user_id);
    if (!Number.isInteger(id) || id <= 0 || ids.has(id) || typeof person.full_name !== 'string' || !person.full_name.trim()) throw Error('La información del estilista está incompleta.');
    ids.add(id); return { id, name: person.full_name.trim() };
  });
}
