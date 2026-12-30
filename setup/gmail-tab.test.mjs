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
/** Gmail's own number for an email, as it soon writes it into the address. */
const long = id => `FMfcgzQ${id.replace(/\d/g, d => 'JKLMNPQRST'[d])}`;
const FENCE = '18f3a2b4c5d6e7f8', SEEDS = '18f3a2b4c5d6e7f9', MORE = ['18f3a2b4c5d6e701', '18f3a2b4c5d6e702', '18f3a2b4c5d6e703'];

/**
 * An invented Chrome. `profiles` says which accounts each is signed in to; Gmail takes two seconds to load.
 * `apps` are the profiles where Gmail is installed as an app: a new tab that gets to Gmail moves to a window
 * of the app, which nothing outside can bring to the front, and `activate` puts Chrome's own windows before it.
 * `anew`: that window holds a new tab in place of the first. `mute`: titles do not say whose a mailbox is.
 */
function chrome(profiles, { apps = [], anew = false, mute = false } = {}) {
  let now = 1e12, next = 100;
  const windows = [], calls = [], c = {
    windows, calls, due: [], open: true, get now() { return now; },
    steps: 0, at: {}, refuse: 0, front: true,
    window(profile, ...tabs) { const w = { id: next++, profile, tabs: [], active: 0, minimized: false, mode: 'normal', app: false }; windows.unshift(w); for (const [url, title = ''] of tabs) c.add(w, url, title); return w; },
    add(w, url, title = '', { front = true } = {}) { const t = { id: next++, url, title, at: now }; const from = w.tabs[w.active]; w.tabs.push(t); if (front) { w.active = w.tabs.length - 1; t.from = from; } return t; },
    inbox: (w, account, number = 0) => c.add(w, `https://mail.google.com/mail/u/${number}/#inbox`, `Inbox (3) - ${account} - Gmail`),
    click(w, href, how) { windows.splice(windows.indexOf(w), 1); windows.unshift(w); const t = c.add(w, href, '', how); t.clicked = how?.front !== false; c.front = !w.app; return t; },
    /** Gmail as an app takes the tab over. */
    capture(w, t) {
      delete t.clicked; if (!apps.includes(w.profile)) return;
      const fresh = anew ? { ...t, id: next++ } : t; delete fresh.from; c.close(t);
      windows.unshift({ id: next++, profile: w.profile, tabs: [fresh], active: 0, minimized: false, mode: 'normal', app: true }); c.front = false;
    },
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
      for (const w of [...windows]) for (const t of [...w.tabs]) {
        if (t.clicked && !w.app && (t.url.startsWith('https://mail.google.com/mail/') || (now - t.at >= 500 && t.url.includes('/AccountChooser') && (profiles[w.profile] || []).includes(new URL(t.url).searchParams.get('Email'))))) { if (t.url.includes('/AccountChooser')) t.url = new URL(t.url).searchParams.get('continue'); c.capture(w, t); continue; }
        if (t.done === t.url || now - t.at < 700) continue;
        const has = profiles[w.profile] || [], u = new URL(t.url);
        const to = u.pathname === '/AccountChooser' ? new URL(u.searchParams.get('continue')) : u, wants = to.searchParams.get('authuser');
        if (to.hostname !== 'mail.google.com' || !wants) continue;
        const n = has.indexOf(wants);
        if (n >= 0) {
          t.url = `https://mail.google.com/mail/u/${n}/${to.hash}`;
          if (now - t.at > 2000) { t.title = mute ? 'Gmail' : `A subject - with a dash - ${wants} - Gmail`; t.done = t.url; } else if (!t.title) { t.title = 'Gmail'; t.wants = wants; }
        } else if (u.hostname === 'accounts.google.com') { t.url = t.done = `https://accounts.google.com/v3/signin/identifier?Email=${wants}&continue=${to.href.replaceAll('%', '%25').replaceAll('=', '%3D').replaceAll('#', '%23')}&dsh=S-1:2&flowName=WebLiteSignIn&flowEntry=ServiceLogin`; t.title = 'Sign in - Google Accounts'; }
        else { t.url = t.done = 'https://mail.google.com/mail/u/0/#inbox'; t.title = has[0] ? `Inbox - ${has[0]} - Gmail` : 'Gmail'; }
      }
      for (const w of windows) for (const t of w.tabs) if (t.wants && now - t.at > 2000) { t.title = mute ? 'Google Accounts' : `A subject - with a dash - ${t.wants} - Gmail`; t.url = t.url.replace(/#all\/([0-9a-f]+)$/, (_, id) => `#all/${long(id)}`); delete t.wants; }
    }
  };

  // Apple's side of it: nothing is held, everything is a place that is looked up again at each step.
  const need = x => { if (!x) throw Object.assign(new Error("Can't get object."), { errorNumber: -1728 }); return x; };
  // Between any two steps the windows can move.
  const step = () => { c.steps++; const f = c.at[c.steps]; if (f) { delete c.at[c.steps]; f(); } };
  const tabOf = find => new Proxy({}, {
    get: (_, k) => ({ url: () => { step(); return need(find()).url; }, close: () => { step(); const t = need(find()); calls.push(`close ${t.id}`); if (c.refuse-- > 0) return; c.refuse = 0; c.close(t); } })[k],
    set: (_, k, v) => { assert.equal(k, 'url'); step(); const t = need(find()); calls.push(`url ${v}`); const reload = t.url.split('#')[0] !== v.split('#')[0]; t.url = v; if (reload) { t.at = now; t.title = ''; t.reloaded = true; } return true; }
  });
  const windowOf = find => new Proxy({}, {
    get: (_, k) => (k === 'tabs' ? new Proxy({}, { get: (_, i) => (i === 'id' ? () => { step(); return need(find()).tabs.map(t => String(t.id)); } : i === 'byId' ? id => tabOf(() => find()?.tabs.find(t => String(t.id) === String(id))) : assert.fail('a tab is not addressed by its place')) })
      : { minimized: () => { step(); return need(find()).minimized; }, id: () => { step(); return String(need(find()).id); }, activeTabIndex: () => { step(); return need(find()).active + 1; }, closeable: () => { step(); return !need(find()).app; } }[k] || assert.fail(`Chrome has no ${String(k)}`)),
    set: (_, k, v) => {
      step(); const x = need(find()), w = windows.indexOf(x); calls.push(`${k} ${v}`);
      if (k === 'activeTabIndex') { assert.ok(v >= 1 && v <= x.tabs.length); x.active = v - 1; }
      else if (k === 'index') { assert.equal(v, 1); if (!x.app) { windows.splice(w, 1); windows.splice(c.front ? 0 : Math.max(0, windows.findIndex(y => !y.app)), 0, x); } }
      else if (k === 'minimized') { x.minimized = v; windows.splice(w, 1); windows.unshift(x); }
      else assert.fail(`Chrome has no ${k}`);
      return true;
    }
  });
  const list = fn => () => { step(); return windows.map(fn); };
  c.app = {
    running: () => c.open, frontmost: () => { step(); return c.front; },
    activate: () => { step(); calls.push('activate'); windows.sort((a, b) => a.app - b.app); c.front = true; },
    windows: new Proxy({}, { get: (_, k) => ({
      tabs: { id: list(w => w.tabs.map(t => String(t.id))), url: list(w => w.tabs.map(t => t.url)), title: list(w => w.tabs.map(t => t.title)) },
      mode: list(w => w.mode), activeTabIndex: list(w => w.active + 1), closeable: list(w => !w.app),
      id: list(w => String(w.id)), byId: id => windowOf(() => windows.find(w => String(w.id) === String(id)))
    })[k] || assert.fail('a window is not addressed by its place') })
  };
  return c;
}

/** The helper at work on it, as its loop does it. */
function helper(c, files = {}, slow = 0) {
  const box = load(), shell = [];
  const mac = box.chromeOnMac(c.app, '/Users/maria', file => files[file.replace('/Users/maria/Library/Application Support/Google/Chrome/', '')], line => { shell.push(line); const [, folder, url] = line.match(/'--profile-directory=([^']+)' '([^']+)'$/); const open = () => c.click(c.windows.find(w => w.profile === folder && !w.app) || c.window(folder), url); if (slow) c.due.push({ at: c.now + slow, open }); else open(); });
  const memory = box.newMemory();
  const run = ms => { for (let t = 0; t < ms; t += 300) { try { box.look(mac, memory, c.now); } catch (err) { if (err.code === 'ERR_ASSERTION') throw err; } c.pass(300); } }; // as the app does: the next look tries again
  run(600);
  return { box, mac, run, memory, shell, did: () => plain(memory.did.map(x => x.did)) };
}
const shown = c => { const w = c.windows[0]; const url = w.tabs[w.active].url; return { profile: w.profile, url: [FENCE, SEEDS, ...MORE].reduce((u, id) => u.replace(long(id), id), url) }; };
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
    assert.equal(c.front, true);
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

/**
 * A real desk, as a recording of it showed: one profile that is signed in to every account and has Gmail installed as an
 * app, another for work, many tabs, some other page in front of them, and the briefing in a window of its own.
 */
function desk(how = {}) {
  const c = chrome({ Home: [HOME, WORK, CLUB], Work: how.signedOut ? [] : [WORK] }, { apps: ['Home'], ...how }), other = [];
  const files = { 'Local State': JSON.stringify({ profile: { info_cache: { Home: { user_name: HOME }, Work: { user_name: how.noProfile ? '' : WORK } } } }) };
  const page = (w, n) => { for (let i = 0; i < n; i++) other.push(c.add(w, `https://shop.example/${other.length}`, 'Some page').id); };
  const work = c.window('Work'); page(work, 4); if (how.open !== false) c.inbox(work, WORK); page(work, 1);
  const home = c.window('Home'); page(home, 3); if (how.open !== false) c.inbox(home, HOME); page(home, 4);
  const briefing = c.window('Home', ['https://claude.ai/artifact/x', 'Daily briefing']); briefing.app = true; other.push(briefing.tabs[0].id);
  const h = helper(c, files, how.slow || 0), all = () => c.windows.flatMap(w => w.tabs); h.memory.own = how.own || [];
  return {
    c, h, home, work, briefing, files,
    /** One click, and what the person has before them a few seconds later. */
    open(account, id, ms = 6000) {
      c.windows.splice(c.windows.indexOf(briefing), 1); c.windows.unshift(briefing); c.front = false;
      c.click(home, link(account, id)); h.run(ms); return { app: c.windows[0].app, ...shown(c) };
    },
    /** How many places show Gmail, and that nothing else was touched. */
    mailboxes() { assert.deepEqual(all().filter(t => !t.url.includes('google.com')).map(t => t.id).sort(), [...other].sort()); assert.equal(all().some(t => t.url.includes('accounts.google.com')), false); return all().filter(t => t.url.includes('mail.google.com')).length; }
  };
}
const ends = (seen, id, at) => assert.ok(seen.url.endsWith(`#all/${id}`), `${at}: the email is not in front but ${seen.url}`);

test('the desk in the recording: every email comes to the front, and each account has one place', () => {
  for (const anew of [false, true]) {
    const d = desk({ anew }), at = `anew ${anew}`; assert.equal(d.mailboxes(), 2); assert.equal(d.h.memory.works, true);
    const seen = [[HOME, FENCE], [HOME, SEEDS], [WORK, MORE[0]], [CLUB, MORE[1]], [CLUB, MORE[2]], [CLUB, FENCE], [WORK, SEEDS], [HOME, MORE[0]], [CLUB, MORE[1]]].map(([account, id], i) => { const s = d.open(account, id); ends(s, id, `${at} ${i}`); return `${s.profile}${s.app ? ' app' : ''}`; });
    assert.deepEqual(seen, ['Home', 'Home', 'Work', 'Home app', 'Home app', 'Home app', 'Work', 'Home', 'Home app'], at); // the tabs that were open are used, and one window for the account that had none
    assert.equal(d.mailboxes(), 3, at); assert.equal(d.h.shell.length, 0);
  }
});

test('the same where no title says whose a mailbox is, also after the helper was started anew', () => {
  for (const anew of [false, true]) {
    const d = desk({ anew, mute: true, open: false }), at = `anew ${anew}`;
    const go = list => list.forEach(([account, id], i) => ends(d.open(account, id), id, `${at} ${i}`));
    go([[HOME, FENCE], [HOME, SEEDS], [WORK, MORE[0]], [WORK, MORE[1]], [CLUB, MORE[2]], [CLUB, FENCE], [HOME, MORE[0]]]);
    assert.equal(d.mailboxes(), 3, at);
    const kept = d.h.memory.tabs, h = helper(d.c); h.memory.tabs = plain(kept); d.h.run = h.run;
    go([[WORK, SEEDS], [CLUB, SEEDS], [HOME, FENCE]]); assert.equal(d.mailboxes(), 3, at);
  }
});

test('an account that opens in its own profile does so every time, and has one place there', () => {
  for (const apps of [[], ['Home'], ['Home', 'Work']]) for (const anew of [false, true]) for (const mute of [false, true]) for (const open of [false, true]) for (const slow of [0, 1500]) {
    const d = desk({ apps, anew, mute, open: open && !mute, slow, own: [WORK] }), at = JSON.stringify({ apps, anew, mute, open, slow });
    const go = (account, id, profile) => { const s = d.open(account, id, 9000); ends(s, id, at); if (profile) assert.equal(s.profile, profile, at); };
    go(WORK, FENCE, 'Work'); const one = d.mailboxes();
    go(WORK, SEEDS, 'Work'); assert.equal(d.mailboxes(), one, at); // the second email as well
    go(CLUB, MORE[0], 'Home'); go(HOME, MORE[1], 'Home'); go(WORK, MORE[2], 'Work'); go(CLUB, SEEDS, 'Home'); assert.equal(d.mailboxes(), open && !mute && !apps.includes('Work') ? 3 : d.mailboxes(), at);
    const kept = d.h.memory.tabs, all = d.mailboxes(), h = helper(d.c, d.files, slow); h.memory.tabs = plain(kept); h.memory.own = [WORK]; d.h.run = h.run; // started anew
    for (const id of [FENCE, SEEDS]) go(WORK, id, 'Work'); go(HOME, FENCE, 'Home'); assert.equal(d.mailboxes(), all, at); assert.ok(all <= 4, at);
  }
});

test('the own profile: emails clicked quickly, one that is signed out, and one that does not exist', () => {
  for (const apps of [[], ['Home'], ['Home', 'Work']]) for (const anew of [false, true]) for (const between of [300, 600, 900, 1500, 2400, 4500]) for (const slow of [0, 1500, 4000]) for (const last of [MORE[0], SEEDS]) {
    // Not covered: three clicks within a second or so, where the Gmail app is in that profile too and Chrome also gave a moved tab a new number, which it does not do today.
    if (anew && apps.includes('Work') && between < 900) continue;
    const d = desk({ apps, anew, own: [WORK], slow }), at = JSON.stringify({ apps, anew, between, slow, last }); for (const id of [FENCE, SEEDS, last]) d.open(WORK, id, between); // also the same one twice
    d.h.run(20000); const s = shown(d.c); assert.equal(s.profile, 'Work', at); ends(s, last, at); assert.ok(d.mailboxes() <= (apps.includes('Work') ? 3 : 2), at);
    const all = d.mailboxes(); ends(d.open(WORK, FENCE, 12000), FENCE, at); assert.equal(d.mailboxes(), all, at);
  }
  const out = desk({ apps: [], own: [WORK], open: false, signedOut: true });
  for (const id of [FENCE, SEEDS, MORE[0]]) { out.open(WORK, id, 12000); assert.deepEqual(asking(out.c), [id]); assert.equal(shown(out.c).profile, 'Work'); }
  const none = desk({ apps: [], own: [WORK], noProfile: true }); ends(none.open(WORK, FENCE), FENCE, 'no profile'); assert.equal(none.mailboxes(), 2); assert.equal(none.h.shell.length, 0);
  // The profile never opens, or it is the one the briefing is in: the email stays, and the next ones take its place.
  for (const how of [{ slow: 1e9 }, { own: [HOME], account: HOME }]) for (const apps of [[], ['Home']]) {
    const d = desk({ apps, own: [WORK], open: false, ...how }), account = how.account || WORK;
    for (const id of [FENCE, SEEDS, MORE[0]]) { const s = d.open(account, id, 20000); ends(s, id, JSON.stringify([how, apps])); assert.equal(s.profile, 'Home'); assert.equal(d.mailboxes(), 1); }
    assert.equal(d.h.shell.length, 1);
  }
});

test('without the app each account has one tab', () => {
  for (const mute of [false, true]) {
    const d = desk({ apps: [], mute, open: false });
    for (const [account, id] of [[HOME, FENCE], [CLUB, SEEDS], [CLUB, MORE[0]], [HOME, MORE[1]], [WORK, MORE[2]], [CLUB, FENCE], [WORK, SEEDS]]) { const s = d.open(account, id); ends(s, id, `mute ${mute}`); assert.equal(s.app, false); }
    assert.equal(d.mailboxes(), 3);
  }
});

test('emails clicked quickly one after another end with the last one', () => {
  for (const apps of [[], ['Home']]) for (const anew of [false, true]) for (const between of [300, 600, 900, 1500, 2100, 3300]) for (const account of [HOME, WORK, CLUB]) {
    const d = desk({ apps, anew }), at = JSON.stringify({ apps, anew, between, account });
    for (const id of [FENCE, SEEDS, MORE[0]]) d.open(account, id, between);
    d.h.run(9000); ends(shown(d.c), MORE[0], at); assert.equal(d.mailboxes(), account === CLUB ? 3 : 2, at);
  }
});

test('a window that does not close at once is closed after all', () => {
  const d = desk(); d.c.refuse = 4; ends(d.open(HOME, FENCE), FENCE, 'refused'); assert.equal(d.mailboxes(), 2); assert.equal(d.c.front, true);
});

test('windows that move between any two steps never cost a tab', () => {
  for (const [account, first] of [[HOME, null], [WORK, null], [CLUB, SEEDS]]) for (const anew of [false, true]) for (let n = 1; n <= 60; n++) {
    const d = desk({ anew }); if (first) d.open(account, first);
    const c = d.c; for (const more of [n, n + 1, n + 7]) c.at[c.steps + more] = () => { const w = c.windows.pop(); c.windows.unshift(w); };
    d.open(account, FENCE, 9000); const at = JSON.stringify({ account, anew, n });
    assert.equal(d.mailboxes(), account === CLUB ? 3 : 2, at); // counts the other tabs too
    ends(d.open(account, MORE[0]), MORE[0], at); assert.equal(d.mailboxes(), account === CLUB ? 3 : 2, at);
  }
});

test('a list that windows moved in while it was read is not used', () => {
  let thrown = 0;
  for (let n = 1; n <= 10; n++) {
    const { c, h } = desk(); c.at[c.steps + n] = () => c.windows.unshift(c.windows.pop());
    const read = h.mac.tabs(); if (!read) { thrown++; continue; }
    for (const t of read) { const w = c.windows.find(x => x.tabs.some(y => String(y.id) === t.id)), real = w.tabs.find(y => String(y.id) === t.id); assert.deepEqual([t.url, t.title, t.active, t.app], [real.url, real.title, w.tabs[w.active] === real, w.app], `step ${n}`); }
  }
  assert.ok(thrown >= 5);
});

test('a window of the Gmail app that the person opened stays', () => {
  const d = desk({ open: false }), mine = d.c.window('Home'); mine.app = true; d.c.inbox(mine, CLUB);
  for (const id of [FENCE, SEEDS]) ends(d.open(CLUB, id), id, 'own window');
  assert.ok(d.c.windows.includes(mine)); assert.equal(d.mailboxes(), 2);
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
  const c = chrome({ Default: [HOME] }), w = c.window('Default'); c.inbox(w, HOME); let turns = 0, denied = false; const wrote = [], kept = [];
  const app = { ...c.app, windows: new Proxy(c.app.windows, { get: (t, k) => { if (denied) throw Object.assign(new Error('Not authorized to send Apple events to Google Chrome.'), { errorNumber: -1743 }); return t[k]; } }) };
  const $ = Object.assign(s => ({ writeToFileAtomicallyEncodingError: (f, a, e, n) => { const name = f.replace('/Users/maria/Library/Application Support/Daily Briefing Gmail/', ''); if (name === 'tabs.json') kept.push(s); else { assert.equal(name, 'state.json'); wrote.push(JSON.parse(s)); } return true; } }), {
    NSString: { stringWithContentsOfFileEncodingError: f => (f.endsWith('/own.txt') ? 'Maria@Farm.example\n\n' : undefined) }, NSUTF8StringEncoding: 4, NSHomeDirectory: () => '/Users/maria', NSProcessInfo: { processInfo: { beginActivityWithOptionsReason: () => ({}) } } });
  class Clock extends Date { static now() { return c.now; } }
  const box = load({ $, ObjC: { import() {}, unwrap: x => x }, Date: Clock, Application: Object.assign(id => { assert.equal(id, 'com.google.Chrome'); return app; }, { currentApplication: () => ({}) }),
    delay: s => { turns++; c.pass(s * 1000); if (turns === 3) c.click(w, link(HOME, FENCE)); if (turns === 20) denied = true; if (turns === 30) denied = false; } });
  box.run(); // it ends by itself after a while, and macOS starts it anew
  assert.ok(turns > 1000); assert.equal(count(c), 1);
  assert.deepEqual([...new Set(wrote.map(x => x.state))], ['asking', 'waiting', 'not allowed']); assert.equal(wrote.at(-1).ok, true);
  assert.deepEqual(wrote.at(-1).did.map(x => x.did), ['shown in the open Gmail tab']);
  assert.doesNotMatch(JSON.stringify([wrote, kept]), /maria|18f3|FMfc|Inbox/);
  assert.deepEqual(wrote.at(-1).sees, { tabs: 2, gmail: 2, windowsOfApps: 0, gmailInApps: 0 }); assert.equal(wrote.at(-1).works, true); assert.equal(wrote.at(-1).own, 1); assert.match(wrote.at(-1).problem.was, /not allowed/); assert.equal(JSON.parse(kept.at(-1)).length, 1);
});

/** The installer on an invented Mac. `says` is what the app writes down once it is started. */
function mac(says = 'waiting') {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-tab-')), bin = path.join(home, 'bin'); fs.mkdirSync(bin);
  const command = (name, lines) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\necho "${name} $*" >> "$HOME/said"\n${lines}\n`, { mode: 0o755 });
  command('uname', 'echo Darwin'); command('pbcopy', 'cat > "$HOME/clipboard"'); command('defaults', 'cat "$2.id" 2>/dev/null'); command('open', ''); command('codesign', ''); command('tccutil', '');
  command('osacompile', 'while [ "$1" != -o ]; do shift; done; mkdir -p "$2/Contents/MacOS"; cp "$3" "$2/Contents/MacOS/applet"');
  command('plutil', '[ -d "$(dirname "${@: -1}")" ] && echo "$2 $4" >> "${@: -1}"');
  command('launchctl', `case "$1" in bootstrap) echo '{"state":"${says}","did":[]}' > "$HOME/Library/Application Support/Daily Briefing Gmail/state.json";; esac; exit 0`);
  const run = (...args) => spawnSync('bash', [path.join(MAC, 'gmail-tab.sh'), ...args], { env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, BRIEFING_WAIT: '2' }, encoding: 'utf8' });
  /** The line from the page, as Terminal runs it: the script comes in by itself, and fetches its files. */
  const line = (kit, commit, folder = MAC) => spawnSync('bash', ['-c', fs.readFileSync(path.join(MAC, 'gmail-tab.sh'), 'utf8'), 'gmail', ...(kit ? [kit, commit] : [])], { cwd: home, env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, BRIEFING_WAIT: '2', ...(folder && { BRIEFING_FROM: `file://${folder}` }) }, encoding: 'utf8' });
  const said = () => { const f = path.join(home, 'said'), all = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; fs.rmSync(f, { force: true }); return all; };
  return { home, run, line, said, app: path.join(home, 'Applications/Briefing Gmail Tab.app'), folder: path.join(home, 'Library/Application Support/Daily Briefing Gmail'), job: path.join(home, 'Library/LaunchAgents/daily-briefing.gmail-tab.plist') };
}

