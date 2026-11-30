import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CartSession, decodeCart } from '../src/features/commerce/cartSession.ts';

const product = { id: 3, name: 'Champú', price: '120.00', stock: 10, size: '250 ml aprox.' };
function fixture() {
  const carts = new Map(), seen = new Set(), saved = new Map();
  let n = 0;
  const storage = { read: async owner => saved.get(owner) ?? null, save: async (owner, value) => { if (value === null) saved.delete(owner); else saved.set(owner, value); } };
  const snapshot = owner => { const c = carts.get(owner) ?? { revision: 0, quantity: 0 }; return { owner, revision: c.revision, items: c.quantity ? [{ ...product, quantity: c.quantity }] : [] }; };
  const request = owner => async (path, body) => {
    if (path.startsWith('/products/')) return product;
    if (body) {
      assert.equal(body.expected_owner, owner);
      if (!seen.has(body.request_key)) {
        seen.add(body.request_key);
        const c = carts.get(owner) ?? { revision: 0, quantity: 0 };
        carts.set(owner, { revision: c.revision + 1, quantity: body.operation === 'add' ? c.quantity + body.quantity : body.operation === 'set' ? body.quantity : 0 });
      }
    }
    return snapshot(owner);
  };
  const session = (owner = 'user-1', send = request(owner)) => new CartSession(owner, send, storage, () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`);
  return { session, request, storage, snapshot, saved };
}
test('web and mobile actors share server quantities; a new session recovers the same cart', async () => {
  const f = fixture(), web = f.session(), mobile = f.session();
  await web.refresh(); await mobile.refresh();
  assert.equal(await web.change('add', 3, 2), true);
  await mobile.refresh(); assert.equal(mobile.snapshot().cart.lines[0].quantity, 2);
  assert.equal(await mobile.change('set', 3, 4), true);
  await web.refresh(); assert.equal(web.snapshot().cart.lines[0].quantity, 4);
  const reopened = f.session(); await reopened.refresh();
  assert.equal(reopened.snapshot().cart.lines[0].quantity, 4);
  assert.equal(reopened.snapshot().cart.lines[0].item.size, '250 ml aprox.');
});
test('an acknowledged-by-server but lost response survives restart and retries once', async () => {
  const f = fixture(); let fail = true;
  const mobile = f.session('user-1', async (path, body) => {
    const result = await f.request('user-1')(path, body);
    if (body && fail) { fail = false; throw Error('Sin conexión'); }
    return result;
  });
  await mobile.refresh(); assert.equal(await mobile.change('add', 3, 2), false);
  assert.equal(mobile.snapshot().pending, true);
  mobile.dispose();
  const reopened = f.session(); await reopened.refresh();
  assert.equal(reopened.snapshot().cart.lines[0].quantity, 2);
  assert.equal(reopened.snapshot().pending, false);
  assert.equal(f.saved.size, 0);
});
test('stale offline absolute quantity never replaces a cart changed by the other actor', async () => {
  const f = fixture(), mobile = f.session(), web = f.session();
  await mobile.refresh(); await mobile.change('add', 3, 2); await web.refresh();
  await f.storage.save('user-1', JSON.stringify({ revision: 1, change: { expected_owner: 'user-1', request_key: '00000000-0000-4000-8000-000000000099', operation: 'set', product_id: 3, quantity: 1 } }));
  await f.request('user-1')('/cart/changes', { expected_owner: 'user-1', request_key: 'other-device', operation: 'set', product_id: 3, quantity: 5 });
  const reopened = f.session(); await reopened.refresh();
  assert.equal(reopened.snapshot().cart.lines[0].quantity, 5);
  assert.equal(reopened.snapshot().pending, true);
  await reopened.discardPending(); assert.equal(reopened.snapshot().pending, false);
  assert.equal(f.snapshot('user-1').items[0].quantity, 5);
});
test('account switch hides late responses and rejects a different server owner', async () => {
  const f = fixture(); let finish;
  const old = f.session('user-1', () => new Promise(resolve => { finish = resolve; }));
  const loading = old.refresh(); await new Promise(resolve => setImmediate(resolve)); old.dispose();
  finish({ owner: 'user-1', revision: 1, items: [{ ...product, quantity: 2 }] }); await loading;
  assert.equal(old.snapshot().cart, null);
  const next = f.session('user-2'); await next.refresh(); assert.deepEqual(next.snapshot().cart.lines, []);
  const wrong = f.session('user-2', async () => f.snapshot('user-1')); await wrong.refresh();
  assert.equal(wrong.snapshot().cart, null); assert.match(wrong.snapshot().error, /cuenta/);
});
test('duplicate IDs, malformed quantity and overstock changes are rejected', async () => {
  assert.throws(() => decodeCart({ owner: 'user-1', revision: 1, items: [{ ...product, quantity: 1 }, { ...product, quantity: 2 }] }));
  const f = fixture(), mobile = f.session(); await mobile.refresh();
  assert.equal(await mobile.change('add', 3, 11), false);
  assert.equal(f.snapshot('user-1').items.length, 0);
});
test('an unreadable pending record blocks writes and can be discarded without touching the server cart', async () => {
  const f = fixture(); f.saved.set('user-1', '{broken');
  const mobile = f.session(); await mobile.refresh();
  assert.equal(mobile.snapshot().pending, true);
  assert.equal(await mobile.change('add', 3, 1), false);
  await mobile.discardPending();
  assert.equal(mobile.snapshot().pending, false);
  assert.deepEqual(mobile.snapshot().cart.lines, []);
});
