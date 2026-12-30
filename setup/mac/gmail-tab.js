/**
 * An email clicked in the daily briefing opens in a new tab of Chrome. This small app looks for the
 * Gmail tab of the same account, in any Chrome profile, shows the email there, brings that window to
 * the front and closes the new tab. Runs on a Mac in the background; gmail-tab.sh installs it.
 *
 * Where Gmail is installed as an app of its own, Chrome may open the email in a window of that app
 * instead. Nothing outside can bring such a window to the front. So there the new window stays, and
 * the one that an earlier email of the same account opened is closed.
 *
 * It sees the addresses and titles of tabs, and those only in the moment a new tab has opened. It
 * reads no mail, sends nothing anywhere, and writes down only what it did, without names or subjects.
 * Where an account is not signed in, one sign-in page per profile stays open and takes every further email.
 * It closes only a tab that was opened just now, or a window that an earlier email opened. With
 * Command held down, a click opens a tab of its own as usual.
 *
 * Written in Apple's JavaScript for Automation: no URL, no setTimeout, no modules.
 */
var CHROME = 'com.google.Chrome', EVERY = 0.3; // seconds between two looks
var QUIET = 8000;     // Chrome has just started and opens the tabs of last time: those are not new
var FRESH = 30000;    // for so long a new tab can still turn out to be an email
var SETTLE = 4000;    // so long a page may be on its way through Google's sign-in
var LOADED = 3000;    // so long an email stands in Gmail before it counts as open, where the title does not say whose it is
var STUBBORN = 10000; // so long a tab that did not close is closed again
var AGAIN = 60000;    // so long an email handed to another profile may take to arrive there
var SHIFT = 1800000;  // then it ends and macOS starts it anew, so that it never grows

// ── addresses ────────────────────────────────────────────────────────────────

