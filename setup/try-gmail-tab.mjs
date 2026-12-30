/**
 * Clicks emails in a briefing with the add-on for Chrome (setup/gmail-tab) switched on, and a stand-in for
 * Gmail: which tab shows it, and how many are open then. Part of `npm run scan`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ADDON = path.join(import.meta.dirname, 'gmail-tab'), ME = 'maria@gmail.com', WORK = 'maria@farm.example';
const wait = ms => new Promise(r => setTimeout(r, ms));
const direct = (id, email = ME) => `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(email)}#all/${id}`;
const chooser = (id, email = WORK) => `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(email)}&continue=${encodeURIComponent(direct(id, email))}`;

/** Like Gmail: the account has a number in the address, its title names the owner, and a new end of the address loads nothing. */
const gmail = email => `<title>Inbox (3) - ${email} - Gmail</title><script>window.loads=(+sessionStorage.n||0)+1;sessionStorage.n=loads;
const u=new URL(location);if(!/\\/u\\/\\d/.test(u.pathname))history.replaceState(null,'','/mail/u/${email === ME ? 0 : 1}/'+location.hash);
onhashchange=()=>{document.title='Fence - ask joan@seed.example - ${email} - Gmail'};if(location.hash.startsWith('#all'))onhashchange()</script>`;

export async function tryGmailTab({ chromium, find, options = {}, more }) {
  const where = 'the add-on for one Gmail tab', home = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-addon-'));
  const ctx = await chromium.launchPersistentContext(home, { channel: 'chromium', ...options, args: [`--disable-extensions-except=${ADDON}`, `--load-extension=${ADDON}`, ...(options.args || [])] });
  try {
    await ctx.route(/^https?:/, route => {
      const u = new URL(route.request().url()), html = body => route.fulfill({ contentType: 'text/html', body });
      if (u.hostname === 'accounts.google.com') return html(`<script>location.replace(${JSON.stringify(u.searchParams.get('continue'))})</script>`);
      if (u.hostname === 'mail.google.com') return html(gmail(u.searchParams.get('authuser') || (u.pathname.includes('/u/1') ? WORK : ME)));
      return html('<title>Briefing</title><body></body>');
    });
    const addon = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 10000 });
    const briefing = ctx.pages()[0]; await briefing.goto('https://claude.example/briefing');
    const open = async (url, how = {}) => { await briefing.bringToFront(); await briefing.evaluate(href => { const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'x'; document.body.replaceChildren(a); }, url); await briefing.click('a', how); await wait(900); };
    const tabs = async () => (await addon.evaluate(() => chrome.tabs.query({}))).map(t => ({ id: t.id, url: t.url || 'other', active: t.active, window: t.windowId }));
    const mail = async () => (await tabs()).filter(t => t.url.startsWith('https://mail.'));
    const must = (yes, what, got) => { if (!yes) find(where, `${what}: ${JSON.stringify(got)}`); };

    await open(direct('18c2f0a1b2c3d4e5'));
    let now = await mail(); const first = now[0]?.id;
    must(now.length === 1 && now[0].active, 'with no Gmail open, the new tab stays', now);
    await open(direct('18c2f0a1b2c3d4e6'));
    now = await mail();
    must(now.length === 1 && now[0].id === first && now[0].active && now[0].url.endsWith('#all/18c2f0a1b2c3d4e6'), 'the second email is in the same tab, in front', now);
    must(await ctx.pages().find(p => p.url().includes('mail.google'))?.evaluate(() => window.loads) === 1, 'Gmail is not loaded again', now);
    await open(chooser('18c2f0a1b2c3d4e7'));
    now = await mail(); const work = now.find(t => t.id !== first)?.id;
    must(now.length === 2, 'another account gets a tab of its own', now);
    await open(chooser('18c2f0a1b2c3d4e8'));
    now = await mail();
    must(now.length === 2 && now.find(t => t.id === work)?.url.endsWith('/u/1/#all/18c2f0a1b2c3d4e8'), 'and keeps it', now);
    must(now.find(t => t.id === first)?.url.endsWith('d4e6'), 'the first account stays where it was', now);
    // Somebody who asks for a tab behind this one gets it, and other addresses are left alone.
    await open(direct('18c2f0a1b2c3d4e9'), { modifiers: ['ControlOrMeta'] });
    must((await mail()).length === 3, 'a tab opened behind stays', await mail());
    await open('https://mail.google.com/mail/u/0/#inbox'); await open('https://mail.google.com/mail/u/?authuser=maria%40gmail.com&view=cm&fs=1&to=joan@seed.example');
    must((await mail()).length === 5, 'Gmail itself and a new email open as always', await mail());
    // In a window of its own: that window goes, and the one with Gmail comes to the front.
    const before = new Set((await tabs()).map(t => t.window)).size;
    await addon.evaluate(url => chrome.windows.create({ url }).then(() => {}), direct('18c2f0a1b2c3d4ea')); await wait(1200);
    now = await tabs();
    must(new Set(now.map(t => t.window)).size === before && now.some(t => t.url.endsWith('d4ea')), 'a new window closes again', now);
    must(await addon.evaluate(() => fetch('https://mail.google.com/mail/u/0/').then(() => 'reached', () => 'refused')) === 'refused', 'the add-on can reach no site', '');
    if (more) await more({ home, tabs, mail, must });
  } finally { await ctx.close(); fs.rmSync(home, { recursive: true, force: true }); }
}
