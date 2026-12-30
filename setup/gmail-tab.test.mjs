/**
 * The helper that shows a clicked email in the Gmail tab that is open already (setup/mac/gmail-tab.*),
 * as far as it can be tried without a Mac: with an invented Chrome that has several profiles and
 * answers the way Apple's scripting does, and with stand-ins for the Mac's own commands.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MAC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mac'), SCRIPT = fs.readFileSync(path.join(MAC, 'gmail-tab.js'), 'utf8');
/** Apple's JavaScript has none of a browser's or Node's helpers, so neither does it here. */
const load = (more = {}) => { const box = vm.createContext({ ...more }); vm.runInContext(SCRIPT, box); return box; };
const plain = x => JSON.parse(JSON.stringify(x));

const HOME = 'maria@gmail.com', WORK = 'maria@farm.example', CLUB = 'maria@club.example';
const mailLink = (account, id) => `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(account)}#all/${id}`;
/** As the briefing writes it (home-account.mjs): the main account at once, any other through the choice of an account. */
const link = (account, id) => (account === HOME ? mailLink(account, id) : `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(account)}&continue=${encodeURIComponent(mailLink(account, id))}`);
const FENCE = '18f3a2b4c5d6e7f8', SEEDS = '18f3a2b4c5d6e7f9';

