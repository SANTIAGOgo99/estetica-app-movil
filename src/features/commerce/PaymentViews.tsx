import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import { Body, Button, Card, Icon, Row, TextAction, money, s } from '../../components/ui';
import { useAuth } from '../auth/AuthProvider';
import { useFlow } from '../interfaces/Flow';
import { appointmentDate } from '../appointments/model';
import { type Payment, fulfillmentLabels, paymentLabels, verifyPayment } from './payments';
import { usePaymentReturn } from './paymentReturnContext';

export function PolicyLinks() {
  const [error, setError] = useState('');
  async function open(path: string) { try { await Linking.openURL('https://esteticaa-frontend-ten.vercel.app/' + path); } catch { setError('No se pudo abrir el documento. Revisa tu conexión.'); } }
  return <View><TextAction label="Leer términos y condiciones" onPress={() => void open('terminos')} /><TextAction label="Leer política de cancelaciones y anticipos" onPress={() => void open('cancelaciones')} /><TextAction label="Leer aviso de privacidad" onPress={() => void open('privacidad')} />{!!error && <Body>{error}</Body>}</View>;
}
export function Acceptance({ checked, onChange, label = 'He leído y acepto los términos y las políticas.' }: { checked: boolean; onChange: (checked: boolean) => void; label?: string }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={[s.row, { minHeight: 48 }]}><Icon name={checked ? 'check-square' : 'square'} /><Text style={[s.body, { flex: 1 }]}>{label}</Text></Pressable>;
}
export function PaymentCard({ payment: initial, refresh }: { payment: Payment; refresh: () => void }) {
  const { token } = useAuth();
  return <PaymentCardSession key={token + ':' + initial.id} token={token} payment={initial} refresh={refresh} />;
}
function PaymentCardSession({ token, payment: initial, refresh }: { token: string | null; payment: Payment; refresh: () => void }) {
  const flow = useFlow();
  const paymentReturn = usePaymentReturn();
  const [updated, setUpdated] = useState<{ base: Payment; payment: Payment } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const payment = updated?.base === initial ? updated.payment : initial;
  const current = useRef(payment), mounted = useRef(true), working = useRef(false), refreshRef = useRef(refresh), cartRefresh = useRef(flow.refreshCart);
  useEffect(() => { current.current = payment; refreshRef.current = refresh; cartRefresh.current = flow.refreshCart; }, [payment, refresh, flow.refreshCart]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const verify = useCallback(async () => {
    if (!token || working.current) return;
    working.current = true; setBusy(true); setError('');
    try {
      const result = await verifyPayment(token, initial.id);
      if (!mounted.current) return;
      setUpdated({ base: initial, payment: result });
      // Only the backend removes purchased quantities and changes inventory.
      if (result.status === 'approved') cartRefresh.current();
      refreshRef.current();
    } catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : 'No se pudo verificar el pago.'); }
    finally { working.current = false; if (mounted.current) setBusy(false); }
  }, [token, initial]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => { if (state === 'active' && ['creating', 'pending', 'refund_pending'].includes(current.current.status)) void verify(); });
    return () => listener.remove();
  }, [verify]);
  async function open() { try { if (payment.testMode && payment.checkoutUrl) { await paymentReturn.track(payment.id); await Linking.openURL(payment.checkoutUrl); } } catch { setError('No se pudo abrir Mercado Pago. Puedes reintentar desde este comprobante.'); } }
  const snapshot = payment.snapshot;
  return <Card>
    <Text style={s.subheading}>{payment.kind === 'products' ? 'Pedido de productos' : payment.kind === 'appointment' ? 'Anticipo de cita' : 'Saldo de servicio'}</Text>
    <View style={s.row}><Icon name={payment.status === 'approved' ? 'check-circle' : payment.status === 'rejected' ? 'x-circle' : 'clock'} /><Body>{paymentLabels[payment.status]}</Body></View>
    <Row label="Importe del pago" value={money(payment.amount)} />
    {typeof snapshot.service_name === 'string' && <Row label="Servicio" value={snapshot.service_name} />}
    {typeof snapshot.stylist_name === 'string' && <Row label="Estilista" value={snapshot.stylist_name} />}
    {typeof snapshot.appointment_date === 'string' && <Row label="Fecha y hora" value={appointmentDate(snapshot.appointment_date)} />}
    {payment.kind === 'products' && <><Row label="Estado del pedido" value={fulfillmentLabels[payment.fulfillment] ?? payment.fulfillment} /><Row label="Entrega" value={snapshot.delivery_method === 'delivery' ? 'Envío a domicilio' : 'Recoger en la estética'} />{typeof snapshot.shipping_note === 'string' && <Body>{snapshot.shipping_note}</Body>}</>}
    {payment.testMode && <Body muted>Modo de prueba. Utiliza solo tarjetas ficticias; no se cobra dinero real.</Body>}
    <Body muted>Referencia: {payment.id}</Body>
    {payment.checkoutUrl && payment.testMode && ['creating', 'pending'].includes(payment.status) && <Button label="Pagar en Mercado Pago" icon="external-link" onPress={() => void open()} />}
    <Button label="Verificar pago" secondary loading={busy} onPress={() => void verify()} />
    <Body muted>Regresar de Mercado Pago no confirma el pago. El estado se comprueba con el servidor.</Body>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </Card>;
}
