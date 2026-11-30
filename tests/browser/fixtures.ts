import type { Page } from '@playwright/test';
import data from '../fixtures/mobile.json';

export const service = data.service;
export const product = data.product;
export const login = data.login;
export const performanceData = data.performance;
export async function mockApi(page: Page) {
  let cartQuantity = 0, cartRevision = 0;
  const cartRequests = new Set<string>();
  // Contrato simulado y reproducible; no acredita API/PostgreSQL ni un teléfono físico.
  await page.route('https://api.example.test/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let body: unknown = {};
    let status = 200;
    if (path.endsWith('/services/active')) body = [service];
    else if (path.endsWith('/products/active')) body = [product];
    else if (path === '/api/services/2') body = service;
    else if (path === '/api/products/3') body = product;
    else if (path.endsWith('/auth/login')) {
      const credentials = route.request().postDataJSON();
      if (credentials.email !== login.email || credentials.password !== login.password) {
        status = 401;
        body = { error: 'Usuario no encontrado' };
      } else {
        const claims = btoa(JSON.stringify({ id: 1, role: 'client', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
        body = { role: 'client', token: `e30.${claims}.test` };
      }
    } else if (path.endsWith('/users/profile')) body = data.profile;
    else if (path === '/api/cart' || path === '/api/cart/changes') {
      if (path.endsWith('/changes')) {
        const change = route.request().postDataJSON();
        if (!cartRequests.has(change.request_key)) {
          cartRequests.add(change.request_key);
          cartQuantity = change.operation === 'remove' ? 0 : change.operation === 'add' ? cartQuantity + change.quantity : change.quantity;
          cartRevision++;
        }
      }
      body = { owner: 'user-1', revision: cartRevision, items: cartQuantity ? [{ ...product, quantity: cartQuantity }] : [] };
    }
    else if (path === '/api/payments/config') body = { payments_enabled: true, test_mode: true, pickup_enabled: true, delivery_enabled: true, shipping_note: 'Envío por separado.' };
    else if (path === '/api/payments/my') body = { payments: [] };
    else if (path === '/api/site-settings/public') body = {};
    else if (path === '/api/agenda/booking') body = { staff: [{ user_id: 21, full_name: 'Ana de prueba' }, { user_id: 22, full_name: 'Luis de prueba' }] };
    else if (path.endsWith('/appointments/slots')) {
      const date = new URL(route.request().url()).searchParams.get('date');
      body = { all_slots: [
        { time: '11:00', appointment_date: `${date} 11:00:00`, available: true },
        { time: '12:00', appointment_date: `${date} 12:00:00`, available: false, reason: 'Ocupado' },
      ] };
    }
    else if (path === '/api/appointments' && route.request().method() === 'POST') body = { appointment: { id: 99, status: 'pending', total_amount: service.price, deposit_amount: 0 } };
    else if (path.endsWith('/appointments/my')) body = { appointments: [] };
    else { status = 404; body = { message: `Ruta de prueba no configurada: ${path}` }; }
    await route.fulfill({ status, json: body });
  });
}