/** An invented Chrome. `profiles` says which accounts each is signed in to; Gmail takes two seconds to load. */
function chrome(profiles) {
  let now = 1e12, next = 100;
  const windows = [], calls = [], c = {
    windows, calls, due: [], open: true, get now() { return now; },
    window(profile, ...tabs) { const w = { id: next++, profile, tabs: [], active: 0, minimized: false, mode: 'normal' }; windows.unshift(w); for (const [url, title = ''] of tabs) c.add(w, url, title); return w; },
    add(w, url, title = '', { front = true } = {}) { const t = { id: next++, url, title, at: now }; const from = w.tabs[w.active]; w.tabs.push(t); if (front) { w.active = w.tabs.length - 1; t.from = from; } return t; },
    inbox: (w, account, number = 0) => c.add(w, `https://mail.google.com/mail/u/${number}/#inbox`, `Inbox (3) - ${account} - Gmail`),
    click(w, href, how) { windows.splice(windows.indexOf(w), 1); windows.unshift(w); return c.add(w, href, '', how); },
    close(t) {
      const w = windows.find(x => x.tabs.includes(t)), front = w.tabs[w.active], back = t.from;
      w.tabs.splice(w.tabs.indexOf(t), 1);
      if (!w.tabs.length) windows.splice(windows.indexOf(w), 1);
      else w.active = Math.max(0, w.tabs.indexOf(front === t ? back : front));
    },
    /** What Google does with an address in the time that passes. */
    pass(ms) {
      now += ms;
      for (const d of c.due.splice(0)) if (d.at <= now) d.open(); else c.due.push(d);
      for (const w of windows) for (const t of w.tabs) {
        if (t.done === t.url || now - t.at < 700) continue;
        const has = profiles[w.profile] || [], u = new URL(t.url);
        const to = u.pathname === '/AccountChooser' ? new URL(u.searchParams.get('continue')) : u, wants = to.searchParams.get('authuser');
        if (to.hostname !== 'mail.google.com' || !wants) continue;
        const n = has.indexOf(wants);
        if (n >= 0) {
          t.url = `https://mail.google.com/mail/u/${n}/${to.hash}`;
          if (now - t.at > 2000) { t.title = `A subject - with a dash - ${wants} - Gmail`; t.done = t.url; } else if (!t.title) { t.title = 'Gmail'; t.wants = wants; }
        } else if (u.hostname === 'accounts.google.com') { t.url = t.done = `https://accounts.google.com/v3/signin/identifier?Email=${wants}&continue=${to.href.replaceAll('%', '%25').replaceAll('=', '%3D').replaceAll('#', '%23')}&dsh=S-1:2&flowName=WebLiteSignIn&flowEntry=ServiceLogin`; t.title = 'Sign in - Google Accounts'; }
        else { t.url = t.done = 'https://mail.google.com/mail/u/0/#inbox'; t.title = has[0] ? `Inbox - ${has[0]} - Gmail` : 'Gmail'; }
      }
      for (const w of windows) for (const t of w.tabs) if (t.wants && now - t.at > 2000) { t.title = `A subject - with a dash - ${t.wants} - Gmail`; delete t.wants; }
    }
  };

  // Apple's side of it: nothing is held, everything is a place that is looked up again at each step.
  const need = x => { if (!x) throw Object.assign(new Error("Can't get object."), { errorNumber: -1728 }); return x; };
  const tabAt = (w, i) => new Proxy({}, {
    get: (_, k) => ({ url: () => need(need(windows[w]).tabs[i]).url, id: () => String(need(need(windows[w]).tabs[i]).id), title: () => need(need(windows[w]).tabs[i]).title, close: () => { calls.push('close'); c.close(need(need(windows[w]).tabs[i])); } })[k],
    set: (_, k, v) => { assert.equal(k, 'url'); const t = need(need(windows[w]).tabs[i]); calls.push(`url ${v}`); const reload = t.url.split('#')[0] !== v.split('#')[0]; t.url = v; if (reload) { t.at = now; t.title = ''; t.reloaded = true; } return true; }
  });
  const windowAt = w => new Proxy({}, {
    get: (_, k) => (k === 'tabs' ? new Proxy({}, { get: (_, i) => tabAt(w, Number(i)) }) : k === 'minimized' ? () => need(windows[w]).minimized : undefined),
    set: (_, k, v) => {
      const x = need(windows[w]); calls.push(`${k} ${v}`);
      if (k === 'activeTabIndex') { assert.ok(v >= 1 && v <= x.tabs.length); x.active = v - 1; }
      else if (k === 'index') { assert.equal(v, 1); windows.splice(w, 1); windows.unshift(x); }
      else if (k === 'minimized') { x.minimized = v; windows.splice(w, 1); windows.unshift(x); }
      else assert.fail(`Chrome has no ${k}`);
      return true;
    }
  });
  const list = fn => () => windows.map(fn);
  c.app = {
    running: () => c.open, activate: () => { calls.push('activate'); },
    windows: new Proxy({}, { get: (_, k) => ({
      tabs: { id: list(w => w.tabs.map(t => String(t.id))), url: list(w => w.tabs.map(t => t.url)), title: list(w => w.tabs.map(t => t.title)) },
      mode: list(w => w.mode), activeTabIndex: list(w => w.active + 1)
    })[k] || windowAt(Number(k)) })
  };
  return c;
}

/** The helper at work on it, as its loop does it. */
function helper(c, files = {}, slow = 0) {
  const box = load(), shell = [];
  const mac = box.chromeOnMac(c.app, '/Users/maria', file => files[file.replace('/Users/maria/Library/Application Support/Google/Chrome/', '')], line => { shell.push(line); const [, folder, url] = line.match(/'--profile-directory=([^']+)' '([^']+)'$/); const open = () => c.click(c.windows.find(w => w.profile === folder) || c.window(folder), url); if (slow) c.due.push({ at: c.now + slow, open }); else open(); });
  const memory = box.newMemory();
  const run = ms => { for (let t = 0; t < ms; t += 600) { box.look(mac, memory, c.now); c.pass(600); } };
  run(600);
  return { run, memory, shell, did: () => plain(memory.did.map(x => x.did)) };
}
const shown = c => { const w = c.windows[0]; return { profile: w.profile, url: w.tabs[w.active].url }; };
const count = c => c.windows.reduce((n, w) => n + w.tabs.length, 0);

