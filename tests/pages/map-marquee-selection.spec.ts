import {test,expect} from '@playwright/test';

async function startJapan(page:import('@playwright/test').Page){
  await page.goto('/hoi/');
  await page.getByTestId('btn-new-game').click();
  await page.getByTestId('btn-to-country').click();
  await page.getByTestId('country-JPN').click();
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('map-zoom-in')).toBeEnabled({timeout:30000});
}

test('マウスの矩形選択から師団をまとめて停止し、Ctrlクリックで選択を解除できる',async({page})=>{
  await startJapan(page);
  const tokyo=page.getByTestId('unit-marker-JP-13');
  const osaka=page.getByTestId('unit-marker-JP-27');
  await expect(tokyo).toBeVisible();
  await expect(osaka).toBeVisible();
  const a=await tokyo.boundingBox(),b=await osaka.boundingBox();
  const mapBox=await page.getByTestId('map').boundingBox();
  if(!a||!b||!mapBox)throw Error('map marker geometry unavailable');
  const left=Math.max(mapBox.x+2,Math.min(a.x+a.width/2,b.x+b.width/2)-12);
  const top=Math.max(mapBox.y+2,Math.min(a.y+a.height/2,b.y+b.height/2)-12);
  const right=Math.min(mapBox.x+mapBox.width-2,Math.max(a.x+a.width/2,b.x+b.width/2)+12);
  const bottom=Math.min(mapBox.y+mapBox.height-2,Math.max(a.y+a.height/2,b.y+b.height/2)+12);
  await page.getByTestId('map-box-select').click();
  await expect(page.getByTestId('map-marquee-hint')).toBeVisible();
  await page.mouse.move(left,top);
  await page.mouse.down();
  await page.mouse.move(right,bottom,{steps:8});
  await expect(page.getByTestId('map-marquee-rectangle')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId('map-marquee-rectangle')).toHaveCount(0);
  await expect(tokyo).toHaveAttribute('aria-pressed','true');
  await expect(osaka).toHaveAttribute('aria-pressed','true');
  const count=Number((await page.getByTestId('quick-selected-count').innerText()).match(/\d+/)?.[0]);
  expect(count).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId('quick-halt-selected')).toBeEnabled();
  await page.getByTestId('quick-halt-selected').click();
  await page.getByTestId('apply-pending').click();
  await expect(page.getByTestId('resume-selected-automation')).toBeEnabled();
  await page.getByTestId('map-box-select').click();
  await tokyo.click({modifiers:['Control']});
  await expect(tokyo).toHaveAttribute('aria-pressed','false');
  await tokyo.click({modifiers:['Control']});
  await expect(tokyo).toHaveAttribute('aria-pressed','true');
});

test('師団一覧でShift範囲選択・Ctrlトグルが一括指揮に反映される',async({page})=>{
  await startJapan(page);
  await page.getByTestId('roster-mode-list').click();
  const rows=page.getByTestId('unit-roster').locator('button[data-unit-id]');
  expect(await rows.count()).toBeGreaterThanOrEqual(3);
  await rows.nth(0).click();
  await rows.nth(2).click({modifiers:['Shift']});
  await expect(page.getByTestId('quick-selected-count')).toContainText('3');
  await rows.nth(1).click({modifiers:['Control']});
  await expect(page.getByTestId('quick-selected-count')).toContainText('2');
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed','false');
  await expect(page.getByTestId('quick-halt-selected')).toBeEnabled();
});

test('中ボタンドラッグは地図のパン操作を維持する',async({page})=>{
  await startJapan(page);
  const canvas=page.getByTestId('map').locator('canvas').first();
  const bounds=await canvas.boundingBox();
  if(!bounds)throw Error('canvas not available');
  const original=await canvas.getAttribute('data-camera-x');
  const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down({button:'middle'});
  await page.mouse.move(x+70,y+30,{steps:6});
  await page.mouse.up({button:'middle'});
  await expect(canvas).not.toHaveAttribute('data-camera-x',original??'');
  await expect(page.getByTestId('map-marquee-layer')).toHaveCount(0);
  await expect(page.getByTestId('quick-unit-actions')).toHaveCount(0);
});

test('通常の左ドラッグで師団を選択し詳細パネルを折りたためる',async({page})=>{
  await startJapan(page);
  const marker=page.getByTestId('unit-marker-JP-13');
  await expect(marker).toBeVisible();
  const a=await marker.boundingBox();if(!a)throw Error('marker unavailable');
  const x=a.x+a.width/2,y=a.y+a.height/2;
  // Start on uncovered canvas, not a nearby unit/port or map control.
  const gesture=await page.evaluate(({x,y})=>{
    const map=document.querySelector('[data-testid="map"]')!.getBoundingClientRect();
    for(const d of [32,48,64,80,96,128]){
      for(const sx of [-1,1])for(const sy of [-1,1]){
        const start={x:x+sx*d,y:y+sy*d},end={x:x-sx*8,y:y-sy*8};
        if(start.x<map.left+2||start.x>map.right-2||start.y<map.top+2||start.y>map.bottom-2||end.x<map.left+2||end.x>map.right-2||end.y<map.top+2||end.y>map.bottom-2)continue;
        const el=document.elementFromPoint(start.x,start.y);
        if(el instanceof HTMLCanvasElement&&el.closest('[data-testid="map"]'))return {start,end};
      }
    }
    return null;
  },{x,y});
  if(!gesture)throw Error('uncovered canvas near marker unavailable');
  await page.mouse.move(gesture.start.x,gesture.start.y);await page.mouse.down();
  await page.mouse.move(gesture.end.x,gesture.end.y,{steps:8});
  await expect(page.getByTestId('map-direct-marquee')).toBeVisible();await page.mouse.up();
  await expect(marker).toHaveAttribute('aria-pressed','true');
  await expect(page.getByTestId('map-marquee-layer')).toHaveCount(0);
  await page.getByTestId('toggle-map-details').click();
  await expect(page.getByTestId('map-details-panel')).toBeHidden();
  await page.getByTestId('toggle-map-details').click();
  await expect(page.getByTestId('map-details-panel')).toBeVisible();
});
