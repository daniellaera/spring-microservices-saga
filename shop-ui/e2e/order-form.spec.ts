import { expect, Page, test } from '@playwright/test';
import { fakeStripe, loginAsUser, stubShopApi } from './support/shop';

const IPAD = { id: 3, name: 'iPad Pro', quantity: 7, price: 799.99 };
const MACBOOK = { id: 2, name: 'MacBook Pro', quantity: 11, price: 1299.99 };

// each product is a card with its own quantity, total and buttons; the tests buy the iPad
const product = (page: Page, name = 'iPad Pro') => page.getByRole('article', { name });
const quantityField = (page: Page) => product(page).getByLabel('Quantity');
const total = (page: Page) => product(page).getByText('Estimated total:').locator('strong');
const buyNow = (page: Page, name?: string) => product(page, name).getByRole('button', { name: 'Buy now' });
const addToCart = (page: Page, name?: string) => product(page, name).getByRole('button', { name: 'Add to cart' });

async function typeQuantity(page: Page, quantity: string): Promise<void> {
  await quantityField(page).click();
  await quantityField(page).press('ControlOrMeta+a');
  await quantityField(page).pressSequentially(quantity);
}

test.beforeEach(async ({ page }) => {
  await loginAsUser(page);
  await fakeStripe(page);
});

test('typed 8 with 7 in stock: Buy now is blocked with "Only 7 left"; with 7, the create-intent amount equals the total shown',
  async ({ page }) => {
    const api = await stubShopApi(page, { products: [IPAD, MACBOOK] });
    await page.goto('/dashboard');
    await expect(product(page)).toContainText('7 left');

    await typeQuantity(page, '8');

    await expect(page.getByTestId('stock-limit')).toHaveText('Only 7 left');
    await expect(buyNow(page)).toBeDisabled();
    await expect(addToCart(page)).toBeDisabled();
    await expect(total(page)).toHaveText('6399.92 €');

    // leaving the field doesn't silently change the quantity
    await page.getByRole('heading', { name: 'Products' }).click();
    await expect(quantityField(page)).toHaveValue('8');
    await expect(buyNow(page)).toBeDisabled();

    await typeQuantity(page, '7');

    await expect(page.getByTestId('stock-limit')).toHaveCount(0);
    await expect(buyNow(page)).toBeEnabled();
    await expect(total(page)).toHaveText('5599.93 €');
    const shown = Number((await total(page).textContent())!.replace('€', '').trim());

    await buyNow(page).click();

    await expect(page.getByRole('dialog')).toContainText('7 × 799.99 € = 5599.93 €');
    expect(api.createIntentRequests).toHaveLength(1);
    expect(api.createIntentRequests[0].amount).toBe(Math.round(shown * 100));
    expect(api.createIntentRequests[0].amount).toBe(559993);
  });

test('an out-of-stock product is shown last and cannot be ordered; the others can', async ({ page }) => {
  await stubShopApi(page, { products: [{ ...MACBOOK, quantity: 0 }, IPAD] });
  await page.goto('/dashboard');

  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('article').first()).toContainText('iPad Pro');
  await expect(buyNow(page)).toBeEnabled();

  await expect(product(page, 'MacBook Pro')).toContainText('Out of stock');
  await expect(product(page, 'MacBook Pro').getByLabel('Quantity')).toHaveCount(0);
  await expect(buyNow(page, 'MacBook Pro')).toBeDisabled();
  await expect(addToCart(page, 'MacBook Pro')).toBeDisabled();
});

test('with nothing in stock, Buy now and Add to cart are disabled', async ({ page }) => {
  await stubShopApi(page, { products: [{ ...IPAD, quantity: 0 }] });
  await page.goto('/dashboard');

  await expect(product(page)).toContainText('Out of stock');
  await expect(buyNow(page)).toBeDisabled();
  await expect(addToCart(page)).toBeDisabled();
});