test('an email shows in the open Gmail tab of the same profile, and the new tab goes', () => {
  const c = chrome({ Default: [HOME] }), w = c.window('Default'), gmail = c.inbox(w, HOME), page = c.add(w, 'https://claude.ai/artifact/x', 'Daily briefing'), h = helper(c);
  for (const id of [FENCE, SEEDS]) {
    w.active = w.tabs.indexOf(page); c.click(w, link(HOME, id)); h.run(1200);
    assert.equal(count(c), 2);
    assert.deepEqual(shown(c), { profile: 'Default', url: `https://mail.google.com/mail/u/0/#all/${id}` });
    assert.equal(gmail.reloaded, undefined); // Gmail is not loaded anew, so a half-written answer stays
  }
  assert.deepEqual(h.did(), ['shown in the open Gmail tab', 'shown in the open Gmail tab']);
});

test('with several profiles the email shows in the window of its own account, which comes to the front', () => {
  const c = chrome({ Default: [HOME], 'Profile 1': [WORK], 'Profile 2': [CLUB] });
  const club = c.window('Profile 2'); c.inbox(club, CLUB); club.minimized = true;
  const work = c.window('Profile 1', ['https://farm.example/', 'Farm']); c.inbox(work, WORK); c.add(work, 'https://news.example/', 'News');
  const home = c.window('Default'); c.inbox(home, HOME); const page = c.add(home, 'https://claude.ai/artifact/x', 'Daily briefing');
  const h = helper(c), all = count(c);
  for (const [account, profile] of [[WORK, 'Profile 1'], [CLUB, 'Profile 2'], [HOME, 'Default'], [WORK, 'Profile 1']]) {
    home.active = home.tabs.indexOf(page); c.click(home, link(account, FENCE)); h.run(3000);
    assert.equal(count(c), all, account);
    assert.deepEqual(shown(c), { profile, url: `https://mail.google.com/mail/u/0/#all/${FENCE}` });
    assert.equal(c.calls.at(-1), 'activate');
  }
  assert.equal(club.minimized, false);
  assert.equal(home.tabs[home.active], page); // the briefing stays where it was
});

test('several accounts in one profile each keep their own tab', () => {
  const c = chrome({ Default: [HOME, WORK] }), w = c.window('Default'); c.inbox(w, HOME, 0); c.inbox(w, WORK, 1); const page = c.add(w, 'https://claude.ai/artifact/x', 'Daily briefing'), h = helper(c);
  c.click(w, link(WORK, FENCE)); h.run(3000); w.active = 2; c.click(w, link(HOME, SEEDS)); h.run(3000);
  assert.deepEqual(w.tabs.map(t => t.url), [`https://mail.google.com/mail/u/0/#all/${SEEDS}`, `https://mail.google.com/mail/u/1/#all/${FENCE}`, page.url]);
});

test('where Gmail has already taken the account out of the address, its title decides, and a number counts only within one window', () => {
  const c = chrome({ Default: [HOME], 'Profile 1': [WORK] }), work = c.window('Profile 1'); c.inbox(work, WORK, 0); const home = c.window('Default', ['https://claude.ai/artifact/x', 'Daily briefing']), h = helper(c);
  const late = c.click(home, `https://mail.google.com/mail/u/0/#all/${FENCE}`); late.title = 'Gmail'; h.run(1800); assert.deepEqual(c.calls, []);
  late.title = `Fence - ${HOME} - Gmail`; h.run(1200); assert.deepEqual(c.calls, []); assert.equal(count(c), 3); // the mailbox of the other profile has the same number
  home.active = 0; const next = c.click(home, `https://mail.google.com/mail/u/0/#all/${SEEDS}`); next.title = 'Gmail'; h.run(1200);
  assert.equal(count(c), 3); assert.deepEqual(shown(c), { profile: 'Default', url: `https://mail.google.com/mail/u/0/#all/${SEEDS}` });
});

test('without an open Gmail tab the new one stays, and the next email shows there', () => {
  const c = chrome({ Default: [HOME] }), w = c.window('Default', ['https://claude.ai/artifact/x', 'Daily briefing']), h = helper(c);
  c.click(w, link(HOME, FENCE)); h.run(6000); assert.equal(count(c), 2);
  w.active = 0; c.click(w, link(HOME, SEEDS)); h.run(6000);
  assert.equal(count(c), 2); assert.equal(shown(c).url, `https://mail.google.com/mail/u/0/#all/${SEEDS}`);
});

