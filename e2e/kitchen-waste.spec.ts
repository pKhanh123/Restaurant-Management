import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function loginAdmin(request: APIRequestContext) {
  const session = await request.post('/api/auth/login', {
    data: { username: 'admin', password: process.env.SEED_ADMIN_PASSWORD ?? 'admin123' }
  });
  expect(session.status()).toBe(200);
  return { Authorization: `Bearer ${(await session.json()).data.token}` };
}

async function openKitchenWaste(page: Page) {
  await page.goto('/');
  await page.getByTestId('input-username').fill('kitchen');
  await page.getByTestId('input-password').fill(process.env.SEED_KITCHEN_PASSWORD ?? 'kitchen123');
  await page.getByTestId('btn-login').click();
  await page.getByRole('button', { name: 'Báo hao hụt', exact: true }).click();
}

async function submitWaste(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/inventory/kitchen-waste' && response.request().method() === 'POST'
    ),
    page.getByTestId('btn-confirm-submit-waste').click()
  ]);
  return response;
}

async function getIngredientStock(request: APIRequestContext, headers: Record<string, string>, ingredientId: number): Promise<number> {
  const response = await request.get(`/api/inventory/ingredients/${ingredientId}`, { headers });
  expect(response.status()).toBe(200);
  return (await response.json()).data.currentStock;
}

