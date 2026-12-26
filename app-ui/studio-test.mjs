import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
page.setDefaultTimeout(5000);
const jobs = [];
const errors = [];
page.on('pageerror', e => { console.error(e); errors.push(e); });
const device = {
  id: 'flatbed', name: 'HP Smart Tank 580',
  features: { '--resolution': { options: [150, 300, 600] }, '--mode': { options: ['Color', 'Gray'] },
    '-x': { limits: [0, 215.9] }, '-y': { limits: [0, 297] } },
  settings: { pipeline: { options: ['PDF (JPG | @:pipeline.high-quality)', 'JPG | @:pipeline.high-quality',
    '@:pipeline.ocr | PDF (JPG | @:pipeline.high-quality)', 'PNG'] } }
};
const pixel = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.height = 400;
  return canvas.toDataURL('image/jpeg').split(',')[1];
});
await page.route('**/api/v1/**', route => {
  const path = route.request().url().split('/').pop();
  if (path === 'scan') {
    const job = route.request().postDataJSON();
    jobs.push(job);
    if (job.batch === 'manual' && job.index > 0) return route.fulfill({ json: { image: pixel, index: job.index } });
    return route.fulfill({ json: { file: { name: 'result.pdf' } } });
  }
  return route.fulfill({ json: { context: { devices: [device] }, files: [], preview: { content: pixel } }[path] || {} });
});
const click = name => page.getByRole('button', { name, exact: true }).click();
await page.goto('http://127.0.0.1:4180/');
await click('Scan');
await page.getByText('Download result.pdf').waitFor();
assert.match(jobs[0].pipeline, /ocr/);
for (const width of [1280, 375]) {
  await page.setViewportSize({ width, height: 850 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
await click('Receipt');
await click('Preview');
await page.locator('.crop').waitFor({ state: 'attached' });
await page.waitForTimeout(600);
await click('Scan');
await page.getByText('Download result.pdf').waitFor();
assert(jobs[1].params.width > 0 && jobs[1].params.width <= 216);
await click('ID card');
await click('Scan front');
await click('Scan back');
await page.getByText('Download result.pdf').waitFor();
assert.deepEqual(jobs.slice(2).map(j => j.index), [1, 2, -1]);
await click('Custom');
page.once('dialog', dialog => dialog.accept('Archive'));
await click('Save preset');
await page.reload();
await click('Archive');
await click('Toggle theme');
await page.locator('.studio.dark').waitFor();
assert.deepEqual(errors, []);
await browser.close();
