import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { Body, Button, Card, Field, Row, money, s } from '../../components/ui';
import { useAuth } from '../auth/AuthProvider';
import { useFlow } from '../interfaces/Flow';
import { useRemote } from '../api/useRemote';
import { ApiError, object } from '../api/client';
import { cartTotal } from '../../domain/commerce/cart';
import { Acceptance, PaymentCard, PolicyLinks } from './PaymentViews';
import { decodeCommerceConfig, decodePayments, prepareCheckout, startCheckout, type Payment, type PreparedCheckout } from './payments';

const addressFields = [['recipient', 'Nombre de quien recibe'], ['phone', 'Teléfono'], ['street', 'Calle y número'], ['neighborhood', 'Colonia'], ['city', 'Municipio'], ['state', 'Estado'], ['postal_code', 'Código postal']] as const;
export function ProductCheckout() {
  const { token } = useAuth();
  return token ? <CheckoutSession key={token} token={token} /> : null;
}
function CheckoutSession({ token }: { token: string }) {
  const flow = useFlow();
  const config = useRemote('/payments/config', token, decodeCommerceConfig);
  const history = useRemote('/payments/my', token, decodePayments);
  const [delivery, setDelivery] = useState<'pickup' | 'delivery'>('pickup');
  const [address, setAddress] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState(false), [shippingAccepted, setShippingAccepted] = useState(false);
  const [prepared, setPrepared] = useState<{ fingerprint: string; quote: PreparedCheckout } | null>(null);
  const [own, setOwn] = useState<Payment | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const working = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const pending = own ?? history.data?.find(p => p.kind === 'products' && ['creating', 'pending'].includes(p.status));
  const payload = { items: flow.cart.map(line => ({ product_id: line.item.id, quantity: line.quantity })), delivery_method: delivery, ...(delivery === 'delivery' ? { address, accepted_external_shipping: shippingAccepted } : {}), expected_amount: cartTotal(flow.cart).toFixed(2) };
  const fingerprint = JSON.stringify(payload);
  const quote = prepared?.fingerprint === fingerprint ? prepared.quote : null;
  async function submit() {
    if (working.current || !accepted || !config.data?.enabled || !config.data.testMode || (delivery === 'pickup' ? !config.data.pickup : !config.data.delivery) || history.loading || history.error || flow.cartBusy || flow.cartPending || flow.cartError || !flow.cart.length || (delivery === 'delivery' && !shippingAccepted)) return;
    working.current = true; setBusy(true); setError('');
    try {
      if (!quote) {
        const result = await prepareCheckout(token, 'products', payload);
        if (mounted.current) setPrepared({ fingerprint, quote: result });
      } else {
        const result = await startCheckout(token, quote);
        if (mounted.current) { setOwn(result); history.refresh(); }
      }
    } catch (e) { if (mounted.current) { setError(e instanceof Error ? e.message : 'No se pudo preparar tu pago.'); if (e instanceof ApiError && e.status === 409) { setPrepared(null); setAccepted(false); flow.refreshCart(); } history.refresh(); } }
    finally { working.current = false; if (mounted.current) setBusy(false); }
  }
  return <>
    {(config.loading || history.loading) && <ActivityIndicator accessibilityLabel="Consultando opciones de compra" />}
    {(config.error || history.error) && <><Text accessibilityRole="alert" style={s.error}>{config.error || history.error}</Text><Button label="Reintentar consulta de compras" onPress={() => { config.refresh(); history.refresh(); }} /></>}
    {pending ? <><PaymentCard payment={pending} refresh={history.refresh} /><Button label="Actualizar opciones de compra" secondary onPress={() => { setOwn(null); setPrepared(null); setAccepted(false); history.refresh(); flow.refreshCart(); }} /></> : <>
      <Card>
        <Text style={s.subheading}>Cómo recibir tu pedido</Text>
        <Button label={delivery === 'pickup' ? '✓ Recoger en la estética' : 'Recoger en la estética'} secondary disabled={!config.data?.pickup || busy} onPress={() => { setDelivery('pickup'); setAccepted(false); }} />
        <Button label={delivery === 'delivery' ? '✓ Envío a domicilio' : 'Envío a domicilio'} secondary disabled={!config.data?.delivery || busy} onPress={() => { setDelivery('delivery'); setAccepted(false); }} />
        <Body>{config.data?.shippingNote ?? 'Consulta las condiciones de entrega antes de pagar.'}</Body>
        {delivery === 'delivery' && <>{addressFields.map(([key, label]) => <Field key={key} label={label} value={address[key] ?? ''} editable={!busy} onChangeText={value => { setAddress(previous => ({ ...previous, [key]: value })); setAccepted(false); }} />)}<Acceptance checked={shippingAccepted} onChange={setShippingAccepted} label="Acepto que el envío se acuerda y paga por separado." /></>}
      </Card>
      <Card>
        <Text style={s.subheading}>Pago de productos</Text>
        <Body>Mercado Pago está en pruebas. No utilices dinero ni tarjetas reales.</Body>
        <PolicyLinks />
        <Acceptance checked={accepted} onChange={setAccepted} />
        {quote && <>{Array.isArray(quote.snapshot.items) && quote.snapshot.items.map((value, index) => { const item = object(value); return <Row key={index} label={String(item.quantity) + ' × ' + String(item.name)} value={money(Number(item.unit_price) * Number(item.quantity))} />; })}<Row label="Total confirmado por el servidor" value={money(quote.amount)} /><Body>Revisa este total antes de continuar. El envío acordado por separado no se incluye en este pago.</Body></>}
        <Button label={quote ? 'Crear pago de prueba' : 'Consultar total actualizado'} loading={busy} disabled={!accepted || !config.data?.enabled || !config.data.testMode || !!history.error || history.loading || flow.cartBusy || flow.cartPending || !!flow.cartError || !flow.cart.length || (delivery === 'delivery' && !shippingAccepted)} onPress={() => void submit()} />
        {config.data && (!config.data.enabled || !config.data.testMode) && <Body>Los pagos de prueba no están disponibles en este momento.</Body>}
      </Card>
    </>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Button label="Ver mis pagos y pedidos" secondary onPress={() => flow.go('orders')} />
  </>;
}
