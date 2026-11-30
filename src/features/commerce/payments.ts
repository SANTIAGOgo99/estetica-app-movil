import { apiRequest, object } from '../api/client.ts';
import { safePaymentUrl } from '../appointments/payments.ts';

export const paymentLabels: Record<string, string> = { creating: 'Preparando pago', pending: 'Pendiente de pago', approved: 'Pago aprobado', rejected: 'Pago rechazado', expired: 'Intento vencido', refund_pending: 'Reembolso pendiente', refunded: 'Reembolsado', review: 'En revisión con la estética' };
export const fulfillmentLabels: Record<string, string> = { awaiting_payment: 'Esperando pago', preparing: 'En preparación', ready: 'Listo para recoger', shipped: 'Enviado', delivered: 'Entregado', canceled: 'Cancelado' };
export type Payment = { id: string; kind: 'appointment' | 'products' | 'service_balance'; status: string; amount: number; fulfillment: string; checkoutUrl: string | null; date: string; expiresAt: string; snapshot: Record<string, unknown>; testMode: boolean; appointmentId?: number };
export type PaymentConfig = { enabled: boolean; testMode: boolean; pickup: boolean; delivery: boolean; shippingNote: string };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function decodePayment(value: unknown): Payment {
  const p = object(value), amount = Number(p.amount);
  if (typeof p.id !== 'string' || !uuid.test(p.id) || !['appointment', 'products', 'service_balance'].includes(String(p.kind)) || typeof p.status !== 'string' || !Object.hasOwn(paymentLabels, p.status) || p.currency !== 'MXN' || !Number.isFinite(amount) || amount <= 0 || typeof p.test_mode !== 'boolean' || typeof p.expires_at !== 'string' || !Number.isFinite(Date.parse(p.expires_at))) throw Error('No se pudo interpretar el comprobante de pago.');
  const appointmentId = Number(p.appointment_id);
  return { id: p.id, kind: p.kind as Payment['kind'], status: p.status, amount, fulfillment: typeof p.fulfillment_status === 'string' ? p.fulfillment_status : 'awaiting_payment', checkoutUrl: p.checkout_url == null ? null : safePaymentUrl(p.checkout_url), date: typeof p.created_at === 'string' ? p.created_at : '', expiresAt: p.expires_at, snapshot: object(p.snapshot), testMode: p.test_mode, ...(Number.isInteger(appointmentId) && appointmentId > 0 ? { appointmentId } : {}) };
}
export function decodePayments(value: unknown): Payment[] {
  const p = object(value);
  if (!Array.isArray(p.payments)) throw Error('No se pudieron consultar tus pagos y pedidos.');
  return p.payments.map(decodePayment);
}
export function decodeCommerceConfig(value: unknown): PaymentConfig {
  const c = object(value);
  if (typeof c.payments_enabled !== 'boolean' || typeof c.test_mode !== 'boolean' || typeof c.pickup_enabled !== 'boolean' || typeof c.delivery_enabled !== 'boolean') throw Error('No se pudo consultar la configuración de compras.');
  return { enabled: c.payments_enabled, testMode: c.test_mode, pickup: c.pickup_enabled, delivery: c.delivery_enabled, shippingNote: typeof c.shipping_note === 'string' ? c.shipping_note : 'El envío se acuerda y paga por separado.' };
}
export type CheckoutRequest = { request_key: string; expected_amount: string; accepted_policies: true; [key: string]: unknown };
export type PreparedCheckout = { kind: 'products' | 'service-balances' | 'appointments'; request: CheckoutRequest; amount: number; snapshot: Record<string, unknown> };
export async function prepareCheckout(token: string, kind: PreparedCheckout['kind'], payload: Record<string, unknown>, fetcher: typeof fetch = fetch): Promise<PreparedCheckout> {
  const q = object(await apiRequest('/payments/' + kind + '/quote', { token, method: 'POST', body: { ...payload, accepted_policies: true } }, fetcher));
  if (typeof q.request_key !== 'string' || !uuid.test(q.request_key) || !Number.isFinite(Number(q.amount)) || Number(q.amount) <= 0) throw Error('La cotización está incompleta. Vuelve a consultar el importe.');
  const snapshot = object(q.snapshot);
  if (kind === 'products') {
    if (!Array.isArray(snapshot.items) || !Array.isArray(payload.items) || snapshot.items.length !== payload.items.length || snapshot.delivery_method !== payload.delivery_method) throw Error('La cotización no corresponde a los productos o la entrega elegida.');
    const expected = payload.items.map(item => { const p = object(item); return String(p.product_id) + ':' + String(p.quantity); }).sort();
    const actual = snapshot.items.map(item => { const p = object(item); if (typeof p.name !== 'string' || !Number.isFinite(Number(p.unit_price)) || Number(p.unit_price) < 0) throw Error('La cotización contiene un producto incompleto.'); return String(p.product_id) + ':' + String(p.quantity); }).sort();
    if (JSON.stringify(expected) !== JSON.stringify(actual)) throw Error('La cotización contiene otros productos. Revisa tu carrito.');
  } else if (Number(snapshot.appointment_id ?? object(snapshot.original_appointment ?? {}).id) !== Number(payload.appointment_id)) throw Error('La cotización no corresponde a esta cita.');
  return { kind, amount: Number(q.amount), snapshot: object(q.snapshot), request: { ...payload, accepted_policies: true, request_key: q.request_key, expected_amount: Number(q.amount).toFixed(2) } };
}
export async function startCheckout(token: string, quote: PreparedCheckout, fetcher: typeof fetch = fetch) {
  const value = object(await apiRequest('/payments/' + quote.kind, { token, method: 'POST', body: quote.request }, fetcher));
  const payment = decodePayment(value.payment);
  const expectedKind = quote.kind === 'products' ? 'products' : quote.kind === 'appointments' ? 'appointment' : 'service_balance';
  if (!payment.testMode || payment.kind !== expectedKind || Math.round(payment.amount * 100) !== Math.round(quote.amount * 100)) throw Error('El comprobante no corresponde al pago de prueba aceptado. Consulta tus pagos antes de reintentar.');
  return payment;
}
export async function verifyPayment(token: string, id: string, fetcher: typeof fetch = fetch) {
  if (!uuid.test(id)) throw Error('La referencia de pago no es válida.');
  const value = object(await apiRequest('/payments/' + id + '/reconcile', { token, method: 'POST', body: {} }, fetcher));
  const payment = decodePayment(value.payment);
  if (payment.id !== id) throw Error('La referencia recibida no corresponde al pago consultado.');
  return payment;
}
