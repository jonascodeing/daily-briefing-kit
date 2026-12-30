/**
 * An email clicked in the daily briefing opens in a new tab of Chrome. This small app looks for the
 * Gmail tab of the same account, in any Chrome profile, shows the email there, brings that window to
 * the front and closes the new tab. Runs on a Mac in the background; gmail-tab.sh installs it.
 *
 * It sees the addresses and titles of tabs, and those only in the moment a new tab has opened. It
 * reads no mail, sends nothing anywhere, and writes down only what it did, without names or subjects.
 * Where an account is not signed in, one sign-in page per profile stays open and takes every further email.
 * A tab that was not opened just now is never closed. With Command held down, a click opens a tab of
 * its own as usual.
 *
 * Written in Apple's JavaScript for Automation: no URL, no setTimeout, no modules.
 */
var CHROME = 'com.google.Chrome', EVERY = 0.6; // seconds between two looks
var QUIET = 8000;    // Chrome has just started and opens the tabs of last time: those are not new
var FRESH = 30000;   // for so long a new tab can still turn out to be an email
var SETTLE = 4000;   // so long a page may be on its way through Google's sign-in
var AGAIN = 60000;   // so long an email handed to another profile may take to arrive there
var SHIFT = 1800000; // then it ends and macOS starts it anew, so that it never grows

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
  var at = gmail(address), mail = at && /^#all\/([0-9a-f]{10,20})$/i.exec(at.hash);
  return mail && (at.email || at.number) ? { mail: mail[1], email: at.email, number: at.number } : null;
}

/** Gmail's title says whose it is, near the end: "Inbox (3) - maria@gmail.com - Gmail". */
function ownerIn(title) {
  var found = String(title || '').split(' - ').map(same).filter(Boolean);
  return found.length ? found[found.length - 1] : '';
}

// ── what to do ───────────────────────────────────────────────────────────────

function newMemory() { return { known: null, wasClosed: false, quiet: 0, fresh: {}, handed: null, did: [] }; }

/** One look at Chrome. `mac` is Chrome as below, or an invented one in the tests. Returns how it stands. */
function look(mac, memory, now) {
  if (!mac.running()) { memory.known = null; memory.wasClosed = true; memory.fresh = {}; return 'closed'; }
  var known = {}, fresh = memory.fresh;
  mac.ids().forEach(function (list) { list.forEach(function (id) { known[id] = 1; }); });
  if (!memory.known) { memory.quiet = memory.wasClosed ? now + QUIET : 0; memory.wasClosed = false; }
  else if (now >= memory.quiet) Object.keys(known).forEach(function (id) { if (!memory.known[id]) fresh[id] = { since: now }; });
  memory.known = known;
  Object.keys(fresh).forEach(function (id) { if (!known[id] || now - fresh[id].since > FRESH) delete fresh[id]; });
  if (!Object.keys(fresh).length) return 'waiting';

  var tabs = mac.tabs();
  if (!tabs) return 'waiting'; // tabs moved while they were read: the next look sees them
  // First what each new tab is, then what becomes of it. Once something was moved the list is old, and the next look goes on.
  [meet, decide].some(function (step) { return tabs.some(function (tab) { return fresh[tab.id] && step(mac, memory, tab, tabs, now); }); });
  return 'waiting';
}

/** The address that opens an email in this account, by way of Google's choice of an account: where it has to sign in, that is asked. */
function chooser(email, mail) {
  var there = 'https://mail.google.com/mail/u/?authuser=' + encodeURIComponent(email) + '#all/' + mail;
  return 'https://accounts.google.com/AccountChooser?Email=' + encodeURIComponent(email) + '&continue=' + encodeURIComponent(there);
}

/** Whether a new tab is an email that was clicked. Says so if it moved something. */
function meet(mac, memory, tab, tabs, now) {
  var mine = memory.fresh[tab.id], link = linkIn(tab.url), handed = memory.handed;
  // Opened behind the page, with Command, is a tab that was wanted.
  if (tab.incognito || (link && !mine.link && !tab.active)) { delete memory.fresh[tab.id]; return false; }
  if (link && mine.link && link.email) mine.link.email = link.email;
  if (!link || mine.link) return false; // still empty, or a page on the way there
  mine.link = link;
  if (!handed || !handed.tab || handed.tab === tab.id || handed.mail !== link.mail || now - handed.at > AGAIN) return false;
  // It has arrived in the profile it was handed to, so the first one can go.
  var first = handed.tab;
  mine.arrived = true; handed.tab = '';
  if (tabs.some(function (t) { return t.id === first; })) mac.close(first);
  return true;
}

