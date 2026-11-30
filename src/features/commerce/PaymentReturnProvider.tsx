import { useEffect, useMemo, useRef, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AppState, Keyboard, Modal, Platform, Text, View } from 'react-native';
import { jwtDecode } from 'jwt-decode';
import { Body, Button, Icon, Row, money, s } from '../../components/ui';
import { colors } from '../../theme';
import { useAuth } from '../auth/AuthProvider';
import { useFlow } from '../interfaces/Flow';
import { useClientActivity } from '../account/activityContext';
import { apiRequest } from '../api/client';
import { appointmentDate } from '../appointments/model';
import { PaymentReturnSession, type PaymentReturnState } from './paymentReturn';
import { PaymentReturnContext } from './paymentReturnContext';
import { paymentReturnStorage } from '../../infrastructure/commerce/paymentReturnStorage';

const empty: PaymentReturnState = { id: null, receipt: null, checking: false, error: null };
const emptySnapshot = () => empty;
const emptySubscribe = () => () => {};
export function PaymentReturnProvider({ children }: PropsWithChildren) {
  const { token } = useAuth();
  return <ReturnSession key={token ?? 'guest'} token={token}>{children}</ReturnSession>;
}
function ReturnSession({ token, children }: PropsWithChildren<{ token: string | null }>) {
  const flow = useFlow(), activity = useClientActivity();
  const session = useMemo(() => {
    if (!token) return null;
    try {
      const id = Number(jwtDecode<{ id: unknown }>(token).id);
      if (!Number.isInteger(id) || id < 1) return null;
      return new PaymentReturnSession('user-' + id, (path, method) => apiRequest(path, { token, method, ...(method === 'POST' ? { body: {} } : {}) }), paymentReturnStorage);
    } catch { return null; }
  }, [token]);
  const state = useSyncExternalStore(session?.subscribe ?? emptySubscribe, session?.snapshot ?? emptySnapshot, emptySnapshot);
  const latest = useRef({ flow, activity });
  useEffect(() => { latest.current = { flow, activity }; }, [flow, activity]);
  useEffect(() => {
    if (!session) return;
    session.activate(); void session.resume();
    const resume = () => { void session.resume(); };
    const listener = AppState.addEventListener('change', state => { if (state === 'active') resume(); });
    const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', resume) : null;
    if (Platform.OS === 'web') window.addEventListener('focus', resume);
    return () => { session.dispose(); listener.remove(); focus?.remove(); if (Platform.OS === 'web') window.removeEventListener('focus', resume); };
  }, [session]);
  useEffect(() => { if (state.id) void session?.resume(); }, [session, state.id]);
  const receipt = state.receipt;
  useEffect(() => {
    if (!session || !state.id || receipt) return;
    const timer = setInterval(() => { if (AppState.currentState === 'active' || AppState.currentState === null) void session.resume(); }, 4000);
    return () => clearInterval(timer);
  }, [session, state.id, receipt]);
  useEffect(() => {
    if (!receipt) return;
    Keyboard.dismiss(); latest.current.flow.refreshCart(); latest.current.activity.refresh();
  }, [receipt]);
  const context = useMemo(() => ({ track: async (id: string) => {
    if (!session) throw Error('Inicia sesión para continuar con el pago.');
    await session.begin(id);
  } }), [session]);
  async function close(showDetails: boolean) {
    if (!receipt || !session) return;
    await session.acknowledge();
    if (showDetails) flow.go(receipt.kind === 'appointment' ? 'appointments' : 'orders');
  }
  return <PaymentReturnContext.Provider value={context}>
    {children}
    <Modal visible={!!receipt} transparent animationType="fade" onRequestClose={() => { void close(false).catch(() => undefined); }}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
        {receipt && <View accessibilityViewIsModal style={[s.card, { gap: 16, width: '100%', maxWidth: 480, alignSelf: 'center' }]}>
          <Icon name="check-circle" size={42} color={colors.roseDeep} />
          <Text accessibilityRole="header" style={s.subheading}>Pago confirmado</Text>
          <Body>{receipt.kind === 'appointment' ? 'Tu anticipo fue acreditado y tu cita está confirmada.' : receipt.kind === 'products' ? 'Tu pago fue acreditado. Puedes consultar el seguimiento del pedido.' : 'El pago del saldo de tu servicio fue acreditado.'}</Body>
          <Row label="Importe acreditado" value={money(receipt.amount)} />
          {typeof receipt.snapshot.service_name === 'string' && <Row label="Servicio" value={receipt.snapshot.service_name} />}
          {typeof receipt.snapshot.stylist_name === 'string' && <Row label="Estilista" value={receipt.snapshot.stylist_name} />}
          {typeof receipt.snapshot.appointment_date === 'string' && <Row label="Fecha y hora" value={appointmentDate(receipt.snapshot.appointment_date)} />}
          <Button label={receipt.kind === 'appointment' ? 'Ver mi cita confirmada' : 'Ver mis pagos y pedidos'} onPress={() => { void close(true).catch(() => undefined); }} />
          <Button label="Continuar en la app" secondary onPress={() => { void close(false).catch(() => undefined); }} />
        </View>}
      </View>
    </Modal>
  </PaymentReturnContext.Provider>;
}
