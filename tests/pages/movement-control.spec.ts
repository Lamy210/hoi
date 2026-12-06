import {expect,test} from '@playwright/test';

test('師団の移動先変更から停止・待機を通常UIで指示できる',async({page})=>{
  await page.goto('/hoi/');
  await page.getByTestId('btn-new-game').click();
  await page.getByTestId('btn-to-country').click();
  await page.getByTestId('country-JPN').click();
  await page.getByTestId('btn-start').click();
  await page.getByTestId('roster-mode-list').click();
  await expect(page.getByTestId('map-zoom-in')).toBeEnabled({timeout:30000});
  const row=page.getByTestId('unit-roster').locator('[data-location="JP-27"]').first();
  const id=await row.getAttribute('data-unit-id');
  if(!id)throw new Error('Missing scenario division');
  const selected=page.getByTestId('unit-roster-'+id);
  await selected.click();
  const destination=page.getByTestId('move-destination');
  async function choose(province:string){
    const value=await destination.locator('option').evaluateAll((options,id)=>(options.find(o=>o.textContent?.includes('('+id+')')) as HTMLOptionElement|undefined)?.value,province);
    if(!value)throw new Error('Missing province '+province);
    await destination.selectOption(value);
  }
  await choose('JP-04');
  await expect(page.getByTestId('destination-movement-preview')).toContainText('予定：約');
  await expect(page.getByTestId('destination-movement-preview')).toContainText(/\d{2}:00/);
  await expect(page.getByTestId('movement-preview-route').first()).toBeAttached();
  await expect(page.getByTestId('pending-orders')).toHaveCount(0);
  await page.getByTestId('confirm-move').click();
  await expect(page.getByTestId('movement-preview-route')).toHaveCount(0);
  await page.getByTestId('apply-pending').click();
  await expect(page.getByTestId('movement-edit-hint')).toBeVisible();
  await expect(page.getByTestId('selected-movement-eta')).toContainText('残り約');
  await expect(page.getByTestId('unit-arrival-eta')).toContainText('残り約');
  await expect(page.getByTestId('unit-arrival-eta')).toContainText(/\d{2}:00/);
  const token=page.getByTestId('moving-unit-'+id);
  await expect(token).toBeAttached();
  await expect(token).toHaveAttribute('aria-pressed','true');
  const pausedFraction=await token.getAttribute('data-motion-fraction');
  expect(Number(pausedFraction)).toBeGreaterThanOrEqual(0);
  await expect(token).toHaveAttribute('data-motion-fraction',pausedFraction!);
  await expect(page.getByTestId('unit-segment-progress')).toBeVisible();
  await expect(page.getByTestId('move-selected')).toBeEnabled();
  await choose('JP-13');
  await page.getByTestId('confirm-move').click();
  await page.getByTestId('apply-pending').click();
  await expect(page.getByTestId('halt-selected')).toBeEnabled();
  await page.getByTestId('halt-selected').click();
  await page.getByTestId('apply-pending').click();
  await expect(selected).toContainText('手動優先');
  await expect(page.getByTestId('resume-selected-automation')).toBeEnabled();
});

