/**
 * Looks for bugs before people meet them.
 *
 *   npm run scan             about a minute; today's number decides the invented mail
 *   npm run scan -- 1234     the same mail as another time, to repeat what it found
 *   npm run scan -- --keep <folder>     also leaves the pages there, to look at
 *
 * It plays whole mornings with invented mail: busy, empty, odd and broken ones, in several
 * places of the world. It then opens each page in a browser as a phone and a computer would,
 * reads it for nonsense, presses the buttons, and keeps an invented calendar on it. And it goes
 * through the setup, pressing at random. One line for each thing it finds, with
 * the way to repeat it. Without a browser it checks the rest and says so.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { days, inbox, oddDays, oddFiles, oddMail, oddTexts } from './invented.mjs';
import { freshStart, fromMicrosoft, workshop } from './practice.mjs';
import { maker } from './new-person.mjs';
import { tryCalendar } from './try-calendar.mjs';
import { tryTasks } from './try-tasks.mjs';
import { trySetup } from './try-setup.mjs';

const args = process.argv.slice(2), keepAt = args.indexOf('--keep'), keep = keepAt >= 0 ? path.resolve(args.splice(keepAt, 2)[1]) : '';
const SELF = fileURLToPath(import.meta.url);
const seed = Number(args.find(a => /^\d+$/.test(a))) || Number(new Date().toISOString().slice(0, 10).replace(/-/g, ''));
const found = [];
const find = (where, what) => { const line = `FOUND  ${where}: ${String(what).replace(/\s+/g, ' ').slice(0, 400)}`; if (!found.includes(line)) { found.push(line); console.log(line); } };

/** Which morning this process plays. Without it, one process for each is started. */
const onlyAt = args.indexOf('--only'), only = onlyAt >= 0 ? Number(args.splice(onlyAt, 2)[1]) : -1;
const maria = { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/Chicago' };
const BUCKETS = [{ id: 'people', name: 'Family & friends', about: 'People I know' }, { id: 'work', name: 'Work', about: 'Colleagues' }, { id: 'money', name: 'Money', about: 'Bills' }, { id: 'orders', name: 'Orders', about: 'Things I bought' }, { id: 'news', name: 'News and offers', about: 'Newsletters' }];
const searches = threads => { const out = []; for (let i = 0; i < Math.max(threads.length, 1); i += 50) out.push({ threads: threads.slice(i, i + 50).map(({ kind, ...t }) => t) }); return out; };
/** One on each side of the page, the second without the line it should have. */
const STORIES = [
  { id: 'fence', title: 'The fence: yes or no', synopsis: 'Joan can start next week. She needs a yes or no by Friday.', status: 'action_required', priority: 5, development: 'Joan can start next week.', background: 'You asked three firms.', action: 'Tell Joan yes or no', memory: 'Waiting.' },
  { id: 'seed', title: 'Clover </script><b>seed', status: 'awaiting_reply', priority: 2, development: 'You asked Tomas for clover', memory: 'Ordered.' }];
const RELEASE = { version: 7, commit: 'a'.repeat(40) };
const calendar = (me, events) => ({ summary: me, events });

const MORNINGS = [
  { name: 'a busy day, 150 mails', bills: true, who: maria, mail: () => inbox(maria.email, { seed }), events: () => days(maria.email), maker: { name: 'Ana’s son Robin', support: 'https://ko-fi.com/example', contact: 'robin@example.com' }, choices: { buckets: { list: BUCKETS }, page: { welcomed: '2026-01-05T08:00:00Z' } } },
  { name: 'an empty mailbox', who: { name: 'José', email: 'jose@school.example', timezone: 'Asia/Kolkata' }, mail: () => [], events: () => [], choices: {} },
  { name: 'odd mail, texts and files', texts: oddTexts, files: oddFiles, who: { ...maria, timezone: 'Pacific/Auckland', sources: ['mail', 'calendar', 'drive', 'texts'] }, mail: () => oddMail(maria.email), events: () => oddDays(), choices: { buckets: { list: [{ name: '</script><b>x' }, { name: 'x'.repeat(90), from: ['@example.com', 'nonsense', null] }, null, 'text'] }, moves: { map: { '0dd1': { to: 'gone', at: 'never' }, '0dd4': null } }, wishes: { always: '</script>', never: 7 }, page: null } },
  { name: 'odd mail among ordinary mail', who: { ...maria, timezone: 'America/Los_Angeles' }, mail: () => [...inbox(maria.email, { seed: seed + 1, perDay: 40 }), ...oddMail(maria.email)], events: () => [...days(maria.email), ...oddDays()], choices: null },
  { name: 'choices that make no sense', who: { ...maria, timezone: 'Europe/London' }, mail: () => inbox(maria.email, { seed: seed + 2, perDay: 30 }), events: () => days(maria.email), choices: { buckets: { list: 'none' }, moves: [], wishes: 'x' } },
  { name: 'no buckets at all', who: maria, mail: () => inbox(maria.email, { seed: seed + 3, perDay: 20 }), events: () => days(maria.email), choices: { buckets: { list: [] } } },
  { name: 'only texts and files', texts: oddTexts, files: oddFiles, who: { ...maria, sources: ['drive', 'texts'] }, mail: () => [], events: () => [], choices: {} },
  { name: 'several accounts, one silent', microsoft: true, who: { ...maria, sources: ['mail', 'calendar', 'outlook', 'outlookcal', 'onedrive'], accounts: [{ email: 'maria@outlook.com', kind: 'microsoft' }, { email: 'maria@farm.example', through: 'helper', reads: ['mail', 'calendar'] }] }, mail: () => [...inbox(maria.email, { seed: seed + 4, perDay: 15 }), ...oddMail(maria.email)], events: () => days(maria.email), choices: { buckets: { list: BUCKETS } } }
];
const chose = (m, id) => (m.who.sources || ['mail', 'calendar']).includes(id);

/** The stories, each about one of the invented conversations if there is one: the first unanswered, the second answered. */
function about(shop, mail) {
  const links = JSON.parse(shop.read('thread-links.json')), nameOf = t => t && links.find(l => l.threadIds.includes(t.id))?.names[0];
  const talks = mail.filter(t => ['people', 'work'].includes(t.kind)), keys = [talks.find(t => t.messages.length === 1), talks.find(t => t.messages.length === 2)].map(nameOf);
  return STORIES.map((s, i) => ({ ...s, conversationKeys: keys[i] ? [keys[i]] : [] }));
}

/** One morning from the first script to the page, then the next run on top of it. */
function play(m) {
  const shop = workshop(m.who, { maker: m.maker, release: RELEASE }), pages = [], told = new Set();
  const step = (name, fn) => { try { return fn(); } catch (err) { find(m.name, `${name} stopped: ${String(err.stderr || err.message).split('\n').filter(l => /Error|at .*\.mjs|NOTED|not |must/i.test(l)).slice(0, 4).join(' | ')}`); throw Object.assign(new Error('stopped'), { told: true }); } };
  try {
    const mail = m.mail(), events = m.events(), outlook = m.microsoft ? fromMicrosoft() : [];
    for (const update of [false, true]) {
      if (update) freshStart(shop);
      if (m.texts) shop.sendTexts(m.texts());
      shop.received([...searches(mail), calendar(m.who.email, events), ...(m.files ? [{ asked: "modifiedTime > 'x'", files: m.files() }, { asked: "followUp = 'actionitems'", files: m.files().slice(0, 3) }, { asked: 'nothing' }] : []), ...outlook], m.bills ? { ...m.choices, bills: { on: true } } : m.choices);
      step('saving what was read', () => shop.node('save-connector-results', '--fresh'));
      const log = step('gathering', () => shop.node('run-full-briefing', ...(update ? ['--update'] : [])));
      const bad = log.match(/^.*(?:\bNaN\b|undefined|\[object Object\]|Invalid Date).*$/m);
      if (bad) find(m.name, `the gathering says: ${bad[0]}`);
      const sort = shop.read('sort.md'), toSort = [...sort.matchAll(/^(s\w+) \| /gm)].map(x => x[1]);
      if (update && toSort.length) find(m.name, `${toSort.length} messages had to be sorted a second time`);
      const toTell = [...sort.matchAll(/^## (s\w+) /gm)].map(x => x[1]);
      const twice = toTell.filter(k => told.has(k)); toTell.forEach(k => told.add(k));
      if (twice.length) find(m.name, `${twice.length} conversations needed their line a second time`);
      if (toSort.length || toTell.length) {
        // Sorted as the mail was invented where the buckets are the usual ones, else into the first.
        const ids = [...sort.matchAll(/^- ([\w-]+): /gm)].map(x => x[1]), kindOf = new Map(mail.map(t => [t.messages[0]?.subject, t.kind])), answer = {};
        for (const l of sort.split('\n')) { const x = l.match(/^(s\w+) \| .*? \| (.*?) \| /), kind = x && kindOf.get(x[2]); if (x) (answer[ids.includes(kind) ? kind : ids[0]] ||= []).push(x[1]); }
        answer.lines = Object.fromEntries(toTell.map((k, i) => [k, `Line for <b>${'conversation '.repeat(i % 9 + 1)}</b>`]));
        fs.writeFileSync(path.join(shop.tmp, 'sorted.json'), JSON.stringify(answer));
        const took = step('sorting', () => shop.node('sort-mail', path.join(shop.tmp, 'sorted.json')));
        if (/^PROBLEM|\bcorrect\b/m.test(took)) find(m.name, `the sorting refused: ${took}`);
      }
      fs.writeFileSync(path.join(shop.tmp, 'brief.json'), JSON.stringify(update ? {} : { bottomLine: 'A practice day.', keyPoints: [], items: about(shop, mail), otherDevelopments: [] }));
      step('taking in the brief', () => shop.node('merge-narrative', path.join(shop.tmp, 'brief.json')));
      step('building the page', () => shop.run('npm', ['run', '--silent', 'build']));
      pages.push(shop.page());
      const facts = JSON.parse(fs.readFileSync(path.join(shop.work, 'briefing.json'), 'utf8')).sections.mail;
      const known = new Set([...facts.buckets.map(b => b.id), 'rest']);
      const want = new Set(mail.filter(t => t.messages.some(x => !String(x.sender).includes(m.who.email)) && !t.messages.some(x => x.labelIds?.includes('SPAM'))).map(t => t.id));
      const have = new Set(facts.rows.map(r => r.t));
      for (const r of facts.rows) if (!known.has(r.b)) find(m.name, `a message is in a bucket that does not exist: ${r.b}`);
      const lost = [...want].filter(id => !have.has(id));
      if (lost.length) find(m.name, `${lost.length} of ${want.size} conversations are in no bucket, the first is ${lost[0]}`);
      step('writing the memory', () => shop.node('run-state-update'));
      if (!chose(m, 'mail') || Object.keys(JSON.parse(shop.read('next-state.json')).conversations).length) step('saving the memory', () => shop.node('save-memory'));
      else break; // with no mail at all there is nothing to remember
    }
  } catch (err) { if (!err.told) find(m.name, err.stack); } finally { shop.close(); }
  return pages;
}

/** A stand-in for the page's private store. */
const STORE = docs => {
  // The real page asks `use` for each by its name. window.CALENDAR is the invented one, if there is one.
  const heard = {}, snap = p => ({ exists: docs[p] != null, data: () => Object.freeze(JSON.parse(JSON.stringify(docs[p]))), metadata: { fromCache: false } });
  window.STORE = docs;
  window.claude = { use: async name => (name === 'mcp' ? window.CALENDAR || null : { doc: p => ({
    get: async () => snap(p), set: async d => { docs[p] = JSON.parse(JSON.stringify(d)); (heard[p] || []).forEach(f => f(snap(p))); },
    onSnapshot: f => { (heard[p] ||= []).push(f); setTimeout(() => f(snap(p)), 5); return () => {}; }
  }) }) };
};

/** The helper that opens emails in the Gmail tab that is open is offered on a Mac with Chrome only, and spoken of once. */
async function tryGmailTab(browser, url, name, offered) {
  const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36', safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  for (const [device, platform, agent, touch, width] of [['a Mac', 'MacIntel', chrome, 0, 1200], ['a narrow window on a Mac', 'MacIntel', chrome, 0, 375], ['Safari', 'MacIntel', safari, 0, 1200], ['Edge', 'MacIntel', `${chrome} Edg/139.0.0.0`, 0, 1200], ['Windows', 'Win32', chrome, 0, 1200], ['an iPad', 'MacIntel', chrome, 5, 800]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, userAgent: agent }), page = await ctx.newPage(), where = `${name}, opening emails on ${device}`;
    page.setDefaultTimeout(2500);
    page.on('pageerror', e => find(where, `the page stopped: ${e.stack}`));
    await page.addInitScript(([p, t]) => {
      Object.defineProperty(navigator, 'platform', { get: () => p }); Object.defineProperty(navigator, 'maxTouchPoints', { get: () => t });
      Object.defineProperty(navigator, 'clipboard', { get: () => ({ writeText: async s => { window.COPIED = s; } }) });
      let hidden = false; Object.defineProperty(document, 'hidden', { get: () => hidden });
      window.AWAY = async () => { for (const x of [true, false]) { hidden = x; document.dispatchEvent(new Event('visibilitychange')); await new Promise(done => setTimeout(done, 20)); } };
      addEventListener('click', e => { const a = e.target.closest?.('a[target="_blank"]'); if (a) e.preventDefault(); });
    }, [platform, touch]);
    await page.addInitScript(STORE, { 'choices/page': { welcomed: '2026-01-05T08:00:00Z' } });
    try {
      await page.goto(`file://${url}`); await page.waitForTimeout(150);
      const wanted = offered && device.endsWith('Mac'), toast = () => page.evaluate(() => document.querySelector('#toast.is-on')?.innerText || '');
      if (await page.locator('[data-step-tab="gmail"], [data-step-body="gmail"]').count() !== (wanted ? 2 : 0)) throw new Error(wanted ? 'it is not offered' : 'it is offered, and cannot work there');
      await page.evaluate(() => window.AWAY()); if (/Gmail tab/.test(await toast())) throw new Error('it is spoken of before any email was opened');
      const mail = page.locator('a[href*="mail.google.com"]'); if (!await mail.count()) { if (wanted) throw new Error('no email to open'); continue; }
      const go = async () => { await mail.first().evaluate(a => a.click()); await page.evaluate(() => window.AWAY()); await page.waitForTimeout(60); };
      await go(); if (/Gmail tab/.test(await toast()) !== wanted) throw new Error(wanted ? 'nothing speaks of it after an email' : 'it is spoken of, and cannot work there');
      if (!wanted) continue;
      await page.click('#toast button'); await page.waitForTimeout(60);
      if (!await page.locator('[data-step-body="gmail"]').isVisible()) throw new Error('“Show me how” does not lead there');
      if (await page.evaluate(() => document.querySelector('#start-page').scrollWidth > document.querySelector('#start-page').clientWidth + 1)) throw new Error('it scrolls sideways');
      await page.locator('[data-step-body="gmail"] .kit-copy').first().click();
      const line = await page.evaluate(() => window.COPIED), shown = await page.locator('.presses code').innerText();
      if (line !== shown || !new RegExp(`^bash -c "\\$\\(curl -fsSL https://raw\\.githubusercontent\\.com/([\\w.-]+/[\\w.-]+)/${RELEASE.commit}/setup/mac/gmail-tab\\.sh\\)" gmail \\1 ${RELEASE.commit}$`).test(line)) throw new Error(`the line is wrong: ${line}`);
      await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('#toast')?.classList.remove('is-on'));
      await go(); if (/Gmail tab/.test(await toast())) throw new Error('it is spoken of a second time');
    } catch (err) { find(where, err.message.split('\n')[0]); } finally { await ctx.close(); }
  }
}

async function look(browser, m, html, n) {
  const name = m.name;
  const file = path.join(keep || fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'briefing-scan-')), `${name.replace(/\W+/g, '-')}-${n}.html`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  try {
    for (const [device, width] of [['phone', 375], ['computer', 1200]]) {
      const where = `${name}, on a ${device}`, ctx = await browser.newContext({ viewport: { width, height: 800 } }), page = await ctx.newPage();
      page.setDefaultTimeout(2500);
      page.on('pageerror', e => find(where, `the page stopped: ${e.stack}`));
      page.on('console', c => { if (c.type() === 'error') find(where, `the browser complains: ${c.text()}`); });
      await page.addInitScript(STORE, {});
      const check = async part => {
        const r = await page.evaluate(() => {
          const top = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body, wide = document.documentElement.scrollWidth - innerWidth;
          const out = [...document.querySelectorAll('body *')].find(x => { const b = x.getBoundingClientRect(); return b.width && b.right > innerWidth + 1 && !x.closest('.week, .cal-week, .places'); });
          return { text: top.innerText, wide: Math.max(wide, top.scrollWidth - top.clientWidth), out: out && `${out.tagName} ${out.className} “${out.textContent.trim().slice(0, 30)}”`, hacked: window.HACKED };
        });
        const nonsense = r.text.match(/.{0,40}(?:\bundefined\b|\bNaN\b|\[object |Invalid Date|\{\{).{0,40}/);
        if (nonsense && !/\{\{NAME\}\} \$\{x\}/.test(nonsense[0])) find(where, `${part} shows “${nonsense[0]}”`);
        if (r.wide > 1) find(where, `${part} scrolls sideways by ${r.wide} (${r.out})`);
        if (r.hacked) find(where, 'code from a mail was run');
      };
      const press = async (what, fn) => { try { await fn(); await page.waitForTimeout(40); } catch (err) { find(where, `${what} does not work: ${err.message.split('\n')[0]}`); } };
      const open = s => page.locator(s).first(), go = place => page.click(`.places [data-place="${place}"]`);
      await page.goto(`file://${file}`);
      await page.waitForTimeout(150);
      if (await page.locator('#start-page').evaluate(d => d.open)) {
        for (const part of await page.locator('[data-step-tab]').allInnerTexts()) { await check(`the introduction, ${part}`); await press('the introduction', () => page.click('#start-next')); }
        if (!await page.evaluate(() => window.STORE['choices/page']?.welcomed)) find(where, 'the introduction would come again');
      }
      await check('the briefing');
      await press('who makes it, and the button for support', async () => {
        // Unless a morning has its own maker, it is whoever setup/project.json names.
        const own = maker(), by = m.maker || { name: own.MAKER, support: own.SUPPORT }, said = await page.locator('.made-by').allInnerTexts(), link = page.locator('#donate');
        if (!by.name && !by.support) { if (said.length) throw new Error('it names someone where nobody is named'); return; }
        if (!said[0].includes(by.name)) throw new Error('the name is missing');
        if (by.support ? await link.getAttribute('href') !== by.support || !await link.isVisible() : await link.count()) throw new Error('the button is missing');
      });
      await press('opening and closing the stories', async () => {
        const bodies = page.locator('.story .inside:visible'), all = page.locator('#open-all');
        if (await page.locator('.story').count() !== 2) throw new Error('the stories are not there');
        if (await bodies.count()) throw new Error('they are not closed at first');
        if (!(await page.locator('.synopsis').allInnerTexts()).every(t => t.length > 20)) throw new Error('a closed story does not say what it is about');
        await page.locator('.story .line').first().click(); if (await bodies.count() !== 1) throw new Error('it does not open');
        await check('an open story');
        await all.click(); if (await bodies.count() !== 2) throw new Error('not all open');
        if (!await page.evaluate(() => JSON.parse(localStorage.getItem('briefing.stories.all.v1')).on)) throw new Error('all open is not remembered');
        await all.click(); if (await bodies.count()) throw new Error('not all close');
      });
      // One filter for three pages: every choice shows what fits it and nothing else, and says so.
      const filterOf = async place => { if (device === 'phone' && await page.locator(`#filter-${place}`).isHidden()) await page.click(`[aria-controls="filter-${place}"]`); return page.locator(`#filter-${place} [data-by]:visible`).evaluateAll(l => l.map(s => ({ by: s.dataset.by, values: [...s.options].map(o => o.value).filter(Boolean) }))); };
      await press('the filter', async () => {
        const seen = place => page.evaluate(place => {
          const view = [...document.querySelectorAll('.view')].find(v => !v.hidden), shown = x => x.getClientRects().length > 0, rows = JSON.parse(document.getElementById('briefing-data').textContent).rows;
          const parts = place === 'briefing' ? [...view.querySelectorAll('[data-in]')].filter(x => !x.closest('[hidden]')) : place === 'tasks' ? [...view.querySelectorAll('#task-list .row')].filter(r => !r.querySelector('.tick').checked && !r.hasAttribute('data-aside')) : [...view.querySelectorAll('.mail-row')];
          const f = Object.fromEntries([...view.querySelectorAll('[data-by]')].map(s => [s.dataset.by, s.disabled ? '' : s.value]));
          const of = x => { if (place !== 'mail') return { via: x.dataset.via.split(' '), buckets: x.buckets || [], level: x.dataset.level }; const r = rows.find(r => `mail-${r[0]}` === x.querySelector('.mail-open').id); return { via: ['mail', r[13]], buckets: [x.querySelector('select').value], level: r[14] }; };
          const fits = x => { const i = of(x); return (!f.from || i.via.includes(f.from)) && (!f.bucket || i.buckets.includes(f.bucket)) && (!f.level || i.level === f.level); };
          return { f, says: view.querySelector('.filter-says').hidden ? '' : view.querySelector('.filter-says span').textContent, button: view.querySelector('.filter-open').textContent, all: parts.length,
            wrong: parts.filter(x => shown(x) && !fits(x)).length, lost: place === 'mail' ? 0 : parts.filter(x => !shown(x) && fits(x)).length, shown: parts.filter(shown).length,
            bare: [...view.querySelectorAll('[data-holds]')].filter(g => shown(g) && ![...g.querySelectorAll(g.dataset.holds)].some(x => !x.classList.contains('off'))).map(g => g.innerText.slice(0, 60)) };
        }, place);
        for (const place of ['briefing', 'tasks', ...(chose(m, 'mail') ? ['mail'] : [])]) {
          await go(place);
          const start = await seen(place), picks = await filterOf(place);
          if (start.says || Object.values(start.f).some(Boolean)) throw new Error(`${place} does not start with everything`);
          if (!picks.some(x => x.by === 'level')) throw new Error(`${place} has no priority to choose`);
          if (chose(m, 'mail') && place !== 'mail' && !picks.some(x => x.by === 'from')) throw new Error(`${place} cannot choose where it is from`);
          for (const { by, values } of picks) for (const value of values) {
            const pick = page.locator(`#filter-${place} [data-by="${by}"]`);
            await pick.selectOption(value);
            const now = await seen(place), at = `${place}, ${by} ${value}`;
            if (now.f[by] !== value || !now.says || now.button !== 'Filter, 1 on') throw new Error(`${at}: it does not say what is shown`);
            if (now.wrong || now.lost) throw new Error(`${at}: ${now.wrong} too many, ${now.lost} missing`);
            if (now.bare.length) throw new Error(`${at}: a heading stands alone: ${now.bare[0]}`);
            if (by === 'level') await check(`${place}, only ${value}`);
            await page.locator(`[data-says="${place}"] [data-clear]`).click();
          }
          const after = await seen(place);
          if (after.shown !== start.shown || after.says) throw new Error(`${place}: not everything comes back: ${after.shown} of ${start.shown}`);
        }
        // What is chosen on one page holds on the others, and a text is in no bucket.
        await go('briefing'); await filterOf('briefing'); await page.selectOption('#filter-briefing [data-by="level"]', 'high'); await go('tasks');
        if ((await seen('tasks')).f.level !== 'high') throw new Error('the choice does not hold under Tasks');
        const from = (await filterOf('tasks')).find(x => x.by === 'from')?.values || [], bucket = page.locator('#filter-tasks [data-by="bucket"]');
        if (from.includes('text') && await bucket.count()) { await page.selectOption('#filter-tasks [data-by="from"]', 'text'); if (!await bucket.isDisabled()) throw new Error('texts can be in a bucket'); }
        await page.click('[data-says="tasks"] [data-clear]'); await go('briefing');
        if ((await seen('briefing')).says) throw new Error('clearing it does not hold');
        const places = await page.evaluate(() => [...document.querySelectorAll('.story')].map(s => s.buckets));
        if (chose(m, 'mail') && places.some(p => !p.length) && m.mail().some(t => t.kind === 'work')) throw new Error('a story is in no bucket');
      });
      if (chose(m, 'mail')) await press('a bucket on the briefing opens its mail', async () => {
        const line = page.locator('#mail-side .bucket-line').first(); if (!await line.count()) return;
        await line.click(); if (!await page.locator('#filter-mail [data-by="bucket"]').inputValue()) throw new Error('the mail is not of that bucket');
        await go('briefing'); if (await page.locator('[data-says="briefing"]').isVisible()) throw new Error('the briefing stays narrowed');
      });
      await press('a story follows its mail to another bucket', async () => {
        const story = page.locator('.story[data-in^="s"]').first(); if (!await story.count()) return;
        const k = (await story.getAttribute('data-in')).split(' ')[0], was = await story.evaluate(s => s.buckets[0]);
        const to = await page.locator('#filter-briefing [data-by="bucket"] option').evaluateAll((l, was) => l.map(o => o.value).find(id => id && id !== was), was); if (!to) return;
        const t = JSON.parse(html.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]).rows.find(r => r[0] === k)?.[1]; if (!t) return;
        await page.evaluate(([t, to]) => window.briefing.choices.change('moves', d => ({ map: { ...d.map, [t]: { to, at: new Date().toISOString() } } })), [t, to]);
        if (!await story.evaluate((s, to) => s.buckets.includes(to) && s.querySelector('.in-bucket').textContent, to)) throw new Error('it stays where it was');
        await page.evaluate(t => window.briefing.choices.change('moves', d => { delete d.map[t]; return d; }), t);
      });
      if (!await page.locator('.places [data-place="projects"]').isVisible()) find(where, 'Projects is missing at the top');
      for (const place of ['mail', 'calendar']) if (await page.locator(`.places [data-place="${place}"]`).isVisible() !== chose(m, place)) find(where, `the ${place} page ${chose(m, place) ? 'is missing' : 'shows, though it is not read'}`);
      if (chose(m, 'mail')) {
      await press('the mail page', () => go('mail'));
      await press('the whole week', () => page.selectOption('#mail-since', 'week'));
      await check('the mail page');
      const rows = await page.locator('.mail-row').count();
      if (rows) {
        await press('moving a message', async () => {
          await open('#mail-list .mail-line').click(); // on a phone the buckets show once it is open
          const pick = open('.mail-row select'), other = await pick.evaluate(s => [...s.options].find(o => !o.selected && o.value !== 'rest')?.value);
          if (!other) return;
          await pick.selectOption(other);
          await page.waitForFunction(b => Object.values(window.STORE['choices/moves']?.map || {}).some(m => m.to === b), other);
          await check('the mail page after a move');
          const always = page.locator('.mail-offer button', { hasText: 'Always' });
          if (await always.count()) { await always.click(); await page.waitForFunction(b => window.STORE['choices/buckets']?.list.find(x => x.id === b)?.from.length, other); }
        });
        await press('reading a message', async () => {
          const row = open('.mail-row'), line = row.locator('.mail-line');
          if ((await line.innerText()).length < 4) throw new Error('the closed message says nothing');
          if (await row.locator('.mail-open').isVisible()) await line.click();
          await line.click(); if (!await row.locator('.mail-open').isVisible()) throw new Error('it does not open');
          await check('an open message'); await line.click(); if (await row.locator('.mail-open').isVisible()) throw new Error('it does not close');
        });
        await press('searching', async () => { await page.fill('#mail-find', 'zzzz'); if (await page.locator('.mail-row').count()) throw new Error('it finds what is not there'); await page.fill('#mail-find', ''); });
      }
      await press('the settings from the mail page', () => page.click('#mail-page .open-start'));
      await press('adding a bucket', async () => {
        await page.click('#bucket-new');
        await page.keyboard.type('Garden');
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => window.STORE['choices/buckets']?.list.at(-1)?.name === 'Garden');
      });
      await check('the settings');
      await press('going back twice', async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(80); if (await page.locator('#mail-page').isHidden()) throw new Error('the mail page did not come back'); await page.goBack(); await page.waitForTimeout(80); if (await page.locator('#view-briefing').isHidden()) throw new Error('the briefing did not come back'); });
      }
      if (chose(m, 'calendar'))
      await press('the calendar as the morning knew it', async () => {
        await go('calendar'); await check('the calendar page');
        for (const look of ['week', 'list']) { await page.click(`[data-look="${look}"]`); await check(`the calendar, ${look}`); }
        await page.click('#cal-state .kit-btn'); await page.waitForFunction(() => /cannot be reached from this page yet/.test(document.getElementById('cal-state').innerText)); await check('the calendar without a connection');
      });
      await press('the bills page', async () => {
        await go('bills'); await check('the bills page');
        if (await page.locator('#bills-off').isVisible()) { if (m.bills) throw new Error('it is off, though it was switched on'); await page.click('#bills-off [data-bill-on]'); await page.waitForFunction(() => window.STORE['choices/bills']?.on === true); }
        else if (!m.bills) throw new Error('it is on, though nobody switched it on');
        await check('the bills page, switched on');
        await page.click('.bill-tools-top [data-bill-add]'); await check('the form for a bill');
        await page.fill('#bill-form [name=name]', 'Fence <b>'); await page.fill('#bill-form [name=amount]', '42,50'); await page.selectOption('#bill-form [name=pays]', 'me');
        await page.fill('#bill-form [name=next]', new Intl.DateTimeFormat('en-CA', { timeZone: m.who.timezone }).format(Date.now() + 3 * 864e5)); await page.click('#bill-form [type=submit]');
        const row = page.locator('#bill-bills .bill', { hasText: 'Fence <b>' });
        if (!/\$42\.50/.test(await row.innerText())) throw new Error('the bill that was typed in does not show');
        await page.locator('#bill-pay .look', { hasText: 'Fence <b>' }).getByText('I’ve paid it').click();
        if (!/Paid /.test(await row.innerText())) throw new Error('it does not show as paid');
        await check('the bills page with a bill'); await page.click('.bill-tools-top [data-bill-paper]'); await check('the form for a paper bill'); await page.keyboard.press('Escape');
      });
      await press('the task page', async () => { await go('tasks'); await check('the task page'); });
      await press('the search', async () => { await go('search'); await page.fill('#find-all', 'fence'); await check('the search'); if (!await page.locator('.hit').count()) throw new Error('it does not find the fence'); });
      await press('feedback', async () => {
        await page.click('.bar .open-talk'); await page.fill('#talk-text', 'It is all green & "strange"');
        const href = await page.getAttribute('#talk-public', 'href');
        if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/new\?title=Problem%3A%20It%20is/.test(href)) throw new Error(`the link is ${href}`);
        await check('the feedback page'); await page.keyboard.press('Escape');
      });
      if (await page.locator('dialog[open]').count()) find(where, 'a page stays open that should have closed');
      await ctx.close();
    }
    // The first page of each morning is enough: the calendar is the same on the second.
    if (n === 1 && chose(m, 'calendar')) for (const [device, width] of [['phone', 375], ['computer', 1200]]) await tryCalendar({ browser, url: `file://${file}`, where: `${name}, the calendar on a ${device}`, find, store: STORE, me: m.who.email, events: m.events(), zone: m.who.timezone, width });
    if (n === 1 && /ordinary|several|only texts/.test(name)) await tryGmailTab(browser, file, name, chose(m, 'mail'));
    if (n === 1 && /ordinary/.test(name)) await tryTasks({ browser, url: `file://${file}`, where: `${name}, a computer and a phone`, find });
    // Without the store, and in a browser that keeps nothing, it must still be readable.
    const bare = await (await browser.newContext({ viewport: { width: 375, height: 800 } })).newPage();
    bare.on('pageerror', e => find(`${name}, without a store`, `the page stopped: ${e.stack}`));
    await bare.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('none here'); } }); });
    await bare.goto(`file://${file}`);
    await bare.waitForTimeout(80);
    await bare.context().close();
  } finally { if (!keep) fs.rmSync(path.dirname(file), { recursive: true, force: true }); }
}