test('kitchen browses and searches dishes before recording the selected BOM waste', async ({ page, request }) => {
  const menu = await request.get('/api/menu');
  expect(menu.status()).toBe(200);
  const categories = (await menu.json()).data.categories as Array<{ menuItems: Array<{ id: number; name: string; sku: string }> }>;
  const dish = categories.flatMap(category => category.menuItems).find(item => item.name.startsWith('Combo 1 Người'))!;
  expect(dish).toBeDefined();

  const headers = await loginAdmin(request);
  const recipe = await request.get(`/api/inventory/recipes/${dish.id}`, { headers });
  expect(recipe.status()).toBe(200);
  const ingredients: Array<{ ingredientId: number; grossQuantity: number }> = (await recipe.json()).data.ingredients;
  expect(ingredients).toHaveLength(4);
  const openingStocks = await Promise.all(ingredients.map(async ingredient => ({
    ...ingredient,
    currentStock: await getIngredientStock(request, headers, ingredient.ingredientId)
  })));

  await openKitchenWaste(page);
  const search = page.getByRole('textbox', { name: 'Tìm món theo tên hoặc mã' });
  await expect(search).toBeInViewport();
  const next = page.getByRole('button', { name: 'Cuộn món sang phải' });
  const previous = page.getByRole('button', { name: 'Cuộn món sang trái' });
  const rail = page.getByTestId('waste-menu-scroll');
  await next.click();
  await expect.poll(() => rail.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await previous.click();
  await expect.poll(() => rail.evaluate(element => element.scrollLeft)).toBe(0);

  await search.fill('khong-co-mon-khop-qa');
  await expect(page.getByText('Không tìm thấy món phù hợp.')).toBeVisible();
  await search.fill('combo  1   nguoi');
  const option = rail.getByRole('button', { name: `${dish.name} ${dish.sku}`, exact: true });
  await expect(option).toBeVisible();
  await search.fill(dish.sku);
  await option.click();
  await expect(page.getByText(`Đã chọn ${dish.name}`, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tăng số lượng' }).click();

  const response = await submitWaste(page);
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({ type: 'MENU_ITEM', menuItemId: dish.id, quantity: 2 });
  await Promise.all(openingStocks.map(async ingredient => {
    const remainingStock = await getIngredientStock(request, headers, ingredient.ingredientId);
    expect(remainingStock, `Stock of ingredient ${ingredient.ingredientId}`).toBeCloseTo(ingredient.currentStock - 2 * ingredient.grossQuantity);
  }));
});

test('kitchen can find and record fractional waste for an ingredient above its alert threshold', async ({ page, request }) => {
  const headers = await loginAdmin(request);
  const suffix = randomUUID().slice(0, 8);
  const sku = `E2E-WASTE-${suffix}`;
  const name = `Đậu thử ${suffix}`;
  const created = await request.post('/api/inventory/ingredients', {
    headers, data: { sku, name, unit: 'kg', currentStock: 20, minThreshold: 5, costPerUnit: 1000 }
  });
  expect(created.status()).toBe(201);
  const id = (await created.json()).data.id;
  const unitCases = [['EA', 'cái', 'cái'], ['G', 'gram', 'gam'], ['LANG', 'lạng', 'lạng']];
  for (const [code, unit, label] of unitCases) {
    const fixture = await request.post('/api/inventory/ingredients', {
      headers, data: { sku: `${sku}-${code}`, name: `Nguyên liệu thử ${label} ${suffix}`, unit, currentStock: 20 }
    });
    expect(fixture.status()).toBe(201);
  }

  await openKitchenWaste(page);
  await page.getByRole('button', { name: 'Hao hụt theo Nguyên liệu', exact: true }).click();
  const search = page.getByRole('textbox', { name: 'Tìm nguyên liệu theo tên hoặc mã' });
  const quantity = page.getByRole('textbox', { name: 'Số lượng nguyên liệu hao hụt' });
  await expect(quantity).toHaveAttribute('placeholder', 'Nhập số lượng');
  for (const [code, , label] of unitCases) {
    await search.fill(`${sku}-${code}`);
    await page.getByRole('button', { name: new RegExp(`Nguyên liệu thử ${label} ${suffix}`) }).click();
    await expect(quantity).toHaveAttribute('placeholder', `Nhập số ${label}`);
    await expect(quantity).toHaveValue('');
    await quantity.fill('2');
  }
  const ingredient = page.getByRole('button', { name: new RegExp(name) });
  await search.fill(`dau   thu ${suffix}`);
  await expect(ingredient).toBeVisible();
  await search.fill(sku);
  await expect(ingredient).toContainText('Tồn 20 kg');
  await ingredient.click();

  await expect(quantity).toHaveAttribute('placeholder', 'Nhập số cân');
  await expect(quantity).toHaveValue('');
  const submit = page.getByTestId('btn-confirm-submit-waste');
  await quantity.fill('21');
  expect((await submitWaste(page)).status()).toBe(409);
  await expect(page.getByText(/Số lượng hao hụt vượt tồn hiện tại/)).toBeVisible();

  await quantity.fill('1,5');
  expect((await submitWaste(page)).status()).toBe(201);
  await expect(submit).toBeHidden();
  expect(await getIngredientStock(request, headers, id)).toBe(18.5);
});

for (const { unit, openingStock, shownStock, input, wasteQuantity } of [
  { unit: 'kg', openingStock: 5, shownStock: '5', input: '8', wasteQuantity: 8 },
  { unit: 'gram', openingStock: 1000, shownStock: '1.000', input: '1.500', wasteQuantity: 1500 }
]) {
  test(`kitchen records ${input} ${unit} after stock increases while the form is open`, async ({ page, request }) => {
    const headers = await loginAdmin(request);
    const sku = `E2E-WASTE-RESTOCK-${randomUUID().slice(0, 8)}`;
    const created = await request.post('/api/inventory/ingredients', {
      headers, data: { sku, name: sku, unit, currentStock: openingStock }
    });
    expect(created.status()).toBe(201);
    const id = (await created.json()).data.id;

    await openKitchenWaste(page);
    await page.getByRole('button', { name: 'Hao hụt theo Nguyên liệu', exact: true }).click();
    await page.getByRole('textbox', { name: 'Tìm nguyên liệu theo tên hoặc mã' }).fill(sku);
    const ingredient = page.getByRole('button', { name: new RegExp(sku) });
    await expect(ingredient).toContainText(`Tồn ${shownStock} ${unit}`);
    await ingredient.click();

    const restock = await request.post('/api/inventory/stock-in', {
      headers, data: { ingredientId: id, quantity: openingStock, costPerUnit: 1000 }
    });
    expect(restock.status()).toBe(200);
    await expect(ingredient).toContainText(`Tồn ${shownStock} ${unit}`);
    await page.getByRole('textbox', { name: 'Số lượng nguyên liệu hao hụt' }).fill(input);
    const response = await submitWaste(page);
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toMatchObject({ type: 'INGREDIENT', ingredientId: id, quantity: wasteQuantity });
    expect(await getIngredientStock(request, headers, id)).toBe(2 * openingStock - wasteQuantity);
  });
}
