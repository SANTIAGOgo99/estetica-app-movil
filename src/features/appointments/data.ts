import { useClientActivity } from '../account/activityContext';
export * from "./model";
export { reserveAppointment } from "./client";
export function useAppointments() {
  return useClientActivity();
}
