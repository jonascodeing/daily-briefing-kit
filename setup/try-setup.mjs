/**
 * Goes through the setup as people do who are in a hurry, press at random, come back later or
 * have odd names. First the page that asks the questions, then the page for further accounts.
 * Part of `npm run scan`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { setupPage } from './page.mjs';
import { copyFor } from './new-person.mjs';

const SAVED = 'briefing-setup-2';
/** What a browser may have kept from an earlier visit: whole, half, or damaged. */
const EARLIER = [undefined, '{', 'null', '{"computer":"mac","at":2}', '{"computer":"toString","plan":"personal","reads":["mail"],"at":9}', '{"computer":"windows","plan":"business","reads":["texts","mail"],"many":99,"at":2}', '{"computer":"mac","plan":"personal","reads":"mail","at":-1,"ok":[5,null]}', '{"computer":"mac","plan":"personal","way":"browser","reads":["mail","texts"],"at":2}', '{"computer":"windows","plan":"personal","way":"__proto__","reads":["mail"],"at":2}'];
const VIEWS = [{ width: 1100, height: 820 }, { width: 375, height: 667 }, { width: 320, height: 568 }];
const dice = seed => { let x = seed * 7919 + 13; return n => { x = (x * 1103515245 + 12345) & 0x7fffffff; return (x >> 8) % n; }; };

