import { test, expect, type Page } from '@playwright/test';
import { login, mockApi, product } from './fixtures';

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await page.getByPlaceholder('nombre@correo.com').fill(login.email);
  await page.getByPlaceholder('Tu contraseña').fill(login.password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(page.getByText('Hola, Cliente', { exact: true })).toBeVisible();
}
test.beforeEach(async ({ page }) => mockApi(page));
test('carrito navigation appears only after login and disappears after logout', async ({ page }) => {
  await page.goto('/products');
  await expect(page.getByRole('button', { name: 'Carrito', exact: true })).toHaveCount(0);
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Carrito', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await page.getByRole('button', { name: 'Carrito', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tu carrito' })).toBeVisible();
  await page.goto('/profile'); await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Carrito', exact: true })).toHaveCount(0);
});
test('server cart survives reload and refresh picks up a change from another actor', async ({ page }) => {
  let quantity = 2;
  await page.route('https://api.example.test/api/cart', route => route.fulfill({ json: { owner: 'user-1', revision: quantity, items: [{ ...product, quantity }] } }));
  await signIn(page); await page.goto('/cart');
  await expect(page.getByRole('button', { name: 'Quitar ' + product.name })).toBeVisible();
  await expect(page.getByTestId('cart-quantity-3')).toHaveText('2');
  quantity = 3;
  await page.getByRole('button', { name: 'Actualizar carrito', exact: true }).click();
  await expect(page.getByTestId('cart-quantity-3')).toHaveText('3');
  await page.reload(); await expect(page.getByTestId('cart-quantity-3')).toHaveText('3');
  await page.screenshot({ path: 'output/android/evidence/cart-server-reopened.png', fullPage: true });
});
test('orders display backend payment and fulfillment independently', async ({ page }) => {
  await page.route('https://api.example.test/api/payments/my', route => route.fulfill({ json: { payments: [{ id: '11111111-2222-4333-8444-555555555555', kind: 'products', status: 'approved', amount: '240.00', currency: 'MXN', snapshot: { delivery_method: 'pickup', shipping_note: 'Recoger en la estética.' }, checkout_url: null, expires_at: '2026-12-02T18:00:00Z', created_at: '2026-11-30T18:00:00Z', test_mode: true, fulfillment_status: 'ready' }] } }));
  await signIn(page); await page.goto('/orders');
  await expect(page.getByText('Pago aprobado', { exact: true })).toBeVisible();
  await expect(page.getByText('Listo para recoger', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'output/android/evidence/payments-order-status.png', fullPage: true });
});
test('adding a product and changing its quantity uses the shared cart endpoints', async ({ page }) => {
  await signIn(page);
  await page.goto('/product-detail?id=3');
  await page.getByRole('button', { name: 'Agregar al carrito', exact: true }).click();
  await page.getByRole('button', { name: 'Ver carrito', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Quitar ' + product.name })).toBeVisible();
  await page.getByRole('button', { name: '+', exact: true }).click();
  await expect(page.getByTestId('cart-quantity-3')).toHaveText('2');
  await expect(page.getByTestId('badge-cart')).toHaveText('2');
  await page.reload(); await expect(page.getByTestId('cart-quantity-3')).toHaveText('2');
  await page.getByRole('button', { name: 'Continuar compra', exact: true }).click();
  await expect(page.getByText('Pago de productos', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Consultar total actualizado', exact: true })).toBeDisabled();
});
test('voice unavailable keeps text search usable and missing address never invents a destination', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true });
  });
  await page.goto('/');
  await expect(page.getByText('La dirección todavía no está configurada en el servidor.', { exact: true })).toBeVisible();
  await page.goto('/products');
  await page.getByRole('button', { name: 'Buscar por voz', exact: true }).click();
  await expect(page.getByText('El reconocimiento de voz no está disponible en este dispositivo. Puedes escribir.', { exact: true })).toBeVisible();
  await page.getByLabel('Buscar', { exact: true }).fill('Shampoo');
  await expect(page.getByRole('button', { name: 'Ver ' + product.name, exact: true })).toBeVisible();
});
