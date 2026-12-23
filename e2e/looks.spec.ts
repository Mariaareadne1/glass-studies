import { expect, test } from '@playwright/test';
import { collectErrors, imageDiff, openStudy } from './helpers';

test('surface looks: 01 and 04 switch between ceramic, glass block, frosted, reeded, window and liquid; others have no switch', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  const focus = await openStudy(page, 'solar');
  const stage = focus.locator('.glass-stage');
  await expect(focus.getByTestId('look-ceramic')).toHaveAttribute('aria-checked', 'true');
  await expect(focus.getByTestId('pattern-wave')).toHaveCount(0);
  await page.waitForTimeout(300);
  const ceramic = await stage.screenshot();
  await focus.getByTestId('look-block').click();
  // block faces
  const faces: Buffer[] = [];
  for (const p of ['wave', 'diamond', 'reeds', 'clear']) {
    await focus.getByTestId(`pattern-${p}`).click();
    await expect(focus.getByTestId(`pattern-${p}`)).toHaveAttribute('aria-checked', 'true');
    await page.waitForTimeout(300);
    faces.push(await stage.screenshot());
  }
  for (let i = 1; i < faces.length; i++) expect(await imageDiff(page, faces[i - 1], faces[i])).toBeGreaterThan(0.005);
  const shots: Buffer[] = [];
  shots.push(ceramic);
  for (const id of ['block', 'frosted', 'reeded', 'window', 'liquid']) {
    await focus.getByTestId(`look-${id}`).click();
    await expect(focus.getByTestId(`look-${id}`)).toHaveAttribute('aria-checked', 'true');
    await page.waitForTimeout(400);
    shots.push(await stage.screenshot());
  }
  // every look renders differently
  for (let i = 1; i < shots.length; i++) expect(await imageDiff(page, shots[i - 1], shots[i])).toBeGreaterThan(0.005);
  // the switch still works in a tile look, and the choice persists
  await focus.getByTestId('look-block').click();
  await expect(focus.getByTestId('pattern-wave')).toHaveCount(1);
  await focus.getByTestId('look-frosted').click();
  await expect(focus.getByTestId('pattern-wave')).toHaveCount(0);
  await focus.getByRole('switch', { name: 'Daylight' }).press('ArrowRight');
  await expect(focus.getByRole('switch', { name: 'Daylight' })).toHaveAttribute('aria-checked', 'true');
  await page.goto('/#/study/thermal');
  await expect(page.locator('.focus').getByTestId('look-frosted')).toHaveAttribute('aria-checked', 'true');
  await page.goto('/#/study/halo');
  await expect(page.locator('.focus').getByTestId('look-frosted')).toHaveCount(0);
  expect(errors).toEqual([]);
});