test('an account that only another profile has opens there, once, and the sign-in page goes', () => {
  const files = { 'Local State': JSON.stringify({ profile: { info_cache: { Default: { user_name: HOME }, 'Profile 1': { user_name: '' }, "x'; rm": { user_name: WORK } } } }), 'Profile 1/Preferences': JSON.stringify({ account_info: [{ email: WORK }] }) };
  for (const [open, account, profiles] of [[true, WORK, { Default: [HOME], 'Profile 1': [WORK] }], [false, WORK, { Default: [HOME], 'Profile 1': [WORK] }], [true, HOME, { 'Profile 1': [WORK], Default: [HOME] }]]) {
    const c = chrome(profiles); if (open) c.window('Profile 1', ['https://farm.example/', 'Farm']);
    const from = account === HOME ? 'Profile 1' : 'Default', w = c.window(from, ['https://claude.ai/artifact/x', 'Daily briefing']), h = helper(c, files), all = count(c);
    c.click(w, link(account, FENCE)); h.run(20000);
    assert.equal(h.shell.length, 1); assert.equal(count(c), all + 1);
    assert.deepEqual(shown(c), { profile: account === HOME ? 'Default' : 'Profile 1', url: `https://mail.google.com/mail/u/0/#all/${FENCE}` });
    assert.equal(c.windows.some(x => x.tabs.some(t => t.url.includes('accounts.google.com'))), false);
  }
});

test('an account no profile has stays at the sign-in, and one that never opens is not handed round', () => {
  const c = chrome({ Default: [HOME] }), w = c.window('Default', ['https://claude.ai/artifact/x', 'Daily briefing']), h = helper(c);
  c.click(w, link(WORK, FENCE)); h.run(20000);
  assert.equal(h.shell.length, 0); assert.equal(count(c), 2); assert.deepEqual(h.did(), ['no profile has this account, so it asks to sign in']);
  // Chrome's list says the account is there, but it has to sign in again.
  const d = chrome({ Default: [HOME] }), v = d.window('Default', ['https://claude.ai/artifact/x', 'Daily briefing']), k = helper(d, { 'Local State': JSON.stringify({ profile: { info_cache: { 'Profile 1': { user_name: WORK } } } }) });
  d.click(v, link(WORK, FENCE)); k.run(40000);
  assert.equal(k.shell.length, 1); assert.equal(count(d), 3 - 1); // the page itself, and one sign-in in the right profile
});

