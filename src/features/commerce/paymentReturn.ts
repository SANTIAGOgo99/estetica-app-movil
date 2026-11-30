import { object } from '../api/client.ts';
import { decodePayment, type Payment } from './payments.ts';
export type ReturnStorage = { read: (owner: string) => Promise<string | null>; save: (owner: string, id: string | null) => Promise<void> };
export type PaymentReturnState = { id: string | null; receipt: Payment | null; checking: boolean; error: string | null };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export class PaymentReturnSession {
  private state: PaymentReturnState = { id: null, receipt: null, checking: false, error: null };
  private listeners = new Set<() => void>();
  private active = true;
  private restored = false;
  private working = false;
  private generation = 0;
  private writes: Promise<void> = Promise.resolve();
  private owner: string;
  private request: (path: string, method: 'GET' | 'POST') => Promise<unknown>;
  private storage: ReturnStorage;
  constructor(owner: string, request: (path: string, method: 'GET' | 'POST') => Promise<unknown>, storage: ReturnStorage) { this.owner = owner; this.request = request; this.storage = storage; }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  activate() { this.active = true; }
  dispose() { this.active = false; this.generation++; }
  private update(patch: Partial<PaymentReturnState>) { if (this.active) { this.state = { ...this.state, ...patch }; this.listeners.forEach(listener => listener()); } }
  private save(id: string | null) { const next = this.writes.then(() => this.storage.save(this.owner, id)); this.writes = next.catch(() => {}); return next; }
  async begin(id: string) {
    if (!uuid.test(id)) throw Error('No se puede identificar el pago que vas a realizar.');
    const generation = ++this.generation;
    await this.save(id);
    if (!this.active || generation !== this.generation) return;
    this.restored = true; this.update({ id, receipt: null, error: null });
  }
  async resume() {
    if (!this.active || this.working || this.state.receipt) return;
    this.working = true;
    const generation = this.generation;
    const current = () => this.active && generation === this.generation;
    try {
      if (!this.restored) {
        const id = await this.storage.read(this.owner);
        if (!current()) return;
        this.restored = true;
        if (id && uuid.test(id)) this.update({ id });
      }
      const id = this.state.id;
      if (!id || !current()) return;
      this.update({ checking: true, error: null });
      const decode = (value: unknown) => {
        const payment = decodePayment(object(value).payment);
        if (payment.id !== id) throw Error('El comprobante recibido no corresponde a tu pago.');
        return payment;
      };
      let payment = decode(await this.request('/payments/' + id, 'GET'));
      if (!current()) return;
      if (payment.testMode && ['creating', 'pending', 'refund_pending'].includes(payment.status)) payment = decode(await this.request('/payments/' + id + '/reconcile', 'POST'));
      if (!current()) return;
      if (payment.status === 'approved' && (payment.kind !== 'appointment' || payment.appointmentId)) this.update({ receipt: payment, error: null });
      else if (['rejected', 'expired', 'refunded', 'review'].includes(payment.status)) this.update({ error: 'El pago no está confirmado. Consulta su estado en Mis pagos y pedidos.' });
    } catch (e) { if (current()) this.update({ error: e instanceof Error ? e.message : 'No se pudo verificar el pago. Conservamos tu referencia para reintentar.' }); }
    finally { this.working = false; if (this.active) this.update({ checking: false }); }
  }
  async acknowledge() {
    const generation = ++this.generation;
    await this.save(null);
    if (this.active && generation === this.generation) this.update({ id: null, receipt: null, error: null });
  }
}
