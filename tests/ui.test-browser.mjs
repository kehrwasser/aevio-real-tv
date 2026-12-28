import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const url = server.resolvedUrls.local[0];
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  // Deterministic fixtures; no network or real media playback required.
  await page.route('https://**/*', route => route.abort());
  await page.route('**/api/clips', route => route.fulfill({ json: {
    updatedAt: Date.now(), providers: [{ name: 'fixture', status: 'ok' }],
    clips: Array.from({length: 8},(_,i) => ({
      id: String(i), title: 'Testclip '+i, source:'Testsender', url:'https://example.org/'+i+'.mp4',
      duration:90, format:'mp4', thumbnail:'', publishedAt:Date.now(), eventTitle:'Testthema'
    }))
  }}));
  await page.goto(url);
  const key = name => page.keyboard.press(name);
  await page.locator('.station').waitFor();
  assert.match(await page.locator('.station').innerText(), /Das Erste/);
  await key('ArrowUp');
  assert.match(await page.locator('nav .selected').innerText(), /ZDF/);
  assert.equal(await page.locator('.preview video').evaluate(v=>v.muted),true);
  assert.match(await page.locator('.station').innerText(), /Das Erste/);
  await key('ArrowRight');
  assert.match(await page.locator('.timeline .selected').innerText(), /Dokumentation/);
  await key('ArrowLeft'); await key('ArrowLeft'); await key('ArrowRight'); await key('Enter');
  await page.locator('.clip-card').first().waitFor();
  assert.equal(await page.locator('.clip-card').count(),8);
  assert.match(await page.locator('.station').innerText(), /Das Erste/);
  await key('ArrowRight'); await key('ArrowDown');
  assert.match(await page.locator('.clip-card.selected').innerText(), /Testclip 4/);
  await key('Enter');
  assert.equal(await page.locator('.overlay').count(),0);
  assert.match(await page.locator('.station').innerText(), /Testclip 4/);
  assert.equal(await page.locator('.main video').getAttribute('src'),'https://example.org/4.mp4');
  await key('Escape');
  await page.locator('.clip-card.selected').waitFor();
  assert.match(await page.locator('.clip-card.selected').innerText(), /Testclip 4/);
  await key('ArrowUp'); await key('ArrowUp'); await key('ArrowLeft'); await key('Enter');
  await page.locator('nav .selected').waitFor();
  await key('ArrowUp'); await key('Enter');
  assert.match(await page.locator('.station').innerText(), /ZDF/);
  assert.equal(await page.locator('.overlay').count(),0);
  console.log('PASS: live preview, EPG, remote tabs, clip grid, MP4 selection, return to live TV');
} finally { await browser?.close(); await server.close(); }
