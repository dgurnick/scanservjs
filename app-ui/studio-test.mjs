import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import nacl from 'tweetnacl';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ colorScheme: 'dark' });
page.setDefaultTimeout(5000);
const jobs = [];
const mail = [];
const server = nacl.box.keyPair();
const previews = [];
const errors = [];
const files = ['archive.pdf', 'receipt.pdf'].map(name => ({ name, sizeString: '2 KB', size: 2048, lastModified: Date.now() }));
page.on('pageerror', e => { console.error(e); errors.push(e); });
const device = {
  id: 'flatbed', name: 'HP Smart Tank 580',
  features: { '--resolution': { options: [150, 300, 600] }, '--mode': { options: ['Color', 'Gray'] },
    '-x': { limits: [0, 215.9] }, '-y': { limits: [0, 297] } },
  settings: { batchMode: { options: ['none', 'manual'] }, filters: { options: ['Auto-straighten'] }, pipeline: { options: ['PDF (JPG | @:pipeline.high-quality)', 'JPG | @:pipeline.high-quality',
    '@:pipeline.ocr | PDF (JPG | @:pipeline.high-quality)', 'PNG'] } }
};
const pixel = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.height = 400;
  return canvas.toDataURL('image/jpeg').split(',')[1];
});
await page.route('**/api/v1/**', route => {
  const url = new URL(route.request().url());
  const path = url.pathname.split('/').pop();
  if (path === 'preview') previews.push([route.request().method(), url.searchParams.get('geometry')]);
  if (url.searchParams.has('geometry')) {
    return route.fulfill({ json: { angle: -3.2, content: pixel,
      bounds: { left: 0.2, top: 0.1, width: 0.5, height: 0.7 } } });
  }
  if (path === 'thumbnail') return route.fulfill({ contentType: 'image/jpeg', body: Buffer.from(pixel, 'base64') });
  if (path === 'files') return route.fulfill({ json: files });
  if (route.request().method() === 'PUT') {
    files.find(f => f.name === path).name = route.request().postDataJSON().newName;
    return route.fulfill({ json: {} });
  }
  if (path === 'scanmail') {
    if (route.request().method() === 'POST') {
      mail.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: { configured: true, sender: 'old@example.org',
      publicKey: Buffer.from(server.publicKey).toString('base64'), recipients: [{ id: 'one', name: 'Archive mailbox' }] } });
  }
  if (path === 'scan') {
    const job = route.request().postDataJSON();
    jobs.push(job);
    if (job.batch === 'manual' && job.index > 0) return route.fulfill({ json: { image: pixel, index: job.index } });
    return route.fulfill({ json: { file: { name: 'result.pdf', autoMail: { status: 'accepted', accepted: 1 } } } });
  }
  return route.fulfill({ json: { context: { devices: [device] }, files: [], preview: { content: pixel } }[path] || {} });
});
const click = name => page.getByRole('button', { name, exact: true }).click();
await page.goto('http://127.0.0.1:4180/');
await click('Scan');
await page.getByText('Download result.pdf').waitFor();
assert.match(jobs[0].pipeline, /ocr/);
await page.getByText('Gmail accepted the scan for 1 recipient(s).').waitFor();
await click('Email result.pdf');
await page.locator('div[role=combobox]').click();
await page.getByRole('option', { name: 'Archive mailbox' }).click();
assert.equal(mail.length, 0);
await click('Send scan');
await page.getByText('Gmail accepted the scan for delivery.').waitFor();
assert.deepEqual(mail, [{ action: 'send', id: 'one', file: 'result.pdf' }]);
await click('Close');
for (const width of [1280, 320, 375]) {
  await page.setViewportSize({ width, height: 850 });
  const summary = page.locator('.summary');
  assert.match(await summary.innerText(), /300 dpi · Gray · OCR PDF/);
  assert(await summary.evaluate(button => {
    const icon = button.querySelector('.v-icon').getBoundingClientRect();
    const text = button.querySelector('span').getBoundingClientRect();
    return text.height <= 22 && text.right <= icon.left && button.scrollWidth <= button.clientWidth &&
      button.scrollHeight <= button.clientHeight;
  }));
  await summary.click();
  await page.locator('.settings select').first().waitFor();
  await summary.click();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
await click('Receipt');
const straighten = page.getByRole('checkbox', { name: 'Auto-straighten' });
assert(await straighten.isChecked());
await click('Preview');
const corrected = page.locator('.crop.corrected');
await corrected.waitFor();
await click('Full page');
await click('Receipt edges');
await straighten.uncheck();
await page.locator('.crop:not(.corrected)').waitFor();
await straighten.check();
await corrected.waitFor();
assert.deepEqual(previews, [['POST', null], ['GET', null], ['GET', '1']]);
await page.waitForTimeout(600);
await click('Scan');
await page.getByText('Download result.pdf').waitFor();
assert.deepEqual(jobs[0].filters, []);
assert.deepEqual(jobs[1].filters, []);
assert.equal(jobs[1].params.width, undefined);
assert.equal(jobs[1].previewCrop.angle, -3.2);
for (const [key, expected] of Object.entries({ width: 0.5, height: 0.7, left: 0.2, top: 0.1 })) {
  assert(Math.abs(jobs[1].previewCrop[key] - expected) < 0.01, JSON.stringify(jobs[1]));
}
await click('ID card');
await click('Scan front');
await click('Scan back');
await page.getByText('Download result.pdf').waitFor();
assert.deepEqual(jobs.slice(2).map(j => j.index), [1, 2, -1]);
await click('Document');
await page.getByLabel('Multiple pages').check();
await click('Scan');
await click('Next page');
await click('Rescan page');
await click('Finish');
await page.getByText('Download result.pdf').waitFor();
assert.deepEqual(jobs.slice(5).map(j => j.index), [1, 2, 2, -1]);
await click('Custom');
await straighten.check();
page.once('dialog', dialog => dialog.accept('Archive'));
await click('Save preset');
await page.reload();
await click('Archive');
assert(await straighten.isChecked());
async function checkButtons(scheme, ink, panel) {
  await page.mouse.move(0, 0);
  for (const selector of ['.presets button[aria-pressed=false]', '.actions button:not(.primary)']) {
    const styles = await page.locator(selector).first().evaluate(button => {
      const css = getComputedStyle(button);
      const icon = button.querySelector('.v-icon');
      return [css.colorScheme, css.color, css.backgroundColor,
        getComputedStyle(button.closest('fieldset, section')).backgroundColor,
        icon ? getComputedStyle(icon).color : css.color];
    });
    assert.deepEqual(styles, [scheme, ink, 'rgba(0, 0, 0, 0)', panel, ink]);
  }
}
await checkButtons('light', 'rgb(20, 46, 54)', 'rgb(255, 255, 255)');
await click('Toggle theme');
await page.locator('.studio.dark').waitFor();
await checkButtons('dark', 'rgb(237, 248, 247)', 'rgb(23, 41, 47)');
const navigate = name => page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
await navigate('Files');
await page.getByRole('searchbox').fill('receipt');
await page.getByRole('button', { name: 'Rename receipt.pdf' }).waitFor();
assert.equal(await page.locator('article').count(), 1);
page.once('dialog', dialog => dialog.accept('receipt-new.pdf'));
await click('Rename receipt.pdf');
await page.getByRole('button', { name: 'Delete receipt-new.pdf' }).waitFor();
page.once('dialog', dialog => dialog.dismiss());
await click('Delete receipt-new.pdf');
assert.equal(files.length, 2);
assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await navigate('Settings');
await page.locator('.studio.dark').waitFor();
const title = page.getByRole('textbox', { name: 'App title' });
await title.fill('Kitchen & Office');
assert.equal(await page.title(), 'Kitchen & Office');
assert.equal(await page.locator('.logo').innerText(), 'Kitchen & Office');
await page.reload();
await title.waitFor();
assert.equal(await title.inputValue(), 'Kitchen & Office');
assert.equal(await page.title(), 'Kitchen & Office');
await title.fill('W'.repeat(64));
assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await title.fill('');
assert.equal(await page.title(), 'scanservjs');
await page.getByLabel('Show file thumbnails').uncheck();
assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await page.getByRole('textbox', { name: 'Display name' }).fill('Family');
await page.getByRole('textbox', { name: 'Recipient email' }).fill('family@example.org');
await Promise.all([
  page.waitForResponse(r => r.url().endsWith('/scanmail') && r.request().method() === 'POST'),
  click('Add recipient')
]);
assert.equal(mail[1].action, 'add');
assert.equal(mail[1].email, 'family@example.org');
await click('Change');
await page.getByLabel('Gmail address').fill('sender@example.org');
await page.getByLabel('Google app password', { exact: true }).fill('abcd efgh ijkl mnop');
await click('Verify and save');
await page.getByText('Gmail verified and saved.').waitFor();
assert.equal(mail[2].action, 'configure');
const encrypted = Buffer.from(mail[2].credentials, 'base64');
const data = nacl.box.open(encrypted.subarray(24), encrypted.subarray(0, 24),
  Buffer.from(mail[2].clientKey, 'base64'), server.secretKey);
assert.deepEqual(JSON.parse(new TextDecoder().decode(data)), { sender: 'sender@example.org', password: 'abcdefghijklmnop' });
assert(!JSON.stringify(mail).includes('abcdefghijklmnop'));
page.once('dialog', dialog => dialog.accept());
const auto = page.getByRole('switch', { name: 'Auto-send to Archive mailbox' });
await auto.click();
await page.getByText('Automatic delivery enabled.').waitFor();
assert.deepEqual(mail[3], { action: 'automatic', id: 'one', enabled: true });
await auto.click();
await page.getByText('Automatic delivery disabled.').waitFor();
await navigate('Files');
await page.locator('article').first().waitFor();
assert.equal(await page.locator('article img').count(), 0);
await navigate('Scan');
await page.getByText('Scan preset').waitFor();
await page.goto('http://127.0.0.1:4180/#/scan');
await page.waitForURL('**/#/');
assert.equal(await page.getByText('Classic').count(), 0);
assert.deepEqual(errors, []);
await browser.close();
