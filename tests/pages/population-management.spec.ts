import {expect,test} from '@playwright/test';

test('人口管理は通常UIで集約値と未接続の人口指標を区別する',async({page})=>{
  await page.goto('/hoi/');
  await page.getByTestId('btn-new-game').click();
  await page.getByTestId('btn-to-country').click();
  await page.getByTestId('country-JPN').click();
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('map-zoom-in')).toBeEnabled({timeout:30000});
  await page.getByTestId('btn-budget').click();
  const modal=page.getByTestId('budget-modal');
  await expect(modal.getByTestId('budget-tab')).toBeVisible();
  await modal.getByRole('button',{name:/^人口・労働$|^Population & labor$/}).click();
  const population=modal.getByTestId('population-tab');
  await expect(population).toBeVisible();
  await expect(population).toContainText(/所有州人口|Owned population/);
  await expect(population).toContainText(/訓練予約|Training reservations/);
  await expect(population).toContainText(/集約推定|aggregate estimate/);
  await expect(population).toContainText(/未配分率（推定）|Unallocated share \(estimate\)/);
  await expect(population).toContainText(/年齢別人口・実職業・国籍別人口は未接続|Age, actual occupations and citizenship cohorts are not connected/);
  await expect(modal.getByTestId('budget-tab')).toHaveCount(0);
  await modal.getByRole('button',{name:/^法律$|^Laws$/}).click();
  await expect(modal.getByTestId('laws-tab')).toBeVisible();
  await expect(population).toHaveCount(0);
});
