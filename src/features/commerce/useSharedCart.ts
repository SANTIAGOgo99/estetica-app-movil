import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { jwtDecode } from 'jwt-decode';
import { CartSession } from './cartSession';
import { apiRequest } from '../api/client';
import { cartStorage } from '../../infrastructure/commerce/cartStorage';

const empty = { cart: null, busy: false, pending: false, error: null };
const emptySnapshot = () => empty;
const emptySubscribe = () => () => {};
export function useSharedCart(token: string | null) {
  const session = useMemo(() => {
    if (!token) return null;
    let id: number;
    try { id = Number(jwtDecode<{ id: unknown }>(token).id); } catch { return null; }
    if (!Number.isSafeInteger(id) || id < 1) return null;
    return new CartSession('user-' + id,
      (path, body) => apiRequest(path, { token, ...(body ? { method: 'POST', body } : {}) }),
      cartStorage,
      () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.floor(Math.random() * 16); return (c === 'x' ? r : (r & 3) | 8).toString(16);
      }));
  }, [token]);
  const state = useSyncExternalStore(session?.subscribe ?? emptySubscribe, session?.snapshot ?? emptySnapshot, emptySnapshot);
  useEffect(() => {
    if (!session) return;
    session.activate(); void session.refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void session.refresh(); });
    return () => { listener.remove(); session.dispose(); };
  }, [session]);
  return { ...state, session, lines: state.cart?.lines ?? [] };
}
