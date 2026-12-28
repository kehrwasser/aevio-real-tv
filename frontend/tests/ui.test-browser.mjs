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
  const now=Date.now();
  await page.route('**/api/epg',route=>route.fulfill({json:{
    updatedAt:now, channels:{
      'Das Erste':{updatedAt:now,provider:'fixture',status:'ok',programmes:[
        {title:'Erste Testsendung',subtitle:'',description:'EPG-Test',start:now-600000,end:now+600000}
      ]},
      'ZDF':{updatedAt:now,provider:'fixture',status:'ok',programmes:[
        {title:'Aktuelle Testsendung',subtitle:'',description:'Eine ausführliche Programmbeschreibung mit vielen Details. '.repeat(60),start:now-600000,end:now+600000},
        {title:'Nächste Testsendung',subtitle:'',description:'',start:now+600000,end:now+3600000},
        {title:'Dritte Testsendung',subtitle:'',description:'',start:now+3600000,end:now+7200000}
      ]}
    }
  }}));

  await page.route('**/api/clips/thumbnail/*', route => route.fulfill({
    contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRokAAAAASUVORK5CYII=','base64')
  }));
  await page.route('**/api/clips', route => route.fulfill({ json: {
    updatedAt: Date.now(), providers: [{ name: 'fixture', status: 'ok' }],
    clips: Array.from({length: 8},(_,i) => ({
      id: String(i).padStart(24,'0'), title: 'Testclip '+i, source:'Testsender', url:'https://example.org/'+i+'.mp4',
      duration:90, format:'mp4', thumbnail:'', publishedAt:Date.now(), eventTitle:'Testthema'
    }))
  }}));
  await page.goto(url);
  const key = name => page.keyboard.press(name);
  await page.locator('.station').waitFor();
  assert.match(await page.locator('.station').innerText(), /Das Erste/);
  await key('ArrowUp');
  assert.match(await page.locator('nav .selected').innerText(), /DELUXE MUSIC/);
  await page.getByText('Keine Programmdaten verfügbar.',{exact:true}).waitFor();
  assert.equal(await page.locator('nav button').count(), 22);
  assert.equal(await page.locator('.channel-list').evaluate(list => {
    const row = list.querySelector('.selected').getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    return row.top >= bounds.top - 1 && row.bottom <= bounds.bottom + 1;
  }), true);
  assert.match(await page.locator('.station').innerText(), /Das Erste/);
  const liveHeight=await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height);
  await key('ArrowDown');
  assert.match(await page.locator('nav .selected').innerText(), /Das Erste/);
  assert.equal(await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height),liveHeight);
  await key('ArrowDown');
  assert.match(await page.locator('nav .selected').innerText(), /ZDF/);
  await key('ArrowUp');
  assert.match(await page.locator('nav .selected').innerText(), /Das Erste/);
  await key('ArrowDown');
  assert.equal(await page.locator('.preview video').evaluate(v=>v.muted),true);
  assert.match(await page.locator('.station').innerText(), /Das Erste/);
  await page.locator('.programme-guide h1').filter({hasText:'Aktuelle Testsendung'}).waitFor();
  assert.equal(await page.locator('progress.programme-progress').count(),1);
  assert.equal(await page.locator('.programme-card').count(),2);
  assert.match(await page.locator('.programme-card').first().innerText(),/JETZT.*Aktuelle Testsendung/s);
  assert.match(await page.locator('.programme-card').last().innerText(),/DANACH.*Nächste Testsendung/s);
  assert.equal(await page.getByText('Dritte Testsendung').count(),0);
  assert.equal(await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height),liveHeight);
  await key('ArrowRight');
  assert.match(await page.locator('.programme-guide h1').innerText(),/Aktuelle Testsendung/);
  const more=page.getByRole('button',{name:'Mehr anzeigen'});
  await more.waitFor();
  assert.equal(await page.locator('.programme-description').evaluate(el=>el.scrollHeight>el.clientHeight),true);
  await more.click();
  assert.equal(await page.locator('.programme-card').count(),0);
  assert.equal(await page.locator('.tune-button').count(),0);
  assert.equal(await page.getByRole('button',{name:'Weniger anzeigen'}).getAttribute('aria-expanded'),'true');
  assert.equal(await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height),liveHeight);
  await page.getByRole('button',{name:'Weniger anzeigen'}).click();
  assert.equal(await page.locator('.programme-card').count(),2);
  assert.equal(await page.locator('.tune-button').count(),1);
  assert.equal(await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height),liveHeight);
  await key('i');
  assert.equal(await page.locator('.programme-card').count(),0);
  await key('i');
  assert.equal(await page.locator('.programme-card').count(),2);
  await page.getByRole('button',{name:'Overlay schließen'}).click();
  assert.equal(await page.locator('.overlay').count(),0);
  await key('ArrowDown');
  await page.mouse.click(10,10);
  assert.equal(await page.locator('.overlay').count(),0);
  assert.match(await page.locator('.station').innerText(),/Das Erste/);
  await key('2');
  assert.equal(await page.locator('[aria-keyshortcuts="2"]').getAttribute('aria-selected'),'true');
  await page.locator('.clip-card').first().waitFor();
  assert.equal(await page.locator('.clip-card').count(),8);
  await page.waitForFunction(()=>document.querySelector('.clip-card img')?.naturalWidth>0);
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
  await key('1');
  assert.equal(await page.locator('[aria-keyshortcuts="1"]').getAttribute('aria-selected'),'true');
  await page.locator('nav .selected').waitFor();
  await key('ArrowDown'); await key('Enter');
  assert.match(await page.locator('.station').innerText(), /ZDF/);
  assert.equal(await page.locator('.overlay').count(),0);
  await key('2');
  await page.locator('.clip-card').first().waitFor();
  assert.equal(await page.locator('[aria-keyshortcuts="2"]').getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height),liveHeight);
  await page.mouse.click(10,10);
  assert.equal(await page.locator('.overlay').count(),0);
  await key('2');
  await page.getByRole('button',{name:'Overlay schließen'}).click();
  assert.equal(await page.locator('.overlay').count(),0);
  // At narrow widths the two slots still stay side by side and the live
  // guide's height is independent of the selected programme.
  await page.setViewportSize({width:390,height:844});
  await key('1');
  await page.locator('.programme-guide h1').filter({hasText:'Aktuelle Testsendung'}).waitFor();
  const mobileHeight=await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height);
  const [firstCard,secondCard]=await page.locator('.programme-card').evaluateAll(elements=>elements.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y};}));
  assert.equal(firstCard.y,secondCard.y);
  assert.ok(secondCard.x>firstCard.x);
  await key('ArrowUp');
  assert.equal(await page.locator('.overlay').evaluate(el=>el.getBoundingClientRect().height),mobileHeight);
  await page.getByRole('button',{name:'Overlay schließen'}).click();
  assert.equal(await page.locator('.overlay').count(),0);
  console.log('PASS: corrected arrows, mode shortcuts from closed/open overlay, thumbnail loading, preview, clip selection, return to live TV');
} finally { await browser?.close(); await server.close(); }
