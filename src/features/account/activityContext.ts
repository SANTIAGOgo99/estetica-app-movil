import { createContext, useContext } from 'react';
import type { Appointment } from '../appointments/model';
export type ClientActivity = { data: Appointment[] | null; loading: boolean; error: string | null; upcomingCount: number; refresh: () => void };
export const ActivityContext = createContext<ClientActivity>({ data: null, loading: false, error: null, upcomingCount: 0, refresh: () => {} });
export const useClientActivity = () => useContext(ActivityContext);