/** A mailbox can be written in several ways that mean the same one. */
function same(email) {
  var m = /^([a-z0-9._%+'-]+)@([a-z0-9.-]+)$/.exec(String(email || '').trim().toLowerCase());
  if (!m) return '';
  return /^(gmail|googlemail)\.com$/.test(m[2]) ? m[1].split('+')[0].split('.').join('') + '@gmail.com' : m[1] + '@' + m[2];
}

function param(address, name) {
  var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(address);
  try { return m ? decodeURIComponent(m[1].replace(/\+/g, name === 'continue' ? ' ' : '%2B')) : ''; } catch (e) { return ''; }
}

/** The parts of an address of Gmail itself, or null. A window of its own, such as a print, does not count. */
function gmail(address) {
  var m = /^https:\/\/mail\.google\.com\/mail\/(?:u\/(?:(\d+)\/?)?)?(\?[^#]*)?(#.*)?$/.exec(String(address || ''));
  if (!m || /[?&]view=/.test(m[2] || '')) return null;
  return { number: m[1] || '', email: same(param(m[2] || '', 'authuser')), hash: m[3] || '', base: address.split('#')[0] };
}

function atSignIn(address) { return /^https:\/\/accounts\.google\.com\//.test(String(address || '')); }

/** An email as the briefing links it (template/src/home-account.mjs), also on its way through the choice of an account. */
function linkIn(address) {
  address = String(address || '');
  if (atSignIn(address)) {
    var next = param(address, 'continue'), hash = /#.*$/.exec(address);
    if (next.indexOf('#') < 0 && hash) next += hash[0];
    var there = gmail(next) && linkIn(next);
    if (there && !there.email) there.email = same(param(address, 'Email'));
    return there || null;
  }
  // Gmail soon writes a number of its own in place of the one in the link; it opens the same email.
  var at = gmail(address), mail = at && /^#all\/([0-9a-z]{10,80})$/i.exec(at.hash);
  return mail && (at.email || at.number) ? { mail: mail[1], email: at.email, number: at.number } : null;
}

/** Gmail's title says whose it is, near the end: "Inbox (3) - maria@gmail.com - Gmail". */
function ownerIn(title) {
  var found = String(title || '').split(' - ').map(same).filter(Boolean);
  return found.length ? found[found.length - 1] : '';
}

// ── whose a tab is ───────────────────────────────────────────────────────────

/** An account as it is kept: enough to know it again, not enough to read it. */
function mark(email) {
  var h = 2166136261;
  for (var i = 0; i < email.length; i++) { h ^= email.charCodeAt(i); h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; }
  return h.toString(36);
}

/** The tabs that emails were shown in, the last one at the end: [tab, account]. Gmail's title does not always say whose it is. */
function remember(memory, id, email) {
  memory.tabs = memory.tabs.filter(function (x) { return x[0] !== id; }).concat([[id, mark(email)]]).slice(-40);
}
function lastUse(memory, id) { for (var i = memory.tabs.length - 1; i >= 0; i--) if (memory.tabs[i][0] === id) return i; return -1; }

/** Whether a Gmail tab belongs to an account: yes, no, or null where nothing says it. */
function belongs(memory, tab, email) {
  var says = ownerIn(tab.title) || gmail(tab.url).email, use = lastUse(memory, tab.id);
  return says ? says === email : use >= 0 ? memory.tabs[use][1] === mark(email) : null;
}

// ── what to do ───────────────────────────────────────────────────────────────

function newMemory() { return { seen: null, wasClosed: false, quiet: 0, fresh: {}, closing: {}, handed: null, tabs: [], did: [], sees: null, works: null, problem: null }; }

/** What it sees, in numbers only: whoever installs it can tell from that whether it understands this Chrome. */
function count(tabs) {
  var some = function (test) { return tabs.filter(test).length; };
  return { tabs: tabs.length, gmail: some(function (t) { return gmail(t.url); }), windowsOfApps: some(function (t) { return t.app; }), gmailInApps: some(function (t) { return t.app && gmail(t.url); }) };
}

/** One look at Chrome. `mac` is Chrome as below, or an invented one in the tests. Returns how it stands. */
function look(mac, memory, now) {
  if (!mac.running()) { memory.seen = null; memory.wasClosed = true; memory.fresh = {}; memory.closing = {}; return 'closed'; }
  var here = {}, fresh = memory.fresh, first = !memory.seen;
  mac.ids().forEach(function (list) { list.forEach(function (id) { here[id] = 1; }); });
  if (first) { memory.quiet = memory.wasClosed ? now + QUIET : 0; memory.wasClosed = false; memory.seen = {}; }
  Object.keys(here).forEach(function (id) {
    // A tab that moves to another window is away for a moment and comes back as the same one.
    if (!memory.seen[id] && !first && now >= memory.quiet) fresh[id] = { since: now };
    memory.seen[id] = 1;
  });
  if (first) { var all = mac.tabs(), one = Object.keys(here)[0]; if (all) memory.sees = count(all); if (one) memory.works = mac.reach(one); }
  finish(mac, memory, here, now);
  Object.keys(fresh).forEach(function (id) {
    if (now - fresh[id].since > FRESH) delete fresh[id];
    else fresh[id].gone = here[id] ? 0 : fresh[id].gone || now;
  });
  if (!Object.keys(fresh).some(function (id) { return !fresh[id].gone; })) return 'waiting';

  var tabs = mac.tabs();
  if (!tabs) return 'waiting'; // windows moved while they were read: the next look sees them
  memory.sees = count(tabs);
  // First what each new tab is, then what becomes of it. Once something was moved the list is old, and the next look goes on.
  [meet, decide].some(function (step) { return tabs.some(function (tab) { return fresh[tab.id] && step(mac, memory, tab, tabs, now); }); });
  return 'waiting';
}

/** Closes a tab, and sees to it that it is closed. `show` is the one the person should see then. */
function away(mac, memory, id, now, show) {
  delete memory.fresh[id];
  memory.closing[id] = { until: now + STUBBORN, show: show || '' };
  mac.close(id);
}

/** A window that is just being opened does not always close, and may come to the front after all. */
function finish(mac, memory, here, now) {
  Object.keys(memory.closing).forEach(function (id) {
    var it = memory.closing[id];
    if (here[id] && now < it.until) { it.gone = 0; mac.close(id); return; }
    if (here[id]) { delete memory.closing[id]; memory.did.push({ at: now, did: 'a tab could not be closed' }); return; }
    if (it.gone) { if (now - it.gone > 2000) delete memory.closing[id]; return; } // it may only be on its way to another window
    it.gone = now;
    if (it.show && here[it.show] && !mac.inFront()) mac.raise(it.show);
  });
}

/** The address that opens an email in this account, by way of Google's choice of an account: where it has to sign in, that is asked. */
function chooser(email, mail) {
  var there = 'https://mail.google.com/mail/u/?authuser=' + encodeURIComponent(email) + '#all/' + mail;
  return 'https://accounts.google.com/AccountChooser?Email=' + encodeURIComponent(email) + '&continue=' + encodeURIComponent(there);
}

/** Whether a new tab is an email that was clicked. Says so if it moved something. */
function meet(mac, memory, tab, tabs, now) {
  var fresh = memory.fresh, mine = fresh[tab.id], link = linkIn(tab.url), handed = memory.handed;
  if (tab.incognito) { delete fresh[tab.id]; return false; }
  if (link && mine.link && link.email) mine.link.email = link.email;
  if (!link && !mine.link && /^https?:/.test(tab.url) && !atSignIn(tab.url) && !gmail(tab.url)) {
    mine.other = mine.other || now;
    if (now - mine.other > SETTLE) delete fresh[tab.id]; // some other page
  }
  if (!link || mine.link) return false; // still empty, or a page on the way there
  // Opened behind the page, with Command, is a tab that was wanted. A window that is just opening can look like that for a moment.
  if (!tab.active) { mine.behind = (mine.behind || 0) + 1; if (mine.behind > 3) delete fresh[tab.id]; return false; }
  // Chrome may have closed the tab it began in and opened another. Then that one said whose it is.
  if (!link.email) Object.keys(fresh).forEach(function (id) {
    var it = fresh[id];
    if (!it.gone || !it.link || !it.link.email || now - it.gone > SETTLE || (/^[0-9a-f]{10,20}$/i.test(link.mail) && link.mail !== it.link.mail)) return;
    link = { mail: it.link.mail, email: it.link.email, number: link.number }; mine.arrived = it.arrived; delete fresh[id];
  });
  mine.link = link;
  if (!handed || !handed.tab || handed.tab === tab.id || handed.mail !== link.mail || now - handed.at > AGAIN) return false;
  // It has arrived in the profile it was handed to, so the first one can go.
  var before = handed.tab;
  mine.arrived = true; handed.tab = '';
  if (tabs.some(function (t) { return t.id === before; })) away(mac, memory, before, now);
  return true;
}

/** What becomes of one that is. Says so if it moved something. */
function decide(mac, memory, tab, tabs, now) {
  var mine = memory.fresh[tab.id];
  var done = function (what) { delete memory.fresh[tab.id]; memory.did.push({ at: now, after: now - mine.since, did: what }); return what; };
  if (!mine.link) return;

  // Google takes the account out of the address. Then the title says it, as soon as Gmail is there.
  var here = gmail(tab.url), owner = here ? ownerIn(tab.title) : '', email = mine.link.email || owner;
  var others = tabs.filter(function (t) {
    var theirs = memory.fresh[t.id];
    return t.id !== tab.id && !t.incognito && !memory.closing[t.id] && gmail(t.url) && !(theirs && Number(t.id) > Number(tab.id)); // of two new ones the later email counts
  });

  // The Gmail tab of this account, best the one that an email was shown in last.
  var target = others.filter(function (t) {
    if (t.app) return false;
    var is = email ? belongs(memory, t, email) : null;
    if (is !== null) return is;
    return !mine.link.email && Boolean(mine.link.number) && t.window === tab.window && gmail(t.url).number === mine.link.number; // numbers count within one profile
  }).sort(function (a, b) { return lastUse(memory, b.id) - lastUse(memory, a.id); })[0];
  if (target) {
    // Only the end of the address changes, so Gmail stays open as it is and nothing is loaded anew.
    mac.show(target.id, gmail(target.url).base + '#all/' + mine.link.mail);
    if (email) remember(memory, target.id, email);
    away(mac, memory, tab.id, now, target.id);
    return done('shown in the open Gmail tab');
  }
  if (!email) return;

  mine.open = here && linkIn(tab.url) && (!owner || owner === email) ? mine.open || now : 0;
  if (owner === email || (mine.open && now - mine.open >= LOADED)) {
    remember(memory, tab.id, email);
    // Windows of the Gmail app that earlier emails opened. One that the person opened for something else stays.
    var before = others.filter(function (t) { return t.app && belongs(memory, t, email) && (lastUse(memory, t.id) >= 0 || /^#all\/./.test(gmail(t.url).hash)); });
    before.forEach(function (t) { away(mac, memory, t.id, now); });
    return done(before.length ? 'took the place of the window from the email before' : 'no Gmail tab was open for this account, so the new one stays');
  }

  // A sign-in page that an earlier email left open takes this one too, so that there is never a second one in a profile.
  var signIn = !mine.arrived && tabs.filter(function (t) {
    var theirs = memory.fresh[t.id], asks = t.id !== tab.id && !t.incognito && !memory.closing[t.id] && !(memory.handed && memory.handed.tab === t.id && now - memory.handed.at < AGAIN) && atSignIn(t.url) && linkIn(t.url);
    if (!asks || !asks.email || (theirs && !theirs.arrived && Number(t.id) > Number(tab.id))) return false; // of two new ones the later email counts
    return asks.email === email || mac.profileOf(asks.email) === mac.profileOf(email);
  })[0];
  if (signIn) {
    mac.show(signIn.id, chooser(email, mine.link.mail));
    if (memory.fresh[signIn.id]) memory.fresh[signIn.id] = { since: now, link: mine.link, arrived: memory.fresh[signIn.id].arrived };
    away(mac, memory, tab.id, now, signIn.id);
    return done('shown in the sign-in page that was open already');
  }

  // It stands at the sign-in, or in the wrong mailbox: this profile does not have the account.
  if (!atSignIn(tab.url) && !owner) { mine.wrong = 0; return; }
  if (!mine.wrong) { mine.wrong = now; return; }
  if (now - mine.wrong < SETTLE) return;
  var folder = mine.arrived ? '' : mac.profileOf(email);
  if (!folder) {
    if (!atSignIn(tab.url)) mac.show(tab.id, chooser(email, mine.link.mail)); // some other mailbox is of no use
    return done(mine.arrived ? 'the profile that has this account asks to sign in' : 'no profile has this account, so it asks to sign in');
  }
  memory.handed = { mail: mine.link.mail, tab: tab.id, at: now };
  mac.openIn(folder, chooser(email, mine.link.mail));
  return done('opened in the profile that has this account');
}

/** Which Chrome profile an account is signed in to, from Chrome's own two lists. A profile's own account comes first. */
function profileIn(state, preferencesOf, email) {
  var all = (state && state.profile && state.profile.info_cache) || {}, folders = Object.keys(all).filter(function (f) { return /^[\w .-]+$/.test(f); });
  var own = folders.filter(function (f) { return same(all[f].user_name) === email; })[0];
  return own || folders.filter(function (f) {
    return ((preferencesOf(f) || {}).account_info || []).some(function (a) { return same(a.email) === email; });
  })[0] || '';
}

// ── Chrome on this Mac ───────────────────────────────────────────────────────

function chromeOnMac(chrome, home, read, shell) {
  var folder = home + '/Library/Application Support/Google/Chrome/';
  var json = function (file) { try { return JSON.parse(read(folder + file)); } catch (e) { return null; } };
  /**
   * The place of a window changes whenever one comes to the front, at any moment. A step that went by places could close or
   * change a tab of the person's. So window and tab are only ever addressed by their own numbers, which Chrome keeps.
   */
  function on(id, step) {
    var ids = chrome.windows.tabs.id(), numbers = chrome.windows.id();
    for (var w = 0; w < ids.length; w++) for (var t = 0; t < ids[w].length; t++) {
      if (String(ids[w][t]) !== id) continue;
      for (var n = 0; n < numbers.length; n++) { // the two lists may not match any more, so the window is asked itself
        var window = chrome.windows.byId(numbers[(w + n) % numbers.length]), place = window.tabs.id().map(String).indexOf(id);
        if (place >= 0) { step(window, window.tabs.byId(ids[w][t]), place + 1); return true; }
      }
    }
    return false;
  }
  var mac = {
    running: function () { return chrome.running(); },
    inFront: function () { return chrome.frontmost(); },
    ids: function () { return chrome.windows.tabs.id().map(function (list) { return list.map(String); }); },
    /** All tabs, or null if windows moved in the meantime: then what was read does not belong together. */
    tabs: function () {
      var all = chrome.windows, before = mac.ids(), urls = all.tabs.url(), titles = all.tabs.title(), modes = all.mode(), active = all.activeTabIndex(), close = [], out = [];
      // A window of an installed app is drawn elsewhere. The one Chrome itself holds for it has no buttons.
      try { close = all.closeable(); } catch (e) { close = []; }
      if (JSON.stringify(mac.ids()) !== JSON.stringify(before)) return null;
      for (var w = 0; w < before.length; w++) {
        if (!urls[w] || !titles[w] || urls[w].length !== before[w].length || titles[w].length !== before[w].length) return null;
        for (var t = 0; t < before[w].length; t++) out.push({ id: before[w][t], window: w, url: urls[w][t] || '', title: titles[w][t] || '', active: active[w] === t + 1, incognito: modes[w] === 'incognito', app: before[w].length === 1 && close[w] === false });
      }
      return out;
    },
    /** Whether a tab can be addressed by its number, without doing anything to it. */
    reach: function (id) { return on(id, function (window, tab) { tab.url(); }); },
    close: function (id) { return on(id, function (window, tab) { tab.close(); }); },
    raise: function (id) {
      on(id, function (window, tab, place) {
        if (window.activeTabIndex() !== place) window.activeTabIndex = place;
        if (window.minimized()) window.minimized = false;
        window.index = 1;
      });
      chrome.activate();
    },
    show: function (id, address) {
      if (!on(id, function (window, tab) { if (tab.url() !== address) tab.url = address; })) throw new Error('that tab is gone');
      mac.raise(id);
    },
    profileOf: function (email) { return profileIn(json('Local State'), function (f) { return json(f + '/Preferences'); }, email); },
    openIn: function (profile, address) {
      var quoted = function (s) { return "'" + s.split("'").join("'\\''") + "'"; };
      shell('/usr/bin/open -na ' + quoted('Google Chrome') + ' --args ' + quoted('--profile-directory=' + profile) + ' ' + quoted(address));
    }
  };
  return mac;
}

// ── the app ──────────────────────────────────────────────────────────────────

/** What is written down for gmail-tab.sh: how it stands, and the last things it did. No names, no subjects. */
function report(memory, state, now) {
  var time = function (x) { var y = JSON.parse(JSON.stringify(x)); y.at = new Date(x.at).toISOString(); return y; };
  return JSON.stringify({ ok: state === 'waiting' || state === 'closed', state: state, at: new Date(now).toISOString(), sees: memory.sees, works: memory.works, problem: memory.problem && time(memory.problem), did: memory.did.slice(-20).map(time) });
}

/** Why Chrome did not answer. macOS says -1743 when the person has not allowed it. */
function whyNot(err) { return err && (err.errorNumber === -1743 || /-1743|not authori[sz]ed/i.test(String(err.message || err))) ? 'not allowed' : 'no answer: ' + String((err && err.message) || err).slice(0, 160); }

function run() {
  ObjC.import('Foundation');
  var text = function (file) { return ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(file, $.NSUTF8StringEncoding, null)); };
  var home = ObjC.unwrap($.NSHomeDirectory()), folder = home + '/Library/Application Support/Daily Briefing Gmail/', file = folder + 'state.json';
  var write = function (file, s) { $(s).writeToFileAtomicallyEncodingError(file, true, $.NSUTF8StringEncoding, null); };
  var me = Application.currentApplication(); me.includeStandardAdditions = true;
  // Without this macOS lets an app without a window doze, and a click would wait for it.
  var awake = $.NSProcessInfo.processInfo.beginActivityWithOptionsReason(0x00EFFFFF, 'Waits for an email that is clicked');
  var mac = chromeOnMac(Application(CHROME), home, text, function (line) { me.doShellScript(line); });
  var memory = newMemory(), began = Date.now(), told = '', wrote = 0;
  try { memory.did = JSON.parse(text(file)).did.map(function (x) { x.at = Date.parse(x.at); return x; }); } catch (e) { /* the first time */ }
  try { memory.tabs = JSON.parse(text(folder + 'tabs.json')).filter(function (x) { return x.length === 2; }); } catch (e) { /* the first time */ }
  var kept = JSON.stringify(memory.tabs);
  var tell = function (state) {
    var now = Date.now(), sum = state + memory.did.length + (memory.problem ? memory.problem.at : ''), tabs = JSON.stringify(memory.tabs);
    if (tabs !== kept) { kept = tabs; write(folder + 'tabs.json', tabs); }
    if (sum === told && now - wrote < 60000) return;
    told = sum; wrote = now; write(file, report(memory, state, now));
  };
  if (mac.running()) tell('asking'); // the first question to Chrome makes macOS ask the person
  for (;;) {
    var state;
    try { state = look(mac, memory, Date.now()); } catch (err) { state = whyNot(err); if (!memory.problem || memory.problem.was !== state) memory.problem = { at: Date.now(), was: state }; }
    tell(state);
    if (Date.now() - began > SHIFT && !Object.keys(memory.fresh).length) return awake && undefined;
    delay(state === 'closed' ? 1.5 : state === 'not allowed' ? 5 : EVERY);
  }
}
