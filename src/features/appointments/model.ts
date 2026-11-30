import { object } from "../api/client.ts";
import { futureAppointment } from './activity.ts';
export type Appointment = {
  id: number;
  serviceId: number;
  service: string;
  date: string;
  status: string;
  phase: string;
  price: number;
  deposit: number;
  duration: number;
  remaining: number;
  stylistName?: string;
  stylistId?: number;
  canReschedule: boolean;
  minutesUntil?: number;
};
export type Slot = {
  time: string;
  date: string;
  available: boolean;
  reason: string;
};
export type BookingQuote = {
  required: boolean;
  total: number;
  deposit: number;
  remaining: number;
  percentage: number;
};
export function decodeBookingQuote(response: Record<string, unknown>): BookingQuote | undefined {
  if (response.deposit_required === undefined) return undefined;
  const total=Number(response.total_amount),deposit=Number(response.deposit_amount),remaining=Number(response.remaining_amount),percentage=Number(response.deposit_percentage);
  if (typeof response.deposit_required !== 'boolean' || ![total,deposit,remaining,percentage].every(Number.isFinite) || total<0 || deposit<0 || remaining<0 || percentage<0 || percentage>100 || Math.round(total*100)!==Math.round(deposit*100)+Math.round(remaining*100) || response.deposit_required!==(deposit>0)) throw Error('El importe del anticipo está incompleto. Vuelve a consultar los horarios.');
  return {required:response.deposit_required,total,deposit,remaining,percentage};
}
export function decodeAppointments(value: unknown): Appointment[] {
  const response = object(value);
  if (!Array.isArray(response.appointments))
    throw Error("No se pudo interpretar tu agenda.");
  return response.appointments.map((value) => {
    const item = object(value);
    if (
      !Number.isInteger(Number(item.id)) ||
      typeof item.appointment_date !== "string" ||
      typeof item.status !== "string" ||
      !Number.isFinite(Number(item.total_amount))
    )
      throw Error("La información de una cita está incompleta.");
    return {
      id: Number(item.id),
      serviceId: Number(item.service_id),
      service: typeof item.servicio === "string" ? item.servicio : "Servicio",
      date: item.appointment_date,
      status: item.status,
      phase:
        typeof item.calendar_status === "string"
          ? item.calendar_status
          : item.status,
      price: Number(item.total_amount),
      deposit: Number(item.deposit_amount) || 0,
      duration: Number(item.duration_minutes) || 0,
      remaining: Number.isFinite(Number(item.remaining_amount)) && item.remaining_amount != null ? Math.max(0, Number(item.remaining_amount)) : Math.max(0, Number(item.total_amount) - (Number(item.deposit_amount) || 0)),
      stylistName: typeof item.stylist_name === 'string' ? item.stylist_name : undefined,
      stylistId: Number.isInteger(Number(item.stylist_id)) && Number(item.stylist_id) > 0 ? Number(item.stylist_id) : undefined,
      canReschedule: item.can_reschedule === true,
      minutesUntil: item.minutes_until_appointment != null && Number.isFinite(Number(item.minutes_until_appointment)) ? Number(item.minutes_until_appointment) : undefined,
    };
  });
}
export function decodeSlots(value: unknown): {
  slots: Slot[];
  message: string;
  quote?: BookingQuote;
} {
  const response = object(value);
  const availableOnly = response.all_slots === undefined;
  const slots = availableOnly ? response.available_slots : response.all_slots;
  if (!Array.isArray(slots))
    throw Error("No pudimos interpretar los horarios disponibles.");
  const quote=decodeBookingQuote(response);
  return {
    ...(quote?{quote}:{}),
    message:
      typeof response.message === "string"
        ? response.message
        : "Selecciona un horario disponible.",
    slots: slots.map((value) => {
      const slot = object(value);
      const available = availableOnly && slot.available === undefined
        ? true
        : slot.available;
      if (
        typeof slot.time !== "string" ||
        typeof slot.appointment_date !== "string" ||
        typeof available !== "boolean"
      )
        throw Error("Un horario contiene información incompleta.");
      return {
        time: slot.time,
        date: slot.appointment_date,
        available,
        reason: typeof slot.reason === "string" ? slot.reason : "No disponible",
      };
    }),
  };
}
export const appointmentStatus = (value: string) =>
  ({
    pending: "Pendiente",
    confirmed: "Confirmada",
    canceled: "Cancelada",
    cancelled: "Cancelada",
    completed: "Completada",
    no_show: "No asistió",
    in_progress: "En atención",
    in_process: "En proceso",
    pending_review: "Pendiente de cierre",
  })[value] ?? value;
export function appointmentDate(value: string) {
  const [date, time] = value.replace("T", " ").split(" ");
  return (
    date.split("-").reverse().join("/") + (time ? " · " + time.slice(0, 5) : "")
  );
}
export function mexicoDates() {
  const now = new Date();
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = format.formatToParts(now);
  const part = (name: string) =>
    parts.find((item) => item.type === name)?.value;
  const start = new Date(
    `${part("year")}-${part("month")}-${part("day")}T12:00:00`,
  );
  return Array.from({ length: 30 }, (_, i) => {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    return (
      day.getFullYear() +
      "-" +
      String(day.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(day.getDate()).padStart(2, "0")
    );
  });
}

export function isUpcoming(item: Appointment) {
  return futureAppointment(item, Date.now());
}
export function displayedStatus(item: Appointment) {
  return appointmentStatus(
    ["in_process", "pending_review"].includes(item.phase)
      ? item.phase
      : item.status,
  );
}