test('師団を選択して地図の右クリックだけで移動を指示できる',async({page})=>{
  await page.goto('/hoi/');
  await page.getByTestId('btn-new-game').click();
  await page.getByTestId('btn-to-country').click();
  await page.getByTestId('country-JPN').click();
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('map-zoom-in')).toBeEnabled({timeout:30000});
  await page.getByTestId('roster-mode-list').click();
  const row=page.getByTestId('unit-roster').locator('[data-location="JP-27"]').first();
  const id=await row.getAttribute('data-unit-id');
  if(!id)throw new Error('Missing division');
  const selected=page.getByTestId('unit-roster-'+id);
  await selected.click();
  await expect(page.getByTestId('direct-order-hint')).toBeVisible();
  await expect(page.getByTestId('move-selected')).toHaveAttribute('aria-pressed','false');
  await expect(page.getByTestId('attack-selected')).toHaveAttribute('aria-pressed','false');
  const date=await page.getByTestId('date').innerText();
  await page.getByTestId('unit-marker-JP-13').click({button:'right'});
  await expect(selected).toContainText('移動先');
  await expect(page.getByTestId('pending-orders')).toHaveCount(0);
  await expect(page.getByTestId('date')).toHaveText(date);
  await expect(selected).toHaveAttribute('data-location','JP-27');
  await expect(page.getByTestId('selected-movement-eta')).toContainText('残り約');
  await expect(page.getByTestId('game-hour')).toHaveText('00:00');
  await page.getByTestId('btn-step-hour').click();
  await expect(page.getByTestId('game-hour')).toHaveText('01:00');
  await expect(page.getByTestId('date')).toHaveText(date);
  await expect.poll(async()=>Number(await page.getByTestId('moving-unit-'+id).getAttribute('data-motion-fraction'))).toBeGreaterThan(0);
  // Append a peaceful waypoint using the same direct gesture.
  await page.getByTestId('unit-marker-JP-13').click({button:'right',modifiers:['Shift']});
  await expect(page.getByTestId('pending-orders')).toHaveCount(0);
  await expect(page.getByTestId('date')).toHaveText(date);
  await page.keyboard.press('h');
  // H preserves an already-started segment after an hourly step.
  await expect(selected).toContainText('手動優先');
  await expect(page.getByTestId('pending-orders')).toHaveCount(0);
  await expect(page.getByTestId('date')).toHaveText(date);
});

test('自動速度1で日内時刻が進み停止後は維持される',async({page})=>{
  await page.goto('/hoi/');
  await page.getByTestId('btn-new-game').click();
  await page.getByTestId('btn-to-country').click();
  await page.getByTestId('country-JPN').click();
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('game-hour')).toHaveText('00:00');
  await page.getByTestId('speed-1').click();
  await expect(page.getByTestId('game-hour')).not.toHaveText('00:00');
  await page.getByTestId('speed-0').click();
  await expect(page.getByTestId('speed-0')).toHaveClass(/active/);
  // A previously submitted batch may complete after pause. Wait for a stable
  // clock rather than requiring cancellation of an already committed request.
  await expect.poll(async()=>{
    const before=await page.getByTestId('game-hour').innerText();
    await new Promise(resolve=>setTimeout(resolve,300));
    return before===await page.getByTestId('game-hour').innerText();
  }).toBe(true);
});

test('港湾輸送モードで時間を伴う輸送を確定できる',async({page})=>{
  await page.goto('/hoi/');
  await page.getByTestId('btn-new-game').click();
  await page.getByTestId('btn-to-country').click();
  await page.getByTestId('country-JPN').click();
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('map-zoom-in')).toBeEnabled({timeout:30000});
  await page.getByTestId('roster-mode-list').click();
  const row=page.getByTestId('unit-roster').locator('[data-location="JP-27"]').first();
  const id=await row.getAttribute('data-unit-id');
  if(!id)throw new Error('Missing embarkation division');
  const selected=page.getByTestId('unit-roster-'+id);
  await selected.click();
  await page.getByTestId('special-travel-mode').selectOption('sea');
  const destination=page.getByTestId('move-destination');
  const value=await destination.locator('option').evaluateAll(options=>(options.find(o=>o.textContent?.includes('(JP-13)')) as HTMLOptionElement|undefined)?.value);
  if(!value)throw new Error('Missing destination port');
  await destination.selectOption(value);
  await expect(page.getByTestId('destination-movement-preview')).toContainText('予定：約');
  await expect(page.getByTestId('destination-movement-preview')).toContainText(/\d{2}:00/);
  await page.getByTestId('confirm-move').click();
  await expect(selected).toContainText('海上輸送');
  await expect(page.getByTestId('pending-orders')).toHaveCount(0);
  await expect(selected).toHaveAttribute('data-location','JP-27');
  await expect(page.getByTestId('halt-selected')).toBeDisabled();
  await page.getByTestId('btn-step-hour').click();
  await expect(page.getByTestId('game-hour')).toHaveText('01:00');
  await expect(selected).toHaveAttribute('data-location','JP-27');
  await expect(page.getByTestId('unit-arrival-eta')).toContainText('残り約');
});
