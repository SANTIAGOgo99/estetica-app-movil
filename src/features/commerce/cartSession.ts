import type { CartLine } from '../../domain/commerce/cart.ts';
import { decodeItem } from '../catalog/model.ts';
import { object } from '../api/client.ts';

export type ServerCart = { owner: string; revision: number; lines: CartLine[] };
export function decodeCart(value: unknown): ServerCart {
  const c = object(value);
  if (typeof c.owner !== 'string' || !/^user-[1-9]\d*$/.test(c.owner) || !Number.isSafeInteger(c.revision) || Number(c.revision) < 0 || !Array.isArray(c.items)) throw Error('No se pudo interpretar el carrito del servidor.');
  const ids = new Set<number>();
  const lines = c.items.map(value => {
    const p = object(value);
    // Inactive articles remain visible so the customer can remove them.
    const item = decodeItem({ ...p, is_active: true, stock: p.is_active === false ? 0 : p.stock });
    if (ids.has(item.id) || !Number.isInteger(p.quantity) || Number(p.quantity) < 1 || Number(p.quantity) > 99 || item.stock === undefined) throw Error('El carrito contiene cantidades inválidas.');
    ids.add(item.id);
    return { item, quantity: Number(p.quantity) };
  });
  return { owner: c.owner, revision: Number(c.revision), lines };
}

export type CartChange = { request_key: string; expected_owner: string; operation: 'add' | 'set' | 'remove'; product_id: number; quantity?: number };
export type PendingCartChange = { revision: number; change: CartChange };
export type CartPersistence = { read: (owner: string) => Promise<string | null>; save: (owner: string, value: string | null) => Promise<void> };
type State = { cart: ServerCart | null; busy: boolean; pending: boolean; error: string | null };
type Request = (path: string, body?: CartChange) => Promise<unknown>;

// A session owns its requests, subscriptions and one durable, idempotent change.
// Disposing it prevents an older account's responses from reaching the UI.
export class CartSession {
  private state: State = { cart: null, busy: false, pending: false, error: null };
  private listeners = new Set<() => void>();
  private active = true;
  private pending: PendingCartChange | null = null;
  private restored = false;
  private owner: string;
  private request: Request;
  private storage: CartPersistence;
  private newKey: () => string;
  constructor(owner: string, request: Request, storage: CartPersistence, newKey: () => string) {
    this.owner = owner; this.request = request; this.storage = storage; this.newKey = newKey;
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  dispose() { this.active = false; }
  activate() { this.active = true; }
  private update(patch: Partial<State>) { if (this.active) { this.state = { ...this.state, ...patch }; this.listeners.forEach(fn => fn()); } }
  private receive(value: unknown) {
    const cart = decodeCart(value);
    if (cart.owner !== this.owner) throw Error('El carrito no corresponde a tu cuenta. Inicia sesión nuevamente.');
    if (!this.state.cart || cart.revision >= this.state.cart.revision) this.update({ cart });
    return cart;
  }
  async refresh() {
    if (!this.active || this.state.busy) return;
    this.update({ busy: true, error: null });
    try {
      if (!this.restored) {
        const saved = await this.storage.read(this.owner);
        if (saved) {
          this.update({ pending: true });
          const p = JSON.parse(saved) as PendingCartChange;
          if (p.change.expected_owner !== this.owner || !['add', 'set', 'remove'].includes(p.change.operation) || !Number.isSafeInteger(p.revision) || typeof p.change.request_key !== 'string') throw Error('Revisa el cambio de carrito pendiente.');
          this.pending = p;
        }
        this.restored = true;
      }
      const cart = this.receive(await this.request('/cart'));
      if (!this.active) return;
      if (this.pending) {
        // Add is idempotent and merges on the server. Never replay an old absolute
        // quantity/removal over a cart changed on another device.
        if (this.pending.change.operation !== 'add' && cart.revision !== this.pending.revision) {
          this.update({ pending: true, error: 'Tu carrito cambió en otro dispositivo. Revisa el carrito del servidor antes de cambiar cantidades.' });
          return;
        }
        await this.sendPending();
      }
    } catch (error) { this.update({ pending: !!this.pending || this.state.pending, error: error instanceof Error ? error.message : 'No se pudo sincronizar el carrito. Reintenta cuando tengas conexión.' }); }
    finally { this.update({ busy: false }); }
  }
  private async sendPending() {
    if (!this.pending || !this.active) return;
    const pending = this.pending;
    await this.storage.save(this.owner, JSON.stringify(pending));
    if (!this.active) return;
    const value = await this.request('/cart/changes', pending.change);
    if (!this.active) return;
    this.receive(value);
    await this.storage.save(this.owner, null);
    this.pending = null;
    this.update({ pending: false, error: null });
  }
  async change(operation: CartChange['operation'], productId: number, quantity?: number): Promise<boolean> {
    if (!this.active || this.state.busy || this.pending || !this.restored || !this.state.cart) return false;
    if (!Number.isInteger(productId) || productId < 1 || (operation !== 'remove' && (!Number.isInteger(quantity) || Number(quantity) < 1 || Number(quantity) > 99))) return false;
    this.update({ busy: true, error: null });
    try {
      const previousRevision = this.state.cart.revision;
      const cart = this.receive(await this.request('/cart'));
      if (!this.active) return false;
      if (operation !== 'add' && cart.revision !== previousRevision) throw Error('Tu carrito cambió. Revisa las cantidades actualizadas y vuelve a intentarlo.');
      const line = cart.lines.find(line => line.item.id === productId);
      if (operation === 'add') {
        const product = decodeItem(await this.request('/products/' + productId));
        if (!this.active) return false;
        if ((line?.quantity ?? 0) + Number(quantity) > Math.min(99, product.stock ?? 0)) throw Error('La cantidad supera la existencia actual.');
      }
      if (operation === 'set' && (!line || Number(quantity) > (line.item.stock ?? 0))) throw Error('La cantidad supera la existencia actual.');
      this.pending = { revision: cart.revision, change: { request_key: this.newKey(), expected_owner: this.owner, operation, product_id: productId, ...(operation === 'remove' ? {} : { quantity }) } };
      await this.storage.save(this.owner, JSON.stringify(this.pending));
      if (!this.active) return false;
      this.update({ pending: true });
      await this.sendPending();
      return true;
    } catch (error) { this.update({ pending: !!this.pending, error: error instanceof Error ? error.message : 'No se pudo guardar el cambio. Puedes reintentar sin duplicarlo.' }); return false; }
    finally { this.update({ busy: false }); }
  }
  async discardPending() {
    if (this.state.busy || !this.active) return;
    await this.storage.save(this.owner, null);
    this.pending = null;
    this.update({ pending: false });
    await this.refresh();
  }
}