if (only >= 0) {
  let browser = null;
  try { browser = await createRequire(import.meta.url)('playwright').chromium.launch(); } catch { console.log('NOTE   No browser here, so the pages are built but not opened.'); }
  // After the last morning comes the setup.
  if (only === MORNINGS.length) { if (browser) await trySetup({ browser, find, seed }); await browser?.close(); if (browser && !found.length) console.log('OK     the setup, pressed at random'); process.exit(found.length ? 1 : 0); }
  const m = MORNINGS[only], pages = play(m);
  for (const [i, html] of pages.entries()) if (browser && found.length < 20) try { await look(browser, m, html, i + 1); } catch (err) { find(m.name, `the look at the page stopped: ${err.stack}`); }
  await browser?.close();
  if (!found.length) console.log(`OK     ${m.name}${pages.length > 1 ? ', and the run after it' : ''}`);
  process.exit(found.length ? 1 : 0);
}

console.log(`Looking for bugs with invented mail number ${seed}.`);
const waiting = [MORNINGS.length, ...MORNINGS.keys()], notes = new Set();
let bad = 0;
const lane = async () => {
  for (let i; (i = waiting.shift()) !== undefined;) await new Promise(done => {
    const p = spawn(process.execPath, [SELF, String(seed), '--only', String(i), ...(keep ? ['--keep', keep] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
    let said = '';
    p.stdout.on('data', d => { said += d; });
    p.on('close', code => {
      const lines = said.trim().split('\n').filter(l => (l.startsWith('NOTE') ? !notes.has(l) && notes.add(l) : l));
      const finds = lines.filter(l => l.startsWith('FOUND')).length;
      bad += finds || (code ? 1 : 0);
      console.log(lines.join('\n') || `FOUND  ${MORNINGS[i]?.name || 'the setup'}: the scan itself stopped`);
      done();
    });
  });
};
await Promise.all(Array.from({ length: Math.min(4, Math.max(1, os.availableParallelism?.() || 2)) }, lane));
console.log(bad ? `\n${bad} found. Repeat with: npm run scan -- ${seed}` : '\nNothing found.');
process.exitCode = bad ? 1 : 0;
