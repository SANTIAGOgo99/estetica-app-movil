import { test, expect, type Page } from '@playwright/test';
import { mockApi, login, product, service } from './fixtures';
const paymentId = '11111111-2222-4333-8444-555555555555';
async function signIn(page: Page) {
  await page.goto('/sign-in'); await page.getByPlaceholder('nombre@correo.com').fill(login.email); await page.getByPlaceholder('Tu contraseña').fill(login.password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click(); await expect(page.getByText('Hola, Cliente', { exact: true })).toBeVisible();
}
test.beforeEach(async ({ page }) => mockApi(page));
test('selected stylist scopes availability, quote and checkout to the same staff member', async ({ page }) => {
  let date = '', selectedStylist = '', quoteStylist = 0, paidStylist = 0;
  const deposit = Number(service.price) * .3;
  const snapshot = () => ({ service_id: service.id, service_name: service.name, stylist_id: 22, stylist_name: 'Luis de prueba', duration_minutes: 45, appointment_date: date + 'T11:00:00', total_amount: service.price, remaining_amount: Number(service.price) - deposit });
  await page.route('https://api.example.test/api/appointments/slots?**', route => { const url = new URL(route.request().url()); date = url.searchParams.get('date') ?? ''; selectedStylist = url.searchParams.get('stylist_id') ?? ''; return route.fulfill({ json: { available_slots: [{ time: '11:00', appointment_date: date + 'T11:00:00', available: true }], deposit_required: true, total_amount: service.price, deposit_amount: deposit, remaining_amount: Number(service.price) - deposit, deposit_percentage: 30 } }); });
  await page.route('https://api.example.test/api/payments/appointments/quote', route => { quoteStylist = route.request().postDataJSON().stylist_id; return route.fulfill({ json: { request_key: paymentId, amount: deposit, snapshot: snapshot() } }); });
  await page.route('https://api.example.test/api/payments/appointments', route => { paidStylist = route.request().postDataJSON().stylist_id; return route.fulfill({ status: 201, json: { payment: { id: paymentId, kind: 'appointment', status: 'pending', currency: 'MXN', amount: deposit, snapshot: snapshot(), appointment_id: null, expires_at: '2099-01-01T12:00:00Z', checkout_url: null, test_mode: true } } }); });
  await signIn(page); await page.goto('/booking?service=2');
  await page.getByRole('button', { name: 'Luis de prueba', exact: true }).click();
  await page.getByRole('button', { name: /^\d{4}-\d{2}-\d{2}$/ }).first().click();
  await page.getByRole('button', { name: '11:00 disponible', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Acepto las condiciones del anticipo y la política de cancelación' }).click();
  await page.getByRole('button', { name: 'Continuar al anticipo', exact: true }).click();
  await expect(page.getByText('Anticipo de tu cita', { exact: true })).toBeVisible();
  expect(selectedStylist).toBe('22'); expect(quoteStylist).toBe(22); expect(paidStylist).toBe(22);
});
test('cart badge counts quantities and appointment badge excludes past and canceled dates', async ({ page }) => {
  let past = false;
  await page.route('https://api.example.test/api/cart', route => route.fulfill({ json: { owner: 'user-1', revision: 1, items: [{ ...product, quantity: 2 }] } }));
  await page.route('https://api.example.test/api/appointments/my', route => route.fulfill({ json: { appointments: [{ id: 1, service_id: 2, servicio: service.name, appointment_date: past ? '2000-01-01T11:00:00' : '2099-01-01T11:00:00', status: 'confirmed', calendar_status: 'confirmed', total_amount: service.price }, { id: 2, service_id: 2, servicio: service.name, appointment_date: '2000-01-01T11:00:00', status: 'confirmed', total_amount: service.price }, { id: 3, service_id: 2, servicio: service.name, appointment_date: '2099-01-01T11:00:00', status: 'canceled', total_amount: service.price }] } }));
  await signIn(page);
  await expect(page.getByTestId('badge-cart')).toHaveText('2'); await expect(page.getByTestId('home-cart-count')).toHaveText('2');
  await expect(page.getByTestId('badge-appointments')).toHaveText('1');
  past = true; await page.goto('/appointments');
  await expect(page.getByText('No hay citas en esta sección', { exact: true })).toBeVisible();
  await expect(page.getByTestId('badge-appointments')).toHaveCount(0);
});
test('return after reload verifies the server and opens confirmation outside the booking screen', async ({ page }) => {
  let approved = false, reads = 0;
  const payment = () => ({ id: paymentId, kind: 'appointment', status: approved ? 'approved' : 'pending', amount: '45.00', currency: 'MXN', appointment_id: approved ? 99 : null, snapshot: { service_name: service.name, stylist_name: 'Luis de prueba', appointment_date: '2099-01-01T11:00:00' }, expires_at: '2099-01-01T18:00:00Z', test_mode: true, checkout_url: null });
  await page.route('https://api.example.test/api/payments/' + paymentId + '**', route => { reads++; return route.fulfill({ json: { payment: payment() } }); });
  await page.route('https://api.example.test/api/appointments/my', route => route.fulfill({ json: { appointments: approved ? [{ id: 99, service_id: 2, servicio: service.name, appointment_date: '2099-01-01T11:00:00', status: 'confirmed', total_amount: '150.00', deposit_amount: '45.00' }] : [] } }));
  await signIn(page);
  await page.evaluate(id => localStorage.setItem('estetica.payment.return.user-1', id), paymentId);
  await page.goto('/products?collection_status=approved');
  await expect.poll(() => reads).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'Pago confirmado', exact: true })).toHaveCount(0);
  approved = true; await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Pago confirmado', exact: true })).toBeVisible();
  await expect(page.getByText('Luis de prueba', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'output/android/evidence/payment-return-confirmed-v6.png', fullPage: true });
  await page.getByRole('button', { name: 'Ver mi cita confirmada', exact: true }).click();
  await expect(page).toHaveURL(/appointments/); await expect(page.getByRole('button', { name: 'Citas', exact: true }).getByTestId('badge-appointments')).toHaveText('1');
  await page.reload(); await expect(page.getByRole('heading', { name: 'Pago confirmado', exact: true })).toHaveCount(0);
});
test('compact catalog keeps the first product visible on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 }); await page.goto('/products');
  const card = page.getByRole('button', { name: 'Ver ' + product.name, exact: true }); await expect(card).toBeVisible();
  const bounds = await card.boundingBox(); expect(bounds?.y).toBeLessThan(300);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await page.getByLabel('Buscar', { exact: true }).fill('Shampoo'); await expect(card).toBeVisible();
  await page.screenshot({ path: 'output/android/evidence/catalog-compact-v6.png', fullPage: true });
});