/** In the page: what must hold on every screen, whatever was pressed. */
const wrongHere = () => {
  const out = [], flow = document.getElementById('flow'), screen = document.getElementById('screen');
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('the page slides sideways');
  if (!flow?.open) return out;
  const at = document.getElementById('bars').getAttribute('aria-label'), next = screen.querySelector('.next');
  if (flow.scrollWidth > flow.clientWidth + 1) out.push('the questions slide sideways');
  if (screen.querySelectorAll('h2').length !== 1) out.push('a screen without its heading');
  if (/undefined|NaN|\[object/.test(screen.innerText)) out.push('odd words on the screen');
  if (at === 'Question 1 of 2' && next.disabled !== !(screen.querySelector('[name=computer]:checked') && screen.querySelector('[name=plan]:checked'))) out.push('Continue does not fit the first answers');
  if (at === 'Question 2 of 2' && next.disabled === [...screen.querySelectorAll('.all input')].some(i => i.checked)) out.push('Continue does not fit what may be read');
  if (at === 'Your steps') { const short = screen.querySelector('.short').innerText; if (/Windows/.test(short) && /Text messages/.test(short)) out.push('text messages with Windows'); if (screen.querySelectorAll('.mine > li:not(.part)').length < 2) out.push('hardly any steps'); if (screen.querySelectorAll('#way').length !== 1) out.push('no way to choose between the app and the browser'); }
  return out;
};

async function questions({ browser, url, find, seed }) {
  const lane = async nth => {
    const rnd = dice(seed + nth), where = `the setup page, visitor ${nth + 1}`, view = VIEWS[nth % 3];
    const ctx = await browser.newContext({ viewport: view, reducedMotion: 'reduce' }), page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => find(where, `the page stopped: ${e.message}`));
    await ctx.route(/^https?:/, r => r.fulfill({ contentType: 'text/html', body: 'elsewhere' }));
    ctx.on('page', p => { if (p !== page) p.close().catch(() => {}); });
    await page.addInitScript(([key, value, platform]) => {
      Object.defineProperty(navigator, 'platform', { get: () => platform }); Object.defineProperty(navigator, 'userAgentData', { get: () => undefined });
      if (value !== null && !sessionStorage.been) { sessionStorage.been = 1; localStorage.setItem(key, value); }
    }, [SAVED, EARLIER[nth % EARLIER.length] ?? null, ['MacIntel', 'Win32', ''][nth % 3]]);
    try {
      await page.goto(url);
      for (let i = 0; i < 60; i++) {
        const r = rnd(20);
        if (r === 0) await page.reload();
        else if (r === 1) await page.keyboard.press(['Escape', 'Enter', 'Tab', 'Space'][rnd(4)]);
        else if (r === 2 && await page.locator('.mails input:visible').count()) await page.locator('.mails input:visible').first().fill(['a@b.example', 'Ana <ana@farm.example>', 'x', '<b>@x.example'][rnd(4)]);
        else await page.evaluate(k => { const flow = document.getElementById('flow'); if (!flow.open) return document.querySelector('.start').click(); const all = [...flow.querySelectorAll('button,label,summary')].filter(e => e.offsetParent && !e.disabled && e.id !== 'shut'); all[k % all.length]?.click(); }, rnd(99999));
        if (i % 3 === 0) for (const what of await page.evaluate(wrongHere)) find(where, `${what} (press ${i})`);
      }
    } catch (e) { find(where, e.message); }
    await ctx.close();
  };
  for (let i = 0; i < 9; i += 3) await Promise.all([lane(i), lane(i + 1), lane(i + 2)]);

  // Claude shows the page in a frame and opens every link itself, whatever the page says. "Set up" must stay on the page there, also when it is pressed before the page is ready.
  for (const [which, early] of [[0], [1], [2], [1, true]]) {
    const where = `"Set up" number ${which + 1}${early ? ', pressed early' : ''}`, ctx = await browser.newContext({ viewport: VIEWS[0], reducedMotion: 'reduce' }), page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    await page.addInitScript(([n, early]) => {
      window.addEventListener('click', e => { const a = e.target.closest?.('a[href^="http"]'); if (a) window.left = a.href; }, true);
      if (early) new MutationObserver((_, me) => { const b = document.querySelectorAll('.start')[n]; if (b) { me.disconnect(); b.click(); } }).observe(document, { childList: true, subtree: true });
    }, [which, early]);
    try {
      await page.goto(url); if (!early) await page.locator('.start').nth(which).click(); await page.waitForTimeout(200);
      const [open, left] = await page.evaluate(() => [document.getElementById('flow').open, window.left]);
      if (!open) find(where, 'the questions do not come up'); if (left) find(where, `it leads away to ${left.slice(0, 40)}`);
    } catch (e) { find(where, e.message); }
    await ctx.close();
  }

  // Straight through on each computer: what Claude is told must be what was chosen.
  for (const [platform, computer, plan, training] of [['MacIntel', 'Mac', 'Personal', true], ['Win32', 'Windows', 'Personal', false], ['MacIntel', 'Mac', 'Business', null]]) {
    const where = `the setup on ${computer}, ${plan}`, ctx = await browser.newContext({ viewport: VIEWS[0], reducedMotion: 'reduce', timezoneId: 'America/Denver' }), page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    await page.addInitScript(p => { Object.defineProperty(navigator, 'platform', { get: () => p }); Object.defineProperty(navigator, 'userAgentData', { get: () => undefined }); }, platform);
    try {
      await page.goto(url); await page.locator('.start').first().click(); await page.waitForTimeout(400);
      await page.locator('.opt', { hasText: plan }).first().click(); await page.getByText('What may it read?').waitFor(); await page.waitForTimeout(400);
      if (await page.locator('.item .all input:checked').count()) find(where, 'something is on that nobody chose');
      await page.locator('.item .all', { hasText: 'Google' }).click();
      const quiet = page.locator('.guard input');
      if (await quiet.count() !== (training === null ? 0 : 1)) find(where, 'the switch about AI training belongs to a personal plan, and only there');
      if (training === false) await quiet.click();
      if (training === true && !await quiet.isChecked()) find(where, 'chats are not kept out of AI training from the start');
      await page.locator('.next').click(); await page.waitForTimeout(400);
      // On a computer the app comes first. Its message must hold the same choices, and be copied in case the app does not open.
      if (await page.locator('.mine > li').count() !== (plan === 'Business' ? 3 : 2)) find(where, 'with the app there are more steps than needed');
      await page.locator('.mine summary', { hasText: 'Open the app and press send' }).click();
      const app = await page.locator('#open').getAttribute('href'), beside = decodeURIComponent(app.split('?q=')[1]);
      if (!app.startsWith('claude://code/new?q=')) find(where, 'the button does not open the app');
      for (const words of ['START-BESIDE.md', `My computer: ${computer}`, '(mail)', 'My time zone: ']) if (!beside.includes(words)) find(where, `the message for the app does not say "${words}"`);
      await page.evaluate(() => { const a = document.getElementById('open'); a.removeAttribute('href'); navigator.clipboard.writeText = async t => { window.copied = t; }; a.click(); });
      if (await page.evaluate(() => window.copied) !== beside) find(where, 'the message for the app is not copied');
      if (!await page.getByText('Nothing opened?').isVisible()) find(where, 'it does not say what to do if the app does not open');
      await page.locator('#way').click(); await page.waitForTimeout(400);
      if (await page.locator('.mine summary', { hasText: 'out of AI training' }).count() !== (training ? 1 : 0)) find(where, 'the step about AI training does not fit the switch');
      await page.locator('.mine summary', { hasText: 'Open Claude and press send' }).click();
      const told = decodeURIComponent((await page.locator('#open').getAttribute('href')).split('prompt=')[1]);
      for (const words of [`My computer: ${computer}`, 'Google accounts: 1', '(mail)', '(calendar)', '(drive)', 'My time zone: ']) if (!told.includes(words)) find(where, `the message for Claude does not say "${words}"`);
      if (told.includes('- Training: ') !== !!training) find(where, 'the message for Claude says something else about AI training');
      if (/\{\{|undefined/.test(told)) find(where, 'the message for Claude has a blank in it');
    } catch (e) { find(where, e.message); }
    await ctx.close();
  }
}

/** The page for further accounts, for addresses as long and as odd as they come. */
async function accounts({ browser, find, seed, tmp }) {
  const at = path.join(tmp, 'copy'), where = 'the page for further accounts', far = 'maria.with.a.very.long.name@greenfield-community-farm.example', odd = "o'neil@farm.example";
  copyFor(at, { name: "Ana O'Neil", email: 'ana@gmail.com', timezone: 'America/Chicago', sources: ['mail', 'calendar', 'drive'], accounts: [{ email: far, through: 'helper', reads: ['mail', 'drive'] }, { email: odd, through: 'helper', reads: ['mail'] }] });
  const run = (...a) => { const r = spawnSync(a[0], a.slice(1), { cwd: at, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr || r.stdout); };
  run('git', 'init', '-q'); run('git', 'remote', 'add', 'origin', 'https://github.com/ana/daily-briefing.git');
  run(process.execPath, 'src/helper/page.mjs', '--calendars', `${far},${odd}`);
  for (const view of VIEWS) {
    const rnd = dice(seed + view.width), ctx = await browser.newContext({ viewport: view, reducedMotion: 'reduce' }), page = await ctx.newPage(), on = `${where}, ${view.width} wide`;
    page.setDefaultTimeout(5000); page.on('pageerror', e => find(on, `the page stopped: ${e.message}`)); await ctx.route(/^https?:/, r => r.fulfill({ body: 'elsewhere' }));
    await page.goto(`file://${at}/dist/accounts.html`);
    for (const n of [0, 1]) { const text = await page.locator(`#text-${n}`).evaluate(e => e.textContent); try { new Function(text); } catch (e) { find(on, `the text for account ${n + 1} is no working script: ${e.message}`); } }
    for (let i = 0; i < 80; i++) {
      await page.evaluate(k => { const all = [...document.querySelectorAll('button,summary')].filter(e => e.offsetParent); all[k % all.length]?.click(); }, rnd(99999));
      if (i % 8 === 0) for (const what of await page.evaluate(() => (document.documentElement.scrollWidth > innerWidth + 1 ? ['the page slides sideways'] : []))) find(on, what);
    }
    await page.evaluate(() => { for (const d of document.querySelectorAll('.part')) d.open = true; });
    const out = await page.evaluate(() => [...document.querySelectorAll('.part *')].filter(e => e.offsetParent && !e.closest('.g-win') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.textContent.slice(0, 40))[0]);
    if (out) find(on, `outside the screen: ${out}`);
    await ctx.close();
  }
}

export async function trySetup({ browser, find, seed }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-setup-')), file = path.join(tmp, 'setup-page.html');
  try {
    fs.writeFileSync(file, setupPage());
    await Promise.all([questions({ browser, url: `file://${file}`, find, seed }), accounts({ browser, find, seed, tmp })]);
  } catch (e) { find('the setup', e.stack); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
