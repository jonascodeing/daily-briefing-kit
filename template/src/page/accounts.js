// Settings, "Accounts": which accounts are read, and adding one. What is pressed here is kept in the
// page's store as `choices/accounts`. The next daily briefing takes it over (accounts-asked.mjs).
// Only the person can let Claude into an account, so moving pictures (guide.js) show those presses.
(function () {
  'use strict';
  var B = window.briefing, C = B.choices, facts = C.given.accounts;
  var byId = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var button = function (cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  var box = byId('account-list'), sheet = byId('account-sheet'), form = byId('account-form'), press = byId('account-press'), says = byId('account-says'), saved = byId('start-saved');
  if (!box || !facts) return;
  var KINDS = ['mail', 'calendar', 'drive'], KIND_WORD = { mail: 'mail', calendar: 'calendar', drive: 'files' };
  var CONNECTOR = { google: { mail: 'Gmail', calendar: 'Google Calendar', drive: 'Google Drive' }, microsoft: { mail: 'Microsoft 365', calendar: 'Microsoft 365', drive: 'Microsoft 365' } };
  var MICROSOFT = /^(outlook|hotmail|live|msn|passport)\./, OTHERS = { yahoo: 'Yahoo', ymail: 'Yahoo', aol: 'AOL', icloud: 'Apple', me: 'Apple', mac: 'Apple', proton: 'Proton', protonmail: 'Proton', gmx: 'GMX', web: 'WEB.DE', zoho: 'Zoho', fastmail: 'Fastmail', comcast: 'Xfinity', att: 'AT&T', verizon: 'Verizon' };
  var LATER = 'Your next daily briefing', now = null, kind = '', draft = false;
  var listed = function (words) { return words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1] : words[0] || ''; };
  var nameOf = function (kind, k) { return facts.what[kind][k].name; };
  var namesOf = function (kind, reads) { return listed(reads.map(function (k) { return nameOf(kind, k); })); };

  /** What was asked for and is not done yet, one for each account. */
  function asks(doc) {
    var last = {};
    ((doc || C.get('accounts')).asks || []).forEach(function (a) { if (a && a.id && a.email && facts.asked.indexOf(a.id) < 0) last[a.email] = a; });
    return Object.keys(last).map(function (k) { return last[k]; });
  }
  function change(ask, said) {
    saved.textContent = 'Saving…';
    return C.change('accounts', function (d) { return { asks: asks(d).filter(function (a) { return a.email !== ask.email; }).concat(ask.drop ? [] : [ask]), at: new Date().toISOString() }; }).then(function () {
      saved.textContent = C.state === 'here' ? 'Kept in this browser only. Your briefing cannot see it yet: see “Help”.' : said || 'Saved.'; return true;
    }, function () { saved.textContent = says.textContent = 'That could not be saved. Check your connection and try again.'; return false; });
  }
  var newId = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  var ask = function (a, more) { return Object.assign({ id: newId(), at: new Date().toISOString(), email: a.email, kind: a.kind, label: a.label || '', reads: a.reads }, more); };

  /** Every account as it is now, with what was asked for: { …, ask }. */
  function all() {
    var asked = asks(), out = facts.list.map(function (a) { return Object.assign({}, a, { ask: asked.filter(function (x) { return x.email === a.email; })[0] }); });
    asked.forEach(function (x) { if (!x.gone && !out.some(function (a) { return a.email === x.email; })) out.push({ email: x.email, kind: x.kind, label: x.label, reads: [], fresh: true, through: 'connection', ask: x }); });
    return out;
  }
  /** What will be read there once everything that was asked for is done. */
  var wanted = function (a) { return a.ask && !a.ask.open ? (a.ask.gone ? [] : a.ask.reads) : a.reads; };

  // ── the list ────────────────────────────────────────────────────────────────
  function draw() {
    box.textContent = '';
    all().forEach(function (a) {
      var li = el('li', 'account'), top = el('div', 'account-top'), x = a.ask, state = el('p', 'account-state'), dos = el('div', 'account-do'), reads = x && !x.gone && !x.open ? x.reads : a.reads;
      li.setAttribute('data-email', a.email);
      top.appendChild(el('h4', '', x && x.label || a.label || a.email)); if (a.main) top.appendChild(el('span', 'account-main', 'Main account'));
      li.appendChild(top);
      if ((x && x.label || a.label) && (x && x.label || a.label) !== a.email) li.appendChild(el('p', 'account-mail', a.email));
      var chips = el('ul', 'account-reads'); chips.setAttribute('aria-label', 'What is read there');
      (x && x.gone ? [] : x && x.open ? x.reads : reads).forEach(function (k) { chips.appendChild(el('li', '', nameOf(a.kind, k))); });
      if (chips.children.length) li.appendChild(chips); else if (!(x && x.gone)) li.appendChild(el('p', 'account-mail', a.shared ? 'Its calendar is shared with your main account.' : 'Nothing is read there.'));
      var say = function (text, mark) { state.textContent = text; if (mark) state.classList.add(mark); };
      var undo = function (label, said) { return button('link-btn', label, function () { change({ email: a.email, drop: true }, said); }); };
      var name = 'for ' + a.email, act = function (b) { b.setAttribute('aria-label', b.textContent + ' ' + name); dos.appendChild(b); };
      if (x && facts.refused[x.id]) { say('This could not be done. ' + facts.refused[x.id], 'wants'); act(undo('All right', 'Taken off the list.')); }
      else if (x && x.open) { say('Not finished yet. Claude still has to be let in.', 'wants'); act(button('kit-btn', 'Carry on', function () { showPress(x, a); })); act(undo(a.fresh ? 'Remove' : 'Undo', a.fresh ? 'Removed.' : 'It stays as it was.')); }
      else if (x && x.gone) { li.classList.add('leaving'); say(LATER + ' no longer reads it, and forgets its mail. Projects and bills you keep stay.', 'soon'); act(undo('Keep it', 'Kept.')); }
      else if (x) { say((facts.failed ? 'This could not be taken over yet, and is tried again. If it stays like this, open claude.ai/code, choose “daily-briefing” and write: “Take over the accounts from my page.” ' : '') + (a.fresh ? 'New. ' + LATER + ' reads it.' : 'Changed. It counts from your next daily briefing on.'), 'soon'); if (x.reads.some(function (k) { return a.reads.indexOf(k) < 0; })) act(button('link-btn', 'What to press', function () { showPress(x, a); })); act(undo(a.fresh ? 'Remove' : 'Undo', a.fresh ? 'Removed.' : 'It stays as it was.')); }
      else {
        var none = a.through === 'connection' && a.got ? a.reads.filter(function (k) { return a.got.indexOf(k) < 0; }) : [];
        if (a.through === 'helper') say(a.sentAt ? 'Its script last sent something ' + B.dayWords(Date.parse(a.sentAt)).toLowerCase() + ' at ' + B.timeWords(Date.parse(a.sentAt)) + '.' : 'Its script has not sent anything yet. Open claude.ai/code, choose “daily-briefing” and write: “' + a.email + ' does not arrive.”', a.sentAt ? 'fine' : 'wants');
        else if (none.length) { say(none.length === a.reads.length ? 'Nothing has come from it yet. If it is not simply quiet there, a press is missing.' : 'Nothing has come from ' + namesOf(a.kind, none) + ' there yet. If it is not simply quiet, a press is missing.', 'wants'); act(button('check', 'What to press', function () { showPress({ email: a.email, kind: a.kind, reads: none, again: true }, a); })); }
        else if (a.reads.length) say('Read for this briefing.', 'fine');
        act(button('link-btn', 'Change', function () { showForm(a); }));
        if (!a.main) act(button('link-btn', 'Remove', function () { change(ask(a, { gone: true, reads: [] }), LATER + ' no longer reads ' + a.email + '.'); }));
      }
      if (state.textContent) li.appendChild(state);
      if (dos.children.length) li.appendChild(dos);
      box.appendChild(li);
    });
    byId('account-here').hidden = C.state !== 'here';
  }

  // ── the form ────────────────────────────────────────────────────────────────
  var mail = byId('account-address'), label = byId('account-label'), ticks = byId('account-ticks'), also = byId('account-also');
  var tidy = function (s) { var m = String(s).match(/<([^<>]+)>\s*$/); return (m ? m[1] : String(s)).trim().replace(/^mailto:/i, '').toLowerCase(); };
  var isAddress = function (s) { return /^[^\s@"`'\\<>]+@[^\s@"`'\\<>]+\.[^\s@"`'\\<>]{2,}$/.test(s); };
  var domainOf = function (s) { return s.split('@')[1] || ''; };
  var microsoftNow = function () { return all().filter(function (a) { return a.kind === 'microsoft' && wanted(a).length; })[0]; };
  function open(part, title) { form.hidden = part !== form; press.hidden = part !== press; byId('account-name').textContent = title; says.textContent = ''; if (byId('toast')) byId('toast').classList.remove('is-on'); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
  function showForm(a) {
    // What was typed for a new one is still there after closing by mistake.
    var had = !a && draft && !now ? { kind: kind, reads: ticked() } : null;
    now = a || null; kind = a ? a.kind : had ? had.kind : '';
    if (!had) { form.reset(); mail.value = a ? a.email : ''; label.value = a ? a.label || '' : ''; }
    draft = !a;
    byId('account-address-part').hidden = !!a; byId('account-label-part').hidden = !a || !!a.main;
    byId('account-next').textContent = a ? 'Save' : 'Next';
    drawForm(a ? a.reads : had ? had.reads : []);
    open(form, a ? 'What is read in ' + (a.label || a.email) : 'Add an account');
    if (a) byId('account-name').focus({ preventScroll: true }); else mail.focus();
  }
  var ticked = function () { return KINDS.filter(function (k) { var i = byId('account-reads-' + k); return i && i.checked; }); };
  function pickKind(k) { if (kind !== k) { kind = k; drawForm(ticked()); } }
  function drawForm(reads) {
    var at = tidy(mail.value), known = !now && isAddress(at), d = domainOf(at);
    if (!now) kind = /^(gmail|googlemail)\.com$/.test(d) ? 'google' : MICROSOFT.test(d) ? 'microsoft' : known ? kind : '';
    byId('account-kinds').hidden = !!now || !known || /^(gmail|googlemail)\.com$/.test(d) || MICROSOFT.test(d) || !!elsewhere(d);
    [].forEach.call(form.querySelectorAll('[data-account-kind]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-account-kind') === kind)); });
    ticks.hidden = !kind || (!now && !known);
    var list = byId('account-tick-list'); list.textContent = '';
    if (kind) KINDS.forEach(function (k) {
      var w = facts.what[kind][k], row = el('label', 'account-tick'), i = el('input'), text = el('span'); i.type = 'checkbox'; i.id = 'account-reads-' + k; i.checked = reads.indexOf(k) >= 0;
      // What one more Google account has read is read in the main one too, so it cannot be off there.
      var by = now && now.main && kind === 'google' ? all().filter(function (a) { return !a.main && a.kind === 'google' && wanted(a).indexOf(k) >= 0; }) : [];
      if (by.length) { i.checked = true; i.disabled = true; }
      if (now && now.through === 'helper' && now.reads.indexOf(k) < 0) i.disabled = true;
      text.appendChild(el('b', '', w.name)); text.appendChild(el('span', 'small', w.reads));
      if (by.length) text.appendChild(el('span', 'small account-why', 'Stays on as long as it is read in ' + listed(by.map(function (a) { return a.label || a.email; })) + '.'));
      else if (i.disabled) text.appendChild(el('span', 'small account-why', 'This account sends its mail through a small script. To have this too, open claude.ai/code, choose “daily-briefing” and ask for it.'));
      row.appendChild(i); row.appendChild(text); list.appendChild(row);
    });
    byId('account-safe').textContent = kind ? 'Your briefing only reads there. It never sends, changes or deletes anything.' + (kind === 'microsoft' && !MICROSOFT.test(d) ? ' With a work or school account, your company’s Microsoft administrator may have to allow Claude first.' : '') : '';
    tell();
  }
  function elsewhere(d) { var w = d.split('.')[0]; return Object.prototype.hasOwnProperty.call(OTHERS, w) && !(w === 'web' && d !== 'web.de') && !(/^(me|mac)$/.test(w) && !/^(me|mac)\.com$/.test(d)) ? OTHERS[w] : ''; }
  /** What a tick here switches on somewhere else. */
  function tell() {
    var main = facts.list.filter(function (a) { return a.main; })[0], more = [];
    if (kind === 'google' && main && main.kind === 'google' && !(now && now.main)) { var on = wanted(all().filter(function (a) { return a.main; })[0]); more = ticked().filter(function (k) { return on.indexOf(k) < 0; }); }
    also.hidden = !more.length;
    also.textContent = more.length ? namesOf('google', more) + (more.length > 1 ? ' are' : ' is') + ' off for ' + main.email + ', your main account. ' + (more.length > 1 ? 'They are' : 'It is') + ' switched on there too.' : '';
  }
  mail.addEventListener('input', function () { says.textContent = ''; drawForm(ticked()); });
  ticks.addEventListener('change', function () { var was = also.hidden; says.textContent = ''; tell(); if (was && !also.hidden) also.scrollIntoView({ block: 'nearest' }); });
  [].forEach.call(form.querySelectorAll('[data-account-kind]'), function (b) { b.addEventListener('click', function () { says.textContent = ''; pickKind(b.getAttribute('data-account-kind')); }); });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var at = tidy(mail.value), reads = ticked(), no = function (text, field) { says.textContent = text; if (field) field.focus(); }, other = elsewhere(domainOf(at));
    if (!now) {
      if (!isAddress(at)) return no('Write the whole address, like maria@gmail.com.', mail);
      var there = all().filter(function (a) { return a.email === at; })[0];
      if (there && !(there.ask && there.ask.gone)) return no('This one is in your list already. Close this and press “' + (there.ask && there.ask.open ? 'Carry on' : 'Change') + '” beside it.');
      if (other) return no('Claude cannot connect ' + other + ' mail. It works with Google and Microsoft accounts.', mail);
      if (!kind) return no('Is it a Google or a Microsoft account?', form.querySelector('[data-account-kind]'));
      if (kind === 'microsoft' && microsoftNow()) return no('Claude can hold one Microsoft account, and you have ' + microsoftNow().email + '. Remove that one first if you want this one instead.');
    }
    if (!reads.length && !(now && now.main && all().some(function (a) { return !a.main && wanted(a).length; })) && !(now && now.main && facts.texts)) return no(now && !now.main ? 'Tick at least one, or close this and press “Remove”.' : 'Tick at least one.');
    var name = now ? label.value.replace(/'/g, '’').replace(/\s+/g, ' ').trim() : '';
    if (name && name !== (now.label || '') && !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&’-]{0,23}$/u.test(name)) return no('The name can hold up to 24 letters and numbers.', label);
    var a = now || { email: at, kind: kind, reads: [] }, fresh = reads.filter(function (k) { return a.reads.indexOf(k) < 0; });
    if (now && !fresh.length && reads.length === a.reads.length && name === (a.label || '')) { sheet.close(); return; }
    var next = ask({ email: a.email, kind: a.kind, label: now && !now.main ? name || a.label : '', reads: reads });
    if (!fresh.length) { change(next, 'Saved. It counts from your next daily briefing on.').then(function (ok) { if (ok) sheet.close(); }); return; }
    next.open = true;
    byId('account-next').disabled = true;
    change(next, 'Not finished yet.').then(function (ok) { byId('account-next').disabled = false; draft = draft && !ok; if (ok) showPress(next, a, fresh); });
  });

  // ── what only they can press ────────────────────────────────────────────────
  var row = function (x, on, hit) { return Object.assign({ t: 'row', x: x, b: on ? 'Connected' : 'Connect' }, on ? { c: 'g-done' } : {}, hit ? { hit: 1 } : {}); };
  function connecting(a, names, used) {
    var at = 'claude.ai/customize/connectors', out = [];
    if (a.kind === 'microsoft') {
      out.push({ at: at, say: 'Press **Open Claude’s connections** below. Then press **Connect** beside **Microsoft 365**. It covers Outlook and OneDrive.', body: [{ t: 'h', x: 'Connectors' }, row('Microsoft 365', false, true)] },
        { at: 'login.microsoftonline.com', say: 'Sign in as **' + a.email + '** and press **Accept**.', body: [{ t: 'h', x: 'Permissions requested' }, { t: 'p', x: 'Claude would like to use your mail, calendar and files' }, { t: 'btn', x: 'Accept', c: 'blue', hit: 1 }] });
      if (!MICROSOFT.test(domainOf(a.email))) out.push({ at: 'login.microsoftonline.com', say: 'It says **Need admin approval**? Then your company decides, and its Microsoft administrator has to allow Claude first.', body: [{ t: 'h', x: 'Need admin approval' }, { t: 'p', x: 'Only with some work and school accounts' }] });
      return out;
    }
    names.forEach(function (x, i) {
      var more = used.indexOf(x) >= 0 && !a.main, first = (facts.list.filter(function (y) { return y.main; })[0] || {}).email;
      if (more) out.push({ at: at, say: (i ? 'Now the same for **' + x + '**: press it' : 'Press **Open Claude’s connections** below. Then press **' + x + '**') + '. Not **Disconnect**, just the name.', body: [{ t: 'h', x: 'Connectors' }].concat(names.slice(Math.max(0, i - 1), Math.max(0, i - 1) + 3).map(function (n) { return n === x ? { t: 'row', x: n, hit: 1 } : { t: 'row', x: n }; })) },
        { at: at, say: 'Press **Add another account**.', body: [{ t: 'h', x: x }, { t: 'row', x: first || 'you@gmail.com', b: 'Connected', c: 'g-done' }, { t: 'btn', x: 'Add another account', hit: 1 }] });
      else out.push({ at: at, say: (i ? 'Now' : 'Press **Open Claude’s connections** below. Then') + ' press **Connect** beside **' + x + '**. ' + (a.main ? 'It isn’t in the list? Press the **+** beside Connectors and search for it.' : 'It says **Connected** already? Then press its name and **Add another account**.'), body: [{ t: 'h', x: 'Connectors' }].concat(names.slice(Math.max(0, i - 1), Math.max(0, i - 1) + 3).map(function (n) { return row(n, names.indexOf(n) < i, n === x); })) });
      if (!i) out.push({ at: 'accounts.google.com', say: 'Choose **' + a.email + '**. It isn’t there? Press **Use another account** and sign in with it.', body: [{ t: 'h', x: 'Choose an account' }, { t: 'row', x: a.email, hit: 1 }, { t: 'row', x: 'Use another account' }] },
        { at: 'accounts.google.com', say: 'If there are boxes, tick them all. Google lists more than reading here. Your briefing only reads.', body: [{ t: 'h', x: 'Claude wants access' }, { t: 'tick', x: 'Select all', hit: 1 }, { t: 'btn', x: 'Continue', c: 'blue' }] },
        { at: 'accounts.google.com', say: 'Press **Continue**. It may say **Allow**.', body: [{ t: 'h', x: 'Claude wants access' }, { t: 'tick', x: 'Select all', on: 1 }, { t: 'btn', x: 'Continue', c: 'blue', hit: 1 }] });
    });
    return out;
  }
  function using(names) {
    var at = 'claude.ai/code/routines';
    return [
      { at: at, say: 'Press **Open your scheduled task** below. Then press **Daily briefing**.', body: [{ t: 'h', x: 'Scheduled tasks' }, { t: 'row', x: 'Daily briefing', hit: 1 }] },
      { at: at, say: 'Open the menu beside the name and press **Edit**.', body: [{ t: 'h', x: 'Daily briefing' }, { t: 'btn', x: 'Edit', hit: 1 }, { t: 'btn', x: 'Run now' }] },
      { at: at, say: 'Find **Connectors**. It may be under **Advanced settings**. Add **' + listed(names) + '** there, if it is missing.', body: [{ t: 'h', x: 'Connectors' }].concat(names.slice(0, 3).map(function (n, i) { return i ? { t: 'tick', x: n } : { t: 'tick', x: n, hit: 1 }; })) },
      { at: at, say: 'Press **Save changes**, and come back here.', body: names.slice(0, 2).map(function (n) { return { t: 'tick', x: n, on: 1 }; }).concat([{ t: 'btn', x: 'Save changes', c: 'dark', hit: 1 }]) }
    ];
  }
  var showing = null;
  function showPress(x, a, kinds) {
    var had = a && a.reads || [], reads = kinds || x.reads.filter(function (k) { return x.again || had.indexOf(k) < 0; });
    if (!reads.length) reads = x.reads.length ? x.reads : ['mail'];
    var names = []; reads.forEach(function (k) { var n = CONNECTOR[x.kind][k]; if (names.indexOf(n) < 0) names.push(n); });
    // What the morning run has already: every connection that something came through.
    var used = []; facts.list.forEach(function (y) { if (y.through === 'connection') y.reads.forEach(function (k) { if (!y.got || y.got.indexOf(k) >= 0) used.push(CONNECTOR[y.kind][k]); }); });
    var missing = names.filter(function (n) { return used.indexOf(n) < 0; });
    showing = { ask: x, again: x.again };
    var who = { email: x.email, kind: x.kind, main: !!(a && a.main) };
    byId('account-press-first').replaceChildren(window.makeGuide(connecting(who, names, used), { buttons: link('https://claude.ai/customize/connectors', 'Open Claude’s connections') }));
    byId('account-press-second').hidden = !missing.length;
    byId('account-press-guide').replaceChildren.apply(byId('account-press-guide'), missing.length ? [window.makeGuide(using(missing), { buttons: link('https://claude.ai/code/routines', 'Open your scheduled task') })] : []);
    byId('account-press-why').textContent = (x.kind === 'microsoft' ? 'Microsoft' : 'Google') + ' asks you, so nobody can do this for you. It takes about a minute.' + (missing.length ? ' There are two parts.' : '');
    byId('account-press-one').hidden = !missing.length;
    byId('account-press-two-why').textContent = 'Your briefing has not used ' + listed(missing) + ' before. This lets the morning run use it. You do it once.';
    byId('account-no').hidden = x.kind === 'microsoft' || who.main;
    byId('account-words').textContent = 'Add ' + x.email + ' to my briefing. I don’t see “Add another account” in Claude.';
    byId('account-no').open = false;
    byId('account-done').textContent = 'I’ve done it';
    byId('account-later').textContent = x.open ? 'Later' : 'Close';
    open(press, 'Let Claude read ' + x.email);
    byId('account-name').focus({ preventScroll: true });
  }
  function link(href, text) { var a = el('a', 'kit-btn account-go', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; var p = el('p', 'account-go-p'); p.appendChild(a); return p; }
  byId('account-done').addEventListener('click', function () {
    var x = showing.ask;
    if (!x.open) { sheet.close(); saved.textContent = x.again ? 'Good. Your next daily briefing tries it again.' : 'Good.'; return; }
    var next = Object.assign({}, x, { id: newId() }); delete next.open;
    change(next, 'Added. ' + LATER + ' reads ' + x.email + '.').then(function (ok) { if (ok) { sheet.close(); B.say(LATER + ' reads ' + x.email + '.'); } });
  });
  byId('account-later').addEventListener('click', function () { sheet.close(); if (showing.ask.open) saved.textContent = 'Kept. Press “Carry on” when you have a minute.'; });
  byId('account-copy').addEventListener('click', function () {
    var b = this, text = byId('account-words').textContent, done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copy this'; }, 2500); };
    navigator.clipboard.writeText(text).then(function () { done('Copied'); }, function () { var r = document.createRange(); r.selectNodeContents(byId('account-words')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); done('Marked. Now copy it'); });
  });
  [].forEach.call(sheet.querySelectorAll('[data-account-close]'), function (b) { b.addEventListener('click', function () { draft = false; sheet.close(); }); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet && press.hidden) sheet.close(); });
  sheet.addEventListener('close', function () { byId('account-press-first').textContent = ''; byId('account-press-guide').textContent = ''; });
  byId('account-new').addEventListener('click', function () { showForm(null); });
  C.watch(draw);
})();