test('it is installed with one command, keeps its permission when nothing changed, and goes away whole', () => {
  const m = mac(), first = m.run(); assert.equal(first.status, 0, first.stderr); assert.match(first.stdout, /press Allow[\s\S]*It works/);
  const did = m.said(); assert.ok(did.indexOf('plutil -replace') < did.indexOf('codesign --force') && did.indexOf('codesign --force') < did.indexOf('launchctl bootstrap'));
  assert.match(fs.readFileSync(m.job, 'utf8'), new RegExp(`<string>${m.app}/Contents/MacOS/applet</string>[\\s\\S]*KeepAlive</key><true/>`));
  assert.equal(m.run().status, 0); assert.doesNotMatch(m.said(), /osacompile|tccutil/); // the same version: the app stays, and so does the permission
  fs.appendFileSync(path.join(m.folder, 'gmail-tab.js'), '// older'); assert.equal(m.run().status, 0); assert.match(m.said(), /osacompile[\s\S]*tccutil reset AppleEvents daily-briefing\.gmail-tab/);
  assert.match(m.run('--check').stdout, /"state":"waiting"/);
  for (const own of ['maria@farm.example', 'Maria@farm.example', 'maria@club.example']) assert.equal(m.run('--own', own).status, 0);
  assert.match(m.said(), /launchctl kickstart -k/); assert.equal(m.run().status, 0); // an update keeps them
  assert.equal(fs.readFileSync(path.join(m.folder, 'own.txt'), 'utf8'), 'maria@farm.example\nmaria@club.example\n');
  for (const wrong of [[], ['maria'], ['a@b.example c@d.example']]) assert.notEqual(m.run('--own', ...wrong).status, 0);
  assert.equal(m.run('--own', 'none').status, 0); assert.equal(fs.existsSync(path.join(m.folder, 'own.txt')), false);
  assert.equal(m.run('--remove').status, 0); for (const f of [m.app, m.folder, m.job]) assert.equal(fs.existsSync(f), false);
  assert.notEqual(m.run('--check').status, 0);
});

