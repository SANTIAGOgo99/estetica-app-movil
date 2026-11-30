import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { Body, Button, Card, Field, Row, TextAction, money, s } from '../../components/ui';
import { useAuth } from '../auth/AuthProvider';
import { useRemote } from '../api/useRemote';
import { apiRequest } from '../api/client';
import { type Appointment, decodeSlots } from './model';
import { Acceptance, PaymentCard, PolicyLinks } from '../commerce/PaymentViews';
import { decodeCommerceConfig, decodePayments, prepareCheckout, startCheckout, type Payment, type PreparedCheckout } from '../commerce/payments';

export function AppointmentActions({ appointment, refresh }: { appointment: Appointment; refresh: () => void }) {
  const { token } = useAuth();
  return token ? <Actions key={token + ':' + appointment.id} token={token} appointment={appointment} refresh={refresh} /> : null;
}
function Actions({ token, appointment: a, refresh }: { token: string; appointment: Appointment; refresh: () => void }) {
  const [mode, setMode] = useState<'cancel' | 'reschedule' | 'balance' | null>(null);
  const [date, setDate] = useState(''), [selected, setSelected] = useState<string | null>(null), [accepted, setAccepted] = useState(false);
  const [quote, setQuote] = useState<{ signature: string; value: PreparedCheckout } | null>(null), [own, setOwn] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const working = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const slots = useRemote(mode === 'reschedule' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `/appointments/slots?date=${date}&service_id=${a.serviceId}&appointment_id=${a.id}${a.stylistId ? '&stylist_id=' + a.stylistId : ''}` : null, token, decodeSlots);
  const config = useRemote(mode ? '/payments/config' : null, token, decodeCommerceConfig);
  const history = useRemote(mode ? '/payments/my' : null, token, decodePayments);
  const currentSlot = slots.data?.slots.find(slot => slot.date === selected && slot.available);
  const losesDeposit = a.deposit > 0 && a.minutesUntil !== undefined && a.minutesUntil < 24 * 60;
  const needsPayment = mode === 'balance' || (mode === 'reschedule' && losesDeposit && slots.data?.quote?.required === true);
  const recovered = history.data?.find(p => ['creating', 'pending'].includes(p.status) && (mode === 'balance' ? p.kind === 'service_balance' && Number(p.snapshot.appointment_id) === a.id : p.kind === 'appointment' && Number((p.snapshot.original_appointment as { id?: unknown } | null)?.id) === a.id));
  const payment = own ?? recovered;
  const payload = mode === 'balance' ? { appointment_id: a.id, expected_amount: a.remaining.toFixed(2) } : { appointment_id: a.id, service_id: a.serviceId, appointment_date: currentSlot?.date, ...(a.stylistId ? { stylist_id: a.stylistId } : {}), accepted_reschedule_loss: losesDeposit, expected_amount: (slots.data?.quote?.deposit ?? 0).toFixed(2) };
  const signature = JSON.stringify(payload), prepared = quote?.signature === signature ? quote.value : null;
  function choose(next: typeof mode) { if (working.current) return; setMode(next); setAccepted(false); setError(''); setNotice(''); setQuote(null); setOwn(null); }
  async function submit() {
    if (working.current || !accepted || (mode === 'reschedule' && !currentSlot) || (needsPayment && (!config.data?.enabled || !config.data.testMode || history.loading || history.error))) return;
    working.current = true; setBusy(true); setError('');
    try {
      if (needsPayment) {
        if (!prepared) {
          const q = await prepareCheckout(token, mode === 'balance' ? 'service-balances' : 'appointments', payload);
          if (mounted.current) setQuote({ signature, value: q });
        } else {
          const result = await startCheckout(token, prepared);
          if (mounted.current) { setOwn(result); history.refresh(); }
        }
      } else {
        await apiRequest(`/appointments/${a.id}/${mode === 'cancel' ? 'cancel' : 'reschedule'}`, { token, method: 'PATCH', body: mode === 'cancel' ? {} : payload });
        if (mounted.current) { setNotice(mode === 'cancel' ? 'La cita se canceló. El anticipo no es reembolsable.' : 'El servidor confirmó el cambio de tu cita.'); setMode(null); refresh(); }
      }
    } catch (e) { if (mounted.current) { setError(e instanceof Error ? e.message : 'No se pudo completar la operación.'); history.refresh(); slots.refresh(); } }
    finally { working.current = false; if (mounted.current) setBusy(false); }
  }
  return <>
    {a.canReschedule && <><Button label="Reagendar cita" secondary onPress={() => choose('reschedule')} /><Button label="Cancelar cita" secondary onPress={() => choose('cancel')} /></>}
    {a.status === 'completed' && a.remaining > 0 && <Button label="Pagar saldo del servicio" onPress={() => choose('balance')} />}
    {mode && <Card>
      <Text style={s.subheading}>{mode === 'cancel' ? 'Confirma la cancelación' : mode === 'balance' ? 'Saldo del servicio' : 'Cambiar fecha y hora'}</Text>
      <PolicyLinks />
      {mode === 'cancel' && <Body>Si cancelas, el anticipo no se reembolsa. Esta acción no se puede deshacer.</Body>}
      {mode === 'reschedule' && <>
        <Body>Con 24 horas o más se conserva el anticipo. Con menos de 24 horas se pierde; cuando corresponda debes pagar uno nuevo. La cita anterior se conserva hasta acreditar el nuevo pago.</Body>
        <Field label="Nueva fecha (AAAA-MM-DD)" value={date} onChangeText={value => { setDate(value); setSelected(null); setAccepted(false); }} placeholder="2026-12-01" />
        {slots.loading && <ActivityIndicator accessibilityLabel="Consultando nuevos horarios" />}
        {!!slots.error && <Body>{slots.error}</Body>}
        {slots.data && <Body>{slots.data.message}</Body>}
        {slots.data?.slots.filter(slot => slot.available).map(slot => <Button key={slot.date} secondary label={(selected === slot.date ? '✓ ' : '') + slot.time} onPress={() => { setSelected(slot.date); setAccepted(false); }} />)}
      </>}
      {payment ? <PaymentCard payment={payment} refresh={() => { history.refresh(); refresh(); }} /> : <>
        {mode === 'balance' && <Row label="Saldo consultado" value={money(a.remaining)} />}
        <Acceptance checked={accepted} onChange={setAccepted} label={mode === 'cancel' ? 'Confirmo cancelar y acepto que el anticipo no es reembolsable.' : losesDeposit && mode === 'reschedule' ? 'Acepto la pérdida del anticipo anterior y el nuevo pago cuando corresponda.' : 'He leído y acepto las condiciones de este cambio o pago.'} />
        {prepared && <Row label="Importe confirmado por el servidor" value={money(prepared.amount)} />}
        <Button label={needsPayment ? prepared ? 'Crear pago de prueba' : 'Consultar importe de prueba' : mode === 'cancel' ? 'Confirmar cancelación' : 'Confirmar cambio de horario'} loading={busy} disabled={!accepted || (mode === 'reschedule' && !currentSlot) || (needsPayment && (!config.data?.enabled || !config.data.testMode || history.loading || !!history.error))} onPress={() => void submit()} />
      </>}
      <TextAction label="Volver sin cambios" onPress={() => choose(null)} />
    </Card>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {!!notice && <Body>{notice}</Body>}
  </>;
}
