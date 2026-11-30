import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { usePathname } from 'expo-router';
import { useAuth } from '../auth/AuthProvider';
import { apiRequest } from '../api/client';
import { decodeAppointments, type Appointment } from '../appointments/model';
import { countFutureAppointments } from '../appointments/activity';
import { ActivityContext } from './activityContext';

export function ClientActivityProvider({ children }: PropsWithChildren) {
  const { token } = useAuth();
  return <ActivitySession key={token ?? 'guest'} token={token}>{children}</ActivitySession>;
}
function ActivitySession({ token, children }: PropsWithChildren<{ token: string | null }>) {
  const [data, setData] = useState<Appointment[] | null>(null), [loading, setLoading] = useState(!!token), [error, setError] = useState<string | null>(null), [upcomingCount, setCount] = useState(0);
  const rows = useRef<Appointment[]>([]), mounted = useRef(true), working = useRef(false), controller = useRef<AbortController | null>(null);
  const pathname = usePathname();
  const refresh = useCallback(async () => {
    if (!token || working.current || !mounted.current) return;
    working.current = true;
    const request = new AbortController(); controller.current = request;
    try {
      const result = decodeAppointments(await apiRequest('/appointments/my', { token, signal: request.signal }));
      if (!mounted.current || request.signal.aborted) return;
      rows.current = result; setData(result); setCount(countFutureAppointments(result, Date.now())); setError(null);
    } catch (e) { if (mounted.current && !request.signal.aborted) setError(e instanceof Error ? e.message : 'No se pudo actualizar tu agenda.'); }
    finally { working.current = false; if (mounted.current) setLoading(false); }
  }, [token]);
  useEffect(() => {
    mounted.current = true;
    if (!token) return () => { mounted.current = false; };
    const listener = AppState.addEventListener('change', state => { if (state === 'active') { setCount(countFutureAppointments(rows.current, Date.now())); void refresh(); } });
    const clock = setInterval(() => { if (AppState.currentState === 'active' || AppState.currentState === null) setCount(countFutureAppointments(rows.current, Date.now())); }, 1000);
    const poll = setInterval(() => { if (AppState.currentState === 'active' || AppState.currentState === null) void refresh(); }, 60000);
    return () => { mounted.current = false; controller.current?.abort(); listener.remove(); clearInterval(clock); clearInterval(poll); };
  }, [refresh, token]);
  useEffect(() => { const task = setTimeout(() => { void refresh(); }, 0); return () => clearTimeout(task); }, [refresh, pathname]);
  const value = useMemo(() => ({ data, loading, error, upcomingCount, refresh: () => { void refresh(); } }), [data, loading, error, upcomingCount, refresh]);
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}