test('the line from the page installs it with nothing beside it, and what it leaves can change and remove it', () => {
  const m = mac(), KIT = 'friend/daily-briefing-kit', AT = 'a'.repeat(40), r = m.line(KIT, AT);
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /two minutes[\s\S]*press Allow[\s\S]*It works/); assert.doesNotMatch(r.stdout, /installed as an app/); assert.equal(r.stderr, '');
  for (const f of ['gmail-tab.js', 'gmail-tab.sh']) assert.equal(fs.readFileSync(path.join(m.folder, f), 'utf8'), fs.readFileSync(path.join(MAC, f), 'utf8'));
  assert.deepEqual(fs.readdirSync(m.home).filter(f => /gmail-tab/.test(f)), []); m.said();
  assert.equal(m.line(KIT, AT).status, 0); assert.doesNotMatch(m.said(), /osacompile|tccutil/); // once more changes nothing
  const kept = (...args) => spawnSync('bash', [path.join(m.folder, 'gmail-tab.sh'), ...args], { env: { ...process.env, HOME: m.home, PATH: `${path.join(m.home, 'bin')}:${process.env.PATH}`, BRIEFING_WAIT: '2' }, encoding: 'utf8' });
  assert.equal(kept('--own', 'maria@farm.example').status, 0); assert.match(kept('--check').stdout, /"state":"waiting"/); assert.equal(kept().status, 0);
  const app = path.join(m.home, 'Applications/Chrome Apps.localized/Gmail.app/Contents'); fs.mkdirSync(app, { recursive: true }); fs.writeFileSync(path.join(app, 'Info.id'), 'abcdefghijklmnop'.repeat(2));
  assert.match(m.line(KIT, AT).stdout, /It works[\s\S]*installed as an app[\s\S]*"Open in Chrome browser"/); assert.equal(fs.readFileSync(path.join(m.home, 'clipboard'), 'utf8'), `chrome://app-settings/${'abcdefghijklmnop'.repeat(2)}`);
  assert.equal(kept('--remove').status, 0); assert.equal(fs.existsSync(m.folder), false);
  // A line that was cut off, and no way to the internet: said in plain words, and nothing is left behind.
  for (const [kit, at, folder] of [[KIT, AT.slice(1)], [KIT, ''], ['friend/kit; true', AT], [KIT, AT, '/nowhere']]) { const bad = m.line(kit, at, folder); assert.equal(bad.status, 1, kit); assert.match(bad.stderr, /not complete|could not be fetched/); assert.equal(fs.existsSync(m.folder), false); }
});

test('it says what to do when the Mac does not allow it or the app gives no answer', () => {
  const m = mac('not allowed'), r = m.run(); assert.equal(r.status, 1); assert.match(r.stderr, /Automation, turn on "Google Chrome"/); assert.match(m.said(), /open x-apple\.systempreferences:.*Privacy_Automation/);
  const n = mac('asking').run(); assert.equal(n.status, 1); assert.match(n.stderr, /does not answer yet: asking/);
});