/** What becomes of one that is. Says so if it moved something. */
function decide(mac, memory, tab, tabs, now) {
  var mine = memory.fresh[tab.id], done = function (what) { delete memory.fresh[tab.id]; memory.did.push({ at: now, did: what }); return what; };
  if (!mine.link) return;

  // Google takes the account out of the address. Then the title says it, as soon as Gmail is there.
  var here = gmail(tab.url), owner = here ? ownerIn(tab.title) : '', email = mine.link.email || owner;
  var target = tabs.filter(function (t) {
    var at = t.id !== tab.id && !t.incognito && gmail(t.url), whose = at && (ownerIn(t.title) || at.email);
    if (!at) return false;
    if (email && whose) return email === whose;
    return !mine.link.email && Boolean(mine.link.number) && t.window === tab.window && at.number === mine.link.number; // numbers count within one profile
  })[0];
  if (target) {
    // Only the end of the address changes, so Gmail stays open as it is and nothing is loaded anew.
    mac.show(target.id, gmail(target.url).base + '#all/' + mine.link.mail, tab.id);
    return done('shown in the open Gmail tab');
  }
  if (!email) return;
  if (owner === email) return done('no Gmail tab was open for this account, so the new one stays');

  // A sign-in page that an earlier email left open takes this one too, so that there is never a second one in a profile.
  var signIn = !mine.arrived && tabs.filter(function (t) {
    var theirs = memory.fresh[t.id], asks = t.id !== tab.id && !t.incognito && !(memory.handed && memory.handed.tab === t.id && now - memory.handed.at < AGAIN) && atSignIn(t.url) && linkIn(t.url);
    if (!asks || !asks.email || (theirs && !theirs.arrived && Number(t.id) > Number(tab.id))) return false; // of two new ones the later email counts
    return asks.email === email || mac.profileOf(asks.email) === mac.profileOf(email);
  })[0];
  if (signIn) {
    mac.show(signIn.id, chooser(email, mine.link.mail), tab.id);
    if (memory.fresh[signIn.id]) memory.fresh[signIn.id] = { since: now, link: mine.link, arrived: memory.fresh[signIn.id].arrived };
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
  /** Windows and tabs are known by their place, and places change with every step. So each step looks first. */
  function on(id, step) {
    var ids = chrome.windows.tabs.id();
    for (var w = 0; w < ids.length; w++) for (var t = 0; t < ids[w].length; t++) if (String(ids[w][t]) === id) return step(chrome.windows[w], chrome.windows[w].tabs[t], t + 1);
    throw new Error('that tab is gone');
  }
  var mac = {
    running: function () { return chrome.running(); },
    ids: function () { return chrome.windows.tabs.id().map(function (list) { return list.map(String); }); },
    tabs: function () {
      var all = chrome.windows, ids = all.tabs.id(), urls = all.tabs.url(), titles = all.tabs.title(), modes = all.mode(), active = all.activeTabIndex(), out = [];
      for (var w = 0; w < ids.length; w++) {
        if (!urls[w] || !titles[w] || urls[w].length !== ids[w].length || titles[w].length !== ids[w].length) return null;
        for (var t = 0; t < ids[w].length; t++) out.push({ id: String(ids[w][t]), window: w, url: urls[w][t] || '', title: titles[w][t] || '', active: active[w] === t + 1, incognito: modes[w] === 'incognito' });
      }
      return out;
    },
    close: function (id) { on(id, function (window, tab) { tab.close(); }); },
    /** The email first: if that fails, the new tab is still there. */
    show: function (id, address, spare) {
      on(id, function (window, tab) { if (tab.url() !== address) tab.url = address; });
      if (spare) mac.close(spare);
      on(id, function (window, tab, place) { window.activeTabIndex = place; });
      on(id, function (window) { if (window.minimized()) window.minimized = false; });
      on(id, function (window) { window.index = 1; });
      chrome.activate();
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
  return JSON.stringify({ ok: state === 'waiting' || state === 'closed', state: state, at: new Date(now).toISOString(), did: memory.did.slice(-20).map(function (x) { return { at: new Date(x.at).toISOString(), did: x.did }; }) });
}

/** Why Chrome did not answer. macOS says -1743 when the person has not allowed it. */
function whyNot(err) { return err && (err.errorNumber === -1743 || /-1743|not authori[sz]ed/i.test(String(err.message || err))) ? 'not allowed' : 'no answer: ' + String((err && err.message) || err).slice(0, 160); }

function run() {
  ObjC.import('Foundation');
  var text = function (file) { return ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(file, $.NSUTF8StringEncoding, null)); };
  var home = ObjC.unwrap($.NSHomeDirectory()), file = home + '/Library/Application Support/Daily Briefing Gmail/state.json';
  var write = function (s) { $(s).writeToFileAtomicallyEncodingError(file, true, $.NSUTF8StringEncoding, null); };
  var me = Application.currentApplication(); me.includeStandardAdditions = true;
  // Without this macOS lets an app without a window doze, and a click would wait for it.
  var awake = $.NSProcessInfo.processInfo.beginActivityWithOptionsReason(0x00EFFFFF, 'Waits for an email that is clicked');
  var mac = chromeOnMac(Application(CHROME), home, text, function (line) { me.doShellScript(line); });
  var memory = newMemory(), began = Date.now(), told = '', wrote = 0;
  try { memory.did = JSON.parse(text(file)).did.map(function (x) { return { at: Date.parse(x.at), did: x.did }; }); } catch (e) { /* the first time */ }
  var tell = function (state) {
    var now = Date.now(), sum = state + memory.did.length;
    if (sum === told && now - wrote < 60000) return;
    told = sum; wrote = now; write(report(memory, state, now));
  };
  if (mac.running()) tell('asking'); // the first question to Chrome makes macOS ask the person
  for (;;) {
    var state;
    try { state = look(mac, memory, Date.now()); } catch (err) { state = whyNot(err); }
    tell(state);
    if (Date.now() - began > SHIFT && !Object.keys(memory.fresh).length) return awake && undefined;
    delay(state === 'closed' ? 1.5 : state === 'not allowed' ? 5 : EVERY);
  }
}
