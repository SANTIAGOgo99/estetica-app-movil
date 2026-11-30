import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodePayment, decodePayments, decodeCommerceConfig, prepareCheckout, startCheckout, verifyPayment } from '../src/features/commerce/payments.ts';
process.env.EXPO_PUBLIC_API_URL = 'https://api.example.test/api';
const id = '11111111-2222-4333-8444-555555555555';
const payment = { id, kind: 'products', status: 'pending', amount: '240.00', currency: 'MXN', snapshot: { items: [{ product_id: 3, name: 'Champú', quantity: 2, unit_price: '120.00' }], delivery_method: 'delivery', shipping_paid_separately: true }, checkout_url: 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=test', expires_at: '2026-12-01T18:00:00Z', test_mode: true, fulfillment_status: 'awaiting_payment' };
const response = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
test('payment status and fulfillment remain distinct, including purchases made by another client platform', () => {
  const [p] = decodePayments({ payments: [{ ...payment, status: 'approved', fulfillment_status: 'preparing' }] });
  assert.equal(p.status, 'approved'); assert.equal(p.fulfillment, 'preparing');
  assert.equal(p.snapshot.shipping_paid_separately, true);
  assert.throws(() => decodePayment({ ...payment, currency: 'USD' }));
  assert.throws(() => decodePayment({ ...payment, checkout_url: 'https://evil.invalid/checkout/' }));
  assert.equal(decodeCommerceConfig({ payments_enabled: true, test_mode: false, pickup_enabled: true, delivery_enabled: false }).testMode, false);
});
test('a retry keeps the server quote key and amount and never approves by returning from checkout', async () => {
  const calls = [], token = 'test-token';
  const fetcher = async (url, options) => {
    const body = JSON.parse(options.body); calls.push({ url, body, authorization: options.headers.Authorization });
    return response(url.endsWith('/quote') ? { request_key: id, amount: '240.00', snapshot: payment.snapshot } : { payment });
  };
  const quote = await prepareCheckout(token, 'products', { items: [{ product_id: 3, quantity: 2 }], delivery_method: 'delivery', accepted_external_shipping: true, expected_amount: '200.00' }, fetcher);
  assert.equal(quote.amount, 240);
  assert.equal((await startCheckout(token, quote, fetcher)).status, 'pending');
  await startCheckout(token, quote, fetcher);
  assert.deepEqual(calls[1].body, calls[2].body);
  assert.equal(calls[1].body.request_key, id); assert.equal(calls[1].body.expected_amount, '240.00');
  assert.equal(calls[1].authorization, 'Bearer test-token');
});
test('verification trusts only the matching backend receipt and rejects a real-money checkout', async () => {
  const quote = { kind: 'products', amount: 240, snapshot: {}, request: { request_key: id, expected_amount: '240.00', accepted_policies: true } };
  await assert.rejects(() => startCheckout('t', quote, async () => response({ payment: { ...payment, test_mode: false } })), /prueba/);
  await assert.rejects(() => verifyPayment('t', id, async () => response({ payment: { ...payment, id: '99999999-2222-4333-8444-555555555555' } })), /referencia/);
  const p = await verifyPayment('t', id, async (url, options) => { assert.ok(url.endsWith('/reconcile')); assert.equal(options.method, 'POST'); return response({ payment: { ...payment, status: 'approved' } }); });
  assert.equal(p.status, 'approved');
});
