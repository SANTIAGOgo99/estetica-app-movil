import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countFutureAppointments, futureAppointment } from '../src/features/appointments/activity.ts';
import { decodeBookingStaff } from '../src/features/appointments/staff.ts';
import { isUpcoming } from '../src/features/appointments/model.ts';
const item = date => ({ date, status: 'confirmed', phase: 'confirmed' });
test('appointment count drops at each Mexico City start without relying on stale server status', () => {
  const rows = [item('2026-11-30T11:00:00'), item('2026-11-30T12:00:00'), { ...item('2026-12-01T11:00:00'), status: 'canceled' }, { ...item('2026-12-01T11:00:00'), phase: 'in_process' }];
  assert.equal(countFutureAppointments(rows, Date.parse('2026-11-30T16:59:59Z')), 2);
  assert.equal(countFutureAppointments(rows, Date.parse('2026-11-30T17:00:00Z')), 1);
  assert.equal(countFutureAppointments(rows, Date.parse('2026-11-30T18:00:00Z')), 0);
  assert.equal(futureAppointment(item('2026-11-30T17:00:00Z'), Date.parse('2026-11-30T17:00:00Z')), false);
  assert.equal(futureAppointment(item('invalid'), Date.now()), false);
});
test('upcoming predicate remains safe as an Array.find callback', () => {
  const past = item('2000-01-01T11:00:00'), future = item('2099-01-01T11:00:00');
  assert.equal([past, future].find(isUpcoming), future);
});
test('stylist list preserves current server IDs and names and rejects ambiguous duplicates', () => {
  assert.deepEqual(decodeBookingStaff({ staff: [{ user_id: 21, full_name: 'Ana Actualizada' }] }), [{ id: 21, name: 'Ana Actualizada' }]);
  assert.deepEqual(decodeBookingStaff({ staff: [] }), []);
  assert.throws(() => decodeBookingStaff({ staff: [{ user_id: 21, full_name: 'Ana' }, { user_id: 21, full_name: 'Otra' }] }));
});