/** The emails that sign-in pages lead to, whatever window they are in. */
const asking = c => c.windows.flatMap(w => w.tabs.map(t => t.url)).filter(u => u.startsWith('https://accounts.google.com/')).map(u => decodeURIComponent(u).match(/#all\/(\w+)/)?.[1]);

test('an account that is not signed in gets one sign-in page, and every further email takes that one', () => {
  const profiles = { Default: [HOME] }, c = chrome(profiles), w = c.window('Default'); c.inbox(w, HOME); const page = c.add(w, 'https://claude.ai/artifact/x', 'Daily briefing');
  let h = helper(c); const go = (account, id, ms) => { w.active = w.tabs.indexOf(page); c.click(w, link(account, id)); h.run(ms); };
  for (const [account, id, ms] of [[WORK, FENCE, 9000], [WORK, SEEDS, 9000], [WORK, SEEDS, 9000], [CLUB, FENCE, 1200], [WORK, SEEDS, 600], [WORK, FENCE, 9000]]) {
    go(account, id, ms); assert.equal(count(c), 3); assert.deepEqual(asking(c), [id]); assert.match(shown(c).url, /accounts\.google\.com/);
  }
  h = helper(c); go(WORK, SEEDS, 9000); assert.deepEqual(asking(c), [SEEDS]); // the helper was started anew in between
  go(HOME, FENCE, 1200); assert.equal(shown(c).url, `https://mail.google.com/mail/u/0/#all/${FENCE}`); assert.deepEqual(asking(c), [SEEDS]); // one that is signed in does not touch it
  profiles.Default.push(WORK); go(WORK, FENCE, 6000); assert.equal(shown(c).url, `https://mail.google.com/mail/u/1/#all/${FENCE}`); // now it is signed in
  go(WORK, SEEDS, 6000); assert.equal(shown(c).url, `https://mail.google.com/mail/u/1/#all/${SEEDS}`); assert.equal(count(c), 3); assert.equal(h.shell.length, 0);
});

test('the same where a profile of its own has the account but is not signed in, however fast the emails are clicked', () => {
  const files = { 'Local State': JSON.stringify({ profile: { info_cache: { Default: { user_name: HOME }, 'Profile 1': { user_name: WORK }, 'Profile 2': { user_name: CLUB } } } }) };
  for (const slow of [0, 1500]) for (const between of [600, 1200, 3000, 4200, 4800, 5400, 6000, 7200, 12000, 70000]) {
    const c = chrome({ Default: [HOME] }), w = c.window('Default'); c.inbox(w, HOME); const page = c.add(w, 'https://claude.ai/artifact/x', 'Daily briefing'), h = helper(c, files, slow);
    for (const id of [FENCE, SEEDS, '18f3a2b4c5d6e701', '18f3a2b4c5d6e702']) { w.active = w.tabs.indexOf(page); c.click(w, link(WORK, id)); h.run(between); }
    h.run(15000); const at = `${slow} ${between}`;
    assert.deepEqual(asking(c), ['18f3a2b4c5d6e702'], at); assert.equal(count(c), 3, at); assert.equal(h.shell.length, 1, at); assert.equal(shown(c).profile, 'Profile 1', at);
    w.active = w.tabs.indexOf(page); c.click(w, link(CLUB, FENCE)); h.run(15000); // another profile: a tab cannot move there, so it has one of its own
    assert.equal(asking(c).length, 2, at); w.active = w.tabs.indexOf(page); c.click(w, link(CLUB, SEEDS)); h.run(15000); assert.equal(count(c), 4, at); assert.equal(shown(c).profile, 'Profile 2', at);
  }
});

test('an email that ends in some other mailbox asks to sign in instead, once', () => {
  const c = chrome({ Default: [WORK] }), w = c.window('Default'); c.inbox(w, WORK); const page = c.add(w, 'https://claude.ai/artifact/x', 'Daily briefing'), h = helper(c);
  for (const id of [FENCE, SEEDS]) { w.active = w.tabs.indexOf(page); c.click(w, link(HOME, id)); h.run(12000); assert.equal(count(c), 3); assert.deepEqual(asking(c), [id]); }
});

test('it leaves every other tab alone', () => {
  const c = chrome({ Default: [HOME] }), w = c.window('Default'); c.inbox(w, HOME); c.add(w, 'https://claude.ai/artifact/x', 'Daily briefing');
  c.add(w, `https://mail.google.com/mail/u/0/#all/${FENCE}`, `Fence - ${HOME} - Gmail`); // open since before it started
  const h = helper(c);
  c.click(w, link(HOME, FENCE), { front: false }); // with Command held down
  for (const url of ['https://mail.google.com/mail/u/0/#inbox/FMfcgzQXKBnLwPqR', 'https://mail.google.com/mail/?view=cm&fs=1&to=joan@farm.example', `https://mail.google.com/mail/u/0/popout?ver=x#all/${FENCE}`, 'https://mail.google.com/mail/u/0/#inbox',
    'https://calendar.google.com/calendar/r', `https://mail.google.com.bad.example/mail/u/0/#all/${FENCE}`, `https://bad.example/?u=${encodeURIComponent(mailLink(HOME, FENCE))}`, `https://accounts.google.com/AccountChooser?continue=${encodeURIComponent('https://bad.example/#all/' + FENCE)}`, '']) c.click(w, url || 'about:blank');
  const secret = c.window('Default'); secret.mode = 'incognito'; c.click(secret, link(HOME, FENCE));
  h.run(33000);
  assert.deepEqual(c.calls, []); assert.equal(count(c), 14);
});

test('tabs that come back when Chrome starts are not taken for clicked emails', () => {
  const c = chrome({ Default: [HOME] }); c.open = false; const h = helper(c); h.run(3000); c.open = true; h.run(600);
  const w = c.window('Default'); c.inbox(w, HOME); c.click(w, `https://mail.google.com/mail/u/0/#all/${FENCE}`); h.run(12000);
  assert.deepEqual(c.calls, []);
  c.click(w, link(HOME, SEEDS)); h.run(1200); assert.equal(count(c), 2);
});

test('an account is known however it is written, and from every kind of title', () => {
  const { same, ownerIn, linkIn, gmail } = load();
  assert.equal(same('Maria.Lind+x@GoogleMail.com'), 'marialind@gmail.com'); assert.equal(same('maria.lind@farm.example'), 'maria.lind@farm.example'); assert.equal(same('not one'), '');
  for (const t of [`Inbox (1,204) - ${WORK} - Farm Mail`, `a@b.example - Re: x - ${WORK} - Farm Mail`, `Posteingang - ${WORK} - Gmail`]) assert.equal(ownerIn(t), WORK);
  assert.equal(ownerIn('Gmail'), '');
  assert.deepEqual(plain(linkIn(link(WORK, FENCE))), { mail: FENCE, email: WORK, number: '' });
  assert.deepEqual(plain(linkIn(link(HOME, FENCE))), { mail: FENCE, email: HOME, number: '' });
  assert.equal(linkIn('https://mail.google.com/mail/u/0/#all/%27%3B'), null); assert.equal(gmail('https://mail.google.com/chat/u/0/#chat'), null);
});

test('the links the briefing writes are the links it knows', async () => {
  const { copyFor } = await import('./new-person.mjs'), dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-tab-')), 'copy');
  copyFor(dir, { name: 'Maria', email: HOME, timezone: 'America/Chicago', sources: ['mail'], accounts: [{ email: WORK, kind: 'google' }] });
  const { gmailThreadUrl } = await import(path.join(dir, 'src/home-account.mjs'));
  for (const account of [HOME, WORK]) { assert.equal(gmailThreadUrl(account, FENCE), link(account, FENCE)); assert.equal(load().linkIn(gmailThreadUrl(account, FENCE)).email, account); }
});

test('the app itself runs, says how it stands without a name or a subject, and says when it is not allowed', () => {
  const c = chrome({ Default: [HOME] }), w = c.window('Default'); c.inbox(w, HOME); let turns = 0, denied = false; const wrote = [];
  const app = { ...c.app, windows: new Proxy(c.app.windows, { get: (t, k) => { if (denied) throw Object.assign(new Error('Not authorized to send Apple events to Google Chrome.'), { errorNumber: -1743 }); return t[k]; } }) };
  const $ = Object.assign(s => ({ writeToFileAtomicallyEncodingError: (f, a, e, n) => { assert.equal(f, '/Users/maria/Library/Application Support/Daily Briefing Gmail/state.json'); wrote.push(JSON.parse(s)); return true; } }), {
    NSString: { stringWithContentsOfFileEncodingError: () => undefined }, NSUTF8StringEncoding: 4, NSHomeDirectory: () => '/Users/maria', NSProcessInfo: { processInfo: { beginActivityWithOptionsReason: () => ({}) } } });
  class Clock extends Date { static now() { return c.now; } }
  const box = load({ $, ObjC: { import() {}, unwrap: x => x }, Date: Clock, Application: Object.assign(id => { assert.equal(id, 'com.google.Chrome'); return app; }, { currentApplication: () => ({}) }),
    delay: s => { turns++; c.pass(s * 1000); if (turns === 3) c.click(w, link(HOME, FENCE)); if (turns === 20) denied = true; if (turns === 30) denied = false; } });
  box.run(); // it ends by itself after a while, and macOS starts it anew
  assert.ok(turns > 1000); assert.equal(count(c), 1);
  assert.deepEqual([...new Set(wrote.map(x => x.state))], ['asking', 'waiting', 'not allowed']); assert.equal(wrote.at(-1).ok, true);
  assert.deepEqual(wrote.at(-1).did.map(x => x.did), ['shown in the open Gmail tab']);
  assert.doesNotMatch(JSON.stringify(wrote), /maria|18f3|Inbox/);
});

/** The installer on an invented Mac. `says` is what the app writes down once it is started. */
function mac(says = 'waiting') {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-tab-')), bin = path.join(home, 'bin'); fs.mkdirSync(bin);
  const command = (name, lines) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\necho "${name} $*" >> "$HOME/said"\n${lines}\n`, { mode: 0o755 });
  command('uname', 'echo Darwin'); command('open', ''); command('codesign', ''); command('tccutil', '');
  command('osacompile', 'while [ "$1" != -o ]; do shift; done; mkdir -p "$2/Contents/MacOS"; cp "$3" "$2/Contents/MacOS/applet"');
  command('plutil', '[ -d "$(dirname "${@: -1}")" ] && echo "$2 $4" >> "${@: -1}"');
  command('launchctl', `case "$1" in bootstrap) echo '{"state":"${says}","did":[]}' > "$HOME/Library/Application Support/Daily Briefing Gmail/state.json";; esac; exit 0`);
  const run = (...args) => spawnSync('bash', [path.join(MAC, 'gmail-tab.sh'), ...args], { env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, BRIEFING_WAIT: '2' }, encoding: 'utf8' });
  const said = () => { const f = path.join(home, 'said'), all = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; fs.rmSync(f, { force: true }); return all; };
  return { home, run, said, app: path.join(home, 'Applications/Briefing Gmail Tab.app'), folder: path.join(home, 'Library/Application Support/Daily Briefing Gmail'), job: path.join(home, 'Library/LaunchAgents/daily-briefing.gmail-tab.plist') };
}

test('it is installed with one command, keeps its permission when nothing changed, and goes away whole', () => {
  const m = mac(), first = m.run(); assert.equal(first.status, 0, first.stderr); assert.match(first.stdout, /press Allow[\s\S]*It works/);
  const did = m.said(); assert.ok(did.indexOf('plutil -replace') < did.indexOf('codesign --force') && did.indexOf('codesign --force') < did.indexOf('launchctl bootstrap'));
  assert.match(fs.readFileSync(m.job, 'utf8'), new RegExp(`<string>${m.app}/Contents/MacOS/applet</string>[\\s\\S]*KeepAlive</key><true/>`));
  assert.equal(m.run().status, 0); assert.doesNotMatch(m.said(), /osacompile|tccutil/); // the same version: the app stays, and so does the permission
  fs.appendFileSync(path.join(m.folder, 'gmail-tab.js'), '// older'); assert.equal(m.run().status, 0); assert.match(m.said(), /osacompile[\s\S]*tccutil reset AppleEvents daily-briefing\.gmail-tab/);
  assert.match(m.run('--check').stdout, /"state":"waiting"/);
  assert.equal(m.run('--remove').status, 0); for (const f of [m.app, m.folder, m.job]) assert.equal(fs.existsSync(f), false);
  assert.notEqual(m.run('--check').status, 0);
});

test('it says what to do when the Mac does not allow it or the app gives no answer', () => {
  const m = mac('not allowed'), r = m.run(); assert.equal(r.status, 1); assert.match(r.stderr, /Automation, turn on "Google Chrome"/); assert.match(m.said(), /open x-apple\.systempreferences:.*Privacy_Automation/);
  const n = mac('asking').run(); assert.equal(n.status, 1); assert.match(n.stderr, /does not answer yet: asking/);
});
