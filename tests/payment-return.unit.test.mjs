import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PaymentReturnSession } from '../src/features/commerce/paymentReturn.ts';
const id = '11111111-2222-4333-8444-555555555555';
const payment = (status, appointmentId = null) => ({ id, kind: 'appointment', status, amount: '45.00', currency: 'MXN', snapshot: { service_name: 'Corte', appointment_date: '2026-12-01T11:00:00' }, expires_at: '2026-12-01T18:00:00Z', test_mode: true, appointment_id: appointmentId, checkout_url: null });
function storage() { const data = new Map(); return { data, read: async owner => data.get(owner) ?? null, save: async (owner, value) => { if (value === null) data.delete(owner); else data.set(owner, value); } }; }
test('restart restores the exact payment and confirms only the accredited backend receipt', async () => {
  const disk = storage(); let approved = false; const calls = [];
  const request = async (path, method) => { calls.push({ path, method }); return { payment: payment(approved ? 'approved' : 'pending', approved ? 99 : null) }; };
  const first = new PaymentReturnSession('user-1', request, disk); await first.begin(id); first.dispose();
  const restored = new PaymentReturnSession('user-1', request, disk);
  await restored.resume(); assert.equal(restored.snapshot().receipt, null);
  assert.equal(restored.snapshot().id, id);
  approved = true; await restored.resume();
  assert.equal(restored.snapshot().receipt.appointmentId, 99);
  assert.ok(calls.every(c => c.path === '/payments/' + id || c.path === '/payments/' + id + '/reconcile'));
  await restored.acknowledge();
  const reopened = new PaymentReturnSession('user-1', request, disk); await reopened.resume(); assert.equal(reopened.snapshot().receipt, null);
});
test('another account and late responses cannot show the previous customer payment', async () => {
  const disk = storage(); await disk.save('user-1', id);
  const another = new PaymentReturnSession('user-2', async () => { throw Error('Must not query another owner'); }, disk);
  await another.resume(); assert.equal(another.snapshot().id, null);
  let finish;
  const old = new PaymentReturnSession('user-1', async () => new Promise(resolve => { finish = resolve; }), disk);
  const request = old.resume(); await new Promise(resolve => setImmediate(resolve)); old.dispose();
  finish({ payment: payment('approved', 99) }); await request;
  assert.equal(old.snapshot().receipt, null);
});
test('an approved payment without a confirmed appointment and a failed verification never become success', async () => {
  const disk = storage(); let fail = true, appointmentId = null;
  const session = new PaymentReturnSession('user-1', async () => { if (fail) throw Error('Sin conexión'); return { payment: payment('approved', appointmentId) }; }, disk);
  await session.begin(id); await session.resume();
  assert.equal(session.snapshot().receipt, null); assert.equal(session.snapshot().id, id);
  fail = false; await session.resume(); assert.equal(session.snapshot().receipt, null);
  appointmentId = 99; await session.resume(); assert.equal(session.snapshot().receipt.appointmentId, 99);
});
