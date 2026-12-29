// The page for bills and subscriptions at #bills: what is to be paid, what is worth a look, and
// every one of them with the way to its own account page. It pays nothing and cancels nothing: it
// opens the company's page. What is changed here is kept like the tasks, and the next briefing
// takes it into its memory (bills.mjs). Until then it lies over what that briefing gave.
//
// Nothing is read for it before {{NAME}} switches it on, here or under Settings.
//
// A bill that never comes by email is the hard case. So each one says how it is known, a bill that
// should have come and did not is named ("quiet"), and "Is one missing?" gives four ways to mend it.
// Whatever the mail does not say is asked here and never assumed.
(function () {
  'use strict';
  var B = window.briefing, byId = function (id) { return document.getElementById(id); };
  var page = byId('bills-page');
  if (!page) return;
  var given = JSON.parse(byId('bills-data').textContent), KEPT = 'briefing.bills.v1', today = document.body.getAttribute('data-date'), C = B.choices;
  var DAY = 86400000, SOON = 14, FIRST = 3, ROWS = 8, sheet = byId('bill-sheet'), form = byId('bill-form'), ways = byId('bill-ways'), paper = byId('bill-paper'), editing = '', about = '', opened = {}, group = '', allLooks = false, year = '', allYear = false;
  var EVERY = { week: ['a week', 52 / 12], month: ['a month', 1], quarter: ['every 3 months', 1 / 3], half: ['every 6 months', 1 / 6], year: ['a year', 1 / 12], once: ['once', 0] }, UNKNOWN = ['how often?', 0];
  var VIA = { email: 'From your email', alert: 'From your bank’s alerts', receipt: 'From an Apple receipt', hand: 'You added it', paper: 'From your photo', statement: 'From your statement' };
  var ASSUMED = 'As you typed it';

  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var add = function (to) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) to.appendChild(arguments[i]); return to; };
  function kept() { try { return JSON.parse(B.shelf.getItem(KEPT)) || {}; } catch (e) { return {}; } }
  function button(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function link(cls, text, url) { var a = el('a', cls, text); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; }
  function icon(kind) { return byId('icons').content.querySelector('[data-icon="' + kind + '"]').firstElementChild.cloneNode(true); }

  // ── days and money ──────────────────────────────────────────────────────────
  function plus(date, n) { return new Date(Date.parse(date + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10); }
  function daysTo(date) { return Math.round((Date.parse(date) - Date.parse(today)) / DAY); }
  function dayName(date, long) {
    var o = { timeZone: 'UTC', month: 'short', day: 'numeric' };
    if (long) o.weekday = 'short';
    if (Math.abs(daysTo(date)) > 300) o.year = 'numeric';
    return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', o);
  }
  function inWords(date) { var n = daysTo(date); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? -n + ' days ago' : n <= 60 ? 'in ' + n + ' days' : 'on ' + dayName(date); }
  /** The same day one round later. The 31st is the last day of a shorter month. */
  function round(date, every, first) {
    if (every === 'week') return plus(date, 7);
    var d = new Date(date + 'T12:00:00Z'), day = +(first || date).slice(8), m = { month: 1, quarter: 3, half: 6, year: 12 }[every] || 1;
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m);
    d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    return d.toISOString().slice(0, 10);
  }
  function per(b) { return EVERY[b.every] || UNKNOWN; }
  function money(n, cur) { return (cur || '$') + Number(n).toLocaleString('en-US', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}); }
  function whole(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  /** What counts in the sums: not the card's own bill, which would count things twice, and only dollars. */
  function counts(b) { return b.amount != null && !b.apart && !(b.cur && b.cur !== '$'); }
  function monthly(b) { return counts(b) ? b.amount * per(b)[1] : 0; }
  function sum(list, f) { return list.reduce(function (n, b) { return n + (f ? f(b) : counts(b) ? b.amount : 0); }, 0); }
  function cost(b) { return b.amount == null ? 'Amount not known' : (b.varies ? 'about ' : '') + money(b.amount, b.cur); }

  // ── switched on or not ──────────────────────────────────────────────────────
  function choice() { return (C && C.get('bills')) || {}; }
  function isOn() { var c = choice(); return typeof c.on === 'boolean' ? c.on : !!given.on; }
  function turn(on, hide, words) {
    C.change('bills', function () { return { on: on, hide: !!hide, at: new Date().toISOString() }; }).then(function () {
      if (words) B.say(words);
    }, function () { B.say('That could not be saved. Check your connection and try again.'); });
  }

  // ── what is known, with what was changed here ───────────────────────────────
  /** What was changed here and the briefing does not know yet. */
  function changed(id, on) { var mine = kept()[id]; return mine && (mine.on || 0) > (on || 0) ? mine : null; }
  function all() {
    var mine = kept(), read = given.read.map(function (r) { return r.id; }), at = {};
    var out = given.list.map(function (b) {
      at[b.id] = 1;
      var m = changed(b.id, b.on), x = Object.assign({}, b, m);
      // What it asked is answered.
      if (m && m.typed) x.notes = b.notes.filter(function (n) { return n.kind !== 'photo' && !((n.kind === 'every' || n.kind === 'pays') && m[n.kind]); });
      if (m && m.paid) x.past = b.past.concat(m.paid.filter(function (p) { return p.a != null; }).map(function (p) { return [p.on, p.a, 'You said so']; }));
      return x;
    });
    Object.keys(mine).forEach(function (id) {
      var m = mine[id];
      if (id === '*' || at[id] || given.became[id] || read.indexOf(id) >= 0 || !m.name || !m.typed) return;
      out.push(Object.assign({ id: id, notes: ['every', 'pays'].filter(function (k) { return !m[k]; }).map(function (k) { return { kind: k, key: k }; }), via: (m.files || []).length ? 'paper' : 'hand' }, m, { past: (m.paid || []).filter(function (p) { return p.a != null; }).map(function (p) { return [p.on, p.a, 'You said so']; }) }));
    });
    return out;
  }
  /** Photos that the next briefing reads, and those it could not. */
  function waiting() {
    var mine = kept(), known = {}, read = given.read.map(function (r) { return r.id; });
    var out = given.papers.map(function (p) { known[p.id] = 1; return Object.assign({}, p, changed(p.id, p.on)); });
    Object.keys(mine).forEach(function (id) { if (id !== '*' && !known[id] && mine[id].paper && !given.became[id] && read.indexOf(id) < 0 && !given.list.some(function (b) { return b.id === id; })) out.push(Object.assign({ id: id, what: mine[id].paper }, mine[id])); });
    return out.filter(function (p) { return p.state !== 'no' && !p.typed && (p.files || []).length; });
  }
  function change(id, what, words) {
    var before = kept(), after = kept(), b = given.list.concat(given.papers).filter(function (x) { return x.id === id; })[0], was = after[id];
    // The briefing has taken in what was said before: only what is new is said again.
    if (was && b && (was.on || 0) <= (b.on || 0)) was = null;
    after[id] = Object.assign({}, was, what, { on: Math.max(Date.now(), (after[id] || {}).on + 1 || 0) });
    B.shelf.setItem(KEPT, JSON.stringify(after)); draw();
    if (words) B.say(words, 'Undo', function () {
      var now = kept();
      if (before[id]) now[id] = before[id]; else delete now[id];
      B.shelf.setItem(KEPT, JSON.stringify(now));
      if (what.task) B.dropTask(what.task);
      draw();
    });
  }
  function live(list) { return list.filter(function (b) { return ['ended', 'no', 'ask'].indexOf(b.state || '') < 0; }); }
  function byNext(a, b) { return (a.next || '9999').localeCompare(b.next || '9999') || a.name.localeCompare(b.name); }
  /** Its own to pay, and really due: a day that is only reckoned from earlier ones is not in here. */
  function toPay(list) { return live(list).filter(function (b) { return b.pays === 'me' && b.next && !b.est && daysTo(b.next) <= SOON; }).sort(byNext); }
  /** Whether it was said before that this very thing is fine. */
  function silenced(b, n) { return (b.seen || []).concat((changed(b.id, b.on) || {}).seen || []).indexOf(n.key || n.kind) >= 0; }
  function quiet(b, n) { return { seen: ((changed(b.id, b.on) || {}).seen || []).concat([n.key || n.kind]) }; }

  // ── one of them ─────────────────────────────────────────────────────────────
  function goTo(b, cls) {
    if (!b.url) return button(cls, 'Add its page', function () { edit(b); form.elements.url.focus(); });
    var a = link(cls, b.kind === 'sub' ? 'Manage' : 'Open account', b.url);
    a.setAttribute('aria-label', (b.kind === 'sub' ? 'Manage ' : 'Open the account of ') + b.name);
    a.appendChild(icon('app'));
    return a;
  }
  function paid(b) {
    var once = b.every === 'once', next = once || !b.every ? '' : round(b.next, b.every, b.day), said = ((changed(b.id, b.on) || {}).paid || []).concat([{ due: b.next, on: today, a: b.amount == null ? null : b.amount }]);
    change(b.id, Object.assign({ paid: said, paidOn: today, next: next, est: b.via === 'email' }, once ? { state: 'ended', endedOn: today, done: true } : {}), b.name + ' is paid.' + (!next ? '' : ' Next one: ' + dayName(next) + '.'));
  }
  function wantOut(b) {
    var by = b.next && daysTo(b.next) > 1 ? plus(b.next, -1) : today, id = 'own-bill' + b.id.replace(/[^a-z0-9]/g, '');
    B.addTask(id, { text: 'Cancel ' + b.name, due: by, note: b.url ? 'Cancel it here: ' + b.url : '' });
    change(b.id, { state: 'out', task: id }, 'On your tasks: Cancel ' + b.name + ' by ' + dayName(by) + '.');
  }
  function remind(b) {
    var by = daysTo(b.next) > 7 ? plus(b.next, -7) : today, id = 'own-keep' + b.id.replace(/[^a-z0-9]/g, '');
    B.addTask(id, { text: b.name + ' renews ' + dayName(b.next) + ': keep it?', due: by, note: b.url || '' });
    change(b.id, { reminded: b.next, task: id }, 'On your tasks for ' + dayName(by) + '.');
  }
  /** The form for a new event, filled in. It is in the calendar once Save is pressed there. */
  function toCalendar(b) {
    var often = { week: 'week', month: 'month', quarter: 'quarter', half: 'half', year: 'year' }[b.every] || '';
    B.newEvent({ title: b.pays === 'me' ? 'Pay ' + b.name : b.name + (b.kind === 'sub' ? ' renews' : ' comes off'), allDay: true, from: b.next, to: b.next, repeat: often, notes: cost(b) + (b.url ? '\n' + b.url : '') });
  }
  function badge(b) {
    if (b.state === 'out') return ['gold-tag', 'To cancel by ' + dayName(b.next && daysTo(b.next) > 1 ? plus(b.next, -1) : today)];
    if (b.pays === 'me' && b.next && !b.est && daysTo(b.next) < 0) return ['gold-tag', 'Was due'];
    if (b.pays === 'me' && b.next && !b.est && daysTo(b.next) <= SOON) return ['gold-tag', 'You pay'];
    if (b.paidOn && daysTo(b.paidOn) > -8) return ['turn', 'Paid ' + dayName(b.paidOn)];
    return null;
  }
  function row(b) {
    var li = el('li', 'bill' + (opened[b.id] ? ' open' : '')); li.id = 'bill-' + b.id; li.setAttribute('data-group', b.group);
    var line = el('div', 'bill-line'), h = el('h4'), t = button('toggle', b.name, function () { opened[b.id] = !opened[b.id]; draw(); byId('bill-' + b.id).querySelector('.toggle').focus({ preventScroll: true }); });
    t.setAttribute('aria-expanded', String(!!opened[b.id]));
    var name = add(el('div', 'bill-name'), add(h, t)), mark = badge(b);
    name.appendChild(el('span', 'small', b.group + ' · ' + (VIA[b.via] || VIA.email)));
    var amount = add(el('div', 'bill-cost'), el('b', '', cost(b)), el('span', 'small', b.apart || (b.cur && b.cur !== '$') ? 'not in the totals' : per(b)[0]));
    var next = el('div', 'bill-next');
    if (mark) next.appendChild(el('span', mark[0], mark[1]));
    if (b.next && b.state !== 'out') next.appendChild(el('span', '', (b.est ? 'Around ' : b.pays === 'me' ? 'By ' : b.every === 'year' ? 'Renews ' : 'Next ') + dayName(b.next)));
    if (!b.next) next.appendChild(el('span', '', 'No date yet'));
    if (b.pays === 'auto') next.appendChild(el('span', 'small', 'By itself'));
    add(line, name, amount, next, add(el('div', 'bill-go'), goTo(b, 'check')));
    line.insertAdjacentHTML('beforeend', '<svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
    li.appendChild(line);
    if (opened[b.id]) li.appendChild(inside(b));
    return li;
  }
  function fact(label, value) { return add(el('div', 'field'), el('span', '', label), add(el('div'), typeof value === 'string' ? el('p', '', value) : value)); }
  /** Its photo or PDF, to look at. page.js opens a photo in place. */
  function photosOf(files) {
    var box = el('div', 'open-links');
    (files || []).forEach(function (f, i) {
      var at = '/_blob/' + f.id, words = files.length > 1 ? 'Look at page ' + (i + 1) : /^image\//.test(f.type) ? 'Look at the photo' : 'Open ' + (f.name || 'the file');
      var x = /^image\//.test(f.type) ? button('open-link', '', function () {}) : link('open-link', '', at);
      if (/^image\//.test(f.type)) x.setAttribute('data-file', at);
      box.appendChild(add(x, icon('file'), el('span', '', words)));
    });
    return box;
  }
  function inside(b) {
    var box = el('div', 'bill-inside'), left = el('div', 'fields'), right = el('div'), tools = el('div', 'bill-tools');
    if (b.apart) left.appendChild(fact('Why apart', 'What you bought with this card is listed by itself, so the card’s bill would count it twice.'));
    if (b.cur && b.cur !== '$') left.appendChild(fact('Why apart', 'The sums on this page are in dollars, and this one is not.'));
    if (counts(b) && per(b)[1] && b.every !== 'year') left.appendChild(fact('In a year', (b.varies ? 'About ' : '') + whole(monthly(b) * 12)));
    left.appendChild(fact('Paid', b.pays === 'me' ? 'You pay it yourself' : b.pays === 'auto' ? 'By itself' + (b.card ? ', from ' + b.card : '') : 'Not known yet'));
    left.appendChild(fact('Known from', { email: 'The emails ' + b.name + ' sends you', alert: 'Your bank’s email about each charge. ' + b.name + ' itself sends you no bills', receipt: 'Apple’s receipts. One receipt can hold several apps', hand: 'You added it. Your briefing reminds you, and cannot see whether it was paid', paper: 'The photo you added. Your briefing cannot see whether it was paid', statement: 'The statement you added. New charges show up here only from email or another statement' }[b.via] || 'Your email'));
    if (b.est && b.next) left.appendChild(fact('Next time', 'Around ' + dayName(b.next) + ', going by the earlier ones'));
    if ((b.files || []).length) left.appendChild(fact('The bill itself', photosOf(b.files)));
    if (b.past.length) {
      right.appendChild(el('h5', '', 'What it cost'));
      var ul = el('ul', 'bill-past');
      b.past.slice(-6).reverse().forEach(function (p, i, l) {
        var older = l[i + 1], up = older && p[1] !== older[1] && !b.varies;
        ul.appendChild(add(el('li'), el('span', '', dayName(p[0])), el('b', '', money(p[1], b.cur)), el('span', 'small', (up ? (p[1] > older[1] ? 'up ' : 'down ') + money(Math.abs(Math.round((p[1] - older[1]) * 100) / 100), b.cur) + ' · ' : '') + (p[2] || 'Email'))));
      });
      right.appendChild(ul);
    }
    if (b.kind === 'sub') {
      if (b.state === 'out') tools.appendChild(button('check', 'It is cancelled', function () { B.dropTask(b.task); change(b.id, { state: 'ended', endedOn: today }, b.name + ' is under “Ended” now. You hear about it if they charge you again.'); }));
      tools.appendChild(b.state === 'out' ? button('link-btn', 'Keep it after all', function () { B.dropTask(b.task); change(b.id, { state: '', task: '' }, 'You keep ' + b.name + '.'); }) : button('check', 'I want to cancel this', function () { wantOut(b); }));
      if (b.state !== 'out' && b.next && b.reminded !== b.next) tools.appendChild(button('link-btn', 'Remind me before it renews', function () { remind(b); }));
    } else {
      if (b.pays === 'me' && b.next) tools.appendChild(button('check', 'I’ve paid it', function () { paid(b); }));
      tools.appendChild(button('link-btn', 'It has ended', function () { change(b.id, { state: 'ended', endedOn: today }, b.name + ' is under “Ended” now.'); }));
    }
    if (B.newEvent && b.next && b.state !== 'out') tools.appendChild(button('link-btn', 'Put it in my calendar', function () { toCalendar(b); }));
    tools.appendChild(button('link-btn', 'Change', function () { edit(b); }));
    tools.appendChild(button('link-btn', b.kind === 'sub' ? 'Not a subscription' : 'Not a bill', function () { change(b.id, { state: 'no' }, b.name + ' is off this page. It will not come back.'); }));
    return add(box, left, right, tools);
  }

  // ── what needs something ────────────────────────────────────────────────────
  function card(tag, title, words, tools, gold) {
    var li = el('li', 'look');
    tools = tools.filter(Boolean);
    add(li, add(el('p'), el('span', gold ? 'gold-tag' : 'turn', tag)), el('h4', '', title), el('p', '', words), tools.length && add.apply(null, [el('div', 'look-do')].concat(tools)));
    return li;
  }
  function payCard(b) {
    var n = daysTo(b.next), tools = [];
    if (b.varies && b.via === 'hand' && b.asked !== b.next) {
      var ask = el('form', 'how-much'), box = el('input'), was = b.amount;
      box.type = 'text'; box.inputMode = 'decimal'; box.setAttribute('aria-label', 'This time, in dollars'); box.placeholder = '$';
      ask.addEventListener('submit', function (e) { e.preventDefault(); var v = amountIn(box.value); if (v == null) { box.focus(); return; } change(b.id, { amount: v, asked: b.next }, b.name + ': ' + money(v) + ' this time.'); });
      var ok = el('button', 'kit-btn', 'Save'); add(ask, box, ok);
      tools = [ask, was != null && button('link-btn', 'Same as last time, ' + money(was), function () { change(b.id, { amount: was, asked: b.next }, b.name + ': ' + money(was) + ' again.'); })];
      return card('How much is it?', b.name, 'Due ' + dayName(b.next, 1) + '. The amount changes, and they send you no email, so only you can see it.', tools, true);
    }
    if (b.url) tools.push(link('kit-btn', 'Open ' + b.name, b.url));
    tools.push(button(b.url ? 'check' : 'kit-btn', 'I’ve paid it', function () { paid(b); }));
    if ((b.files || []).length) tools.push(photosOf(b.files));
    return card(n < 0 ? 'Was due ' + dayName(b.next) : n < 2 ? 'Due ' + inWords(b.next) : 'By ' + dayName(b.next, 1), b.name + ', ' + cost(b), n < 0 ? 'Nothing shows that it was paid.' : b.via === 'email' ? 'You pay this yourself. The bill came by email.' : 'You pay this yourself' + (n > 1 ? ', ' + inWords(b.next) : '') + '.', tools, true);
  }
  function byMail(b) { return ['hand', 'paper', 'statement'].indexOf(b.via) < 0; }
  /** One press each, for what only {{NAME}} can say. */
  function choose(list) { return add.apply(null, [el('div', 'pick')].concat(list.map(function (x) { return button('', x[0], x[1]); }))); }
  function oftenChoice(b, n, more) {
    return choose([['month', 'Every month'], ['quarter', 'Every 3 months'], ['half', 'Every 6 months'], ['year', 'Every year'], ['once', 'Just this once']].map(function (o) {
      return [o[1], function () {
        var last = b.next || (b.past.length ? b.past[b.past.length - 1][0] : ''), next = last;
        if (o[0] === 'once') next = b.pays === 'me' ? b.next : ''; else for (var i = 0; next && next < today && i < 400; i++) next = round(next, o[0], last);
        change(b.id, Object.assign(quiet(b, n), { say_every: o[0], every: o[0], next: next }, more, more && o[0] === 'once' ? { state: 'no' } : {}), b.name + ': ' + (o[0] === 'once' ? 'just once' : per({ every: o[0] })[0]) + '.');
      }];
    }));
  }
  function lookCards(list) {
    var out = [];
    list.forEach(function (b) {
      if (['ended', 'no', 'out'].indexOf(b.state || '') >= 0) return;
      var asked = false;
      (b.notes || []).forEach(function (n) {
        if (silenced(b, n) || (n.kind !== 'statement' && b.state === 'ask') || (n.kind === 'statement' && b.state !== 'ask')) return;
        var fine = function (words) { return button('link-btn', words, function () { change(b.id, quiet(b, n), 'Noted.'); }); };
        var out_ = button('check', 'I want to cancel this', function () { wantOut(b); }), open = b.url && link('check', 'Open ' + b.name, b.url);
        var ended = function (words, on) { return button('check', words, function () { change(b.id, { state: 'ended', endedOn: on }, b.name + ' is under “Ended” now.'); }); };
        if (n.kind === 'photo') out.push([0, card('Read from your photo', b.name + ', ' + cost(b), (b.next ? 'To be paid by ' + dayName(b.next, 1) + '. ' : 'It names no day to pay by. ') + 'Is this right?', [button('kit-btn', 'Yes, that’s right', function () { change(b.id, Object.assign(quiet(b, n), { fine: 1 }), 'Noted.'); }), button('check', 'Correct it', function () { edit(b); }), photosOf(b.files)])]);
        if (n.kind === 'failed') out.push([0, card('A payment failed', b.name, 'They could not take the money on ' + dayName(n.on) + '. See on their page whether the card is still right.', [open, fine('It’s settled')])]);
        if (n.kind === 'again') out.push([0, card('Charged after it ended', b.name, 'You had ended this. On ' + dayName(n.on) + ' they charged ' + (n.amount == null ? 'you' : money(n.amount, b.cur)) + ' again.', [open, fine('I still have it')])]);
        if (n.kind === 'statement') out.push([0.5, card('Found on your statement', b.name + (n.amount == null ? '' : ', ' + money(n.amount, b.cur)), 'Charged ' + dayName(n.on) + '. How often does it come? Until you say, it is not counted.', [oftenChoice(b, n, { state: '' })])]);
        if (n.kind === 'every' && !asked) { asked = true; out.push([0.6, card('How often does it come?', b.name + (b.amount == null ? '' : ', ' + cost(b)), (byMail(b) ? 'The emails don’t say, so it' : 'It') + ' is not in the monthly sum yet.', [oftenChoice(b, n)])]); }
        if (n.kind === 'pays' && !asked) { asked = true; out.push([0.6, card('Who pays it?', b.name + (b.amount == null ? '' : ', ' + cost(b)), byMail(b) ? 'The emails don’t say whether it comes off by itself.' : 'You are reminded only of what you pay yourself.', [choose([['It comes off by itself', 'auto'], ['I pay it myself', 'me']].map(function (o) { return [o[0], function () { change(b.id, Object.assign(quiet(b, n), { say_pays: o[1], pays: o[1] }), 'Noted: ' + b.name + '.'); }]; }))])]); }
        if (n.kind === 'quiet') out.push([1, card('No bill came', b.name, 'It usually comes around the ' + n.usual + '. The last one was ' + dayName(n.last) + (n.amount == null ? '' : ', ' + money(n.amount, b.cur)) + '. It may be waiting in their app.', [open, button('link-btn', 'Make it show up by itself', function () { showWays(b); }), fine('It’s fine')])]);
        if (n.kind === 'gone') out.push([1.5, card('Has it ended?', b.name, 'The last sign of it was ' + dayName(n.last) + (n.amount == null ? '' : ', ' + money(n.amount, b.cur)) + '. Nothing has come since.', [ended('Yes, it has ended', n.last), fine('I still have it')])]);
        if (n.kind === 'trial') out.push([1.6, card('Free until ' + dayName(n.ends), b.name, 'After that it costs ' + (b.amount == null ? 'something: the email does not say how much' : money(b.amount, b.cur) + (b.every ? ' ' + per(b)[0] : '')) + '. To pay nothing, cancel by ' + dayName(plus(n.ends, -1)) + '.', [out_, fine('Keep it')])]);
        if (n.kind === 'up') out.push([2, card('Price went up', b.name, 'From ' + money(n.was, b.cur) + ' to ' + money(n.to, b.cur) + (b.every ? ' ' + per(b)[0] : '') + ', since ' + dayName(n.since) + '.' + (per(b)[1] ? ' That is ' + money(Math.round((n.to - n.was) * per(b)[1] * 1200) / 100, b.cur) + ' more in a year.' : ''), [b.url && link('check', b.kind === 'sub' ? 'Manage' : 'Open account', b.url), fine('It’s fine')])]);
        if (n.kind === 'renews') out.push([4 + daysTo(b.next) / 1000, card('Renews ' + dayName(b.next), b.name, (b.amount == null ? 'For ' : money(b.amount, b.cur) + ' for ') + (b.every === 'year' ? 'a whole year' : 'the next 6 months') + ', ' + inWords(b.next) + '.', [b.kind === 'sub' ? out_ : open, fine('Keep it')])]);
      });
    });
    var gone = (kept()['*'] || {}).seen || [], hush = function (key, words) { change('*', { seen: gone.concat([key]) }, words); };
    given.alike.forEach(function (a) {
      var both = live(list).filter(function (b) { return a.bills.indexOf(b.id) >= 0 && b.state !== 'out'; });
      if (both.length < 2 || gone.indexOf(a.key) >= 0) return;
      var names = both.map(function (b) { return b.name; });
      out.push([3, card('Do you need both?', names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1], a.why + ' Together they cost about ' + money(Math.round(sum(both, monthly) * 100) / 100) + ' a month.', both.map(function (b) { return button('check', 'Cancel ' + b.name, function () { wantOut(b); }); }).concat([button('link-btn', both.length > 2 ? 'I need them all' : 'I need both', function () { hush(a.key, 'Noted.'); })]))]);
    });
    given.fakes.forEach(function (f) {
      if (gone.indexOf(f.id) < 0) out.push([5, card('Looks fake', '“' + f.title + '”', f.why, [button('link-btn', 'Got it', function () { hush(f.id, 'Noted.'); })])]);
    });
    waiting().forEach(function (p) {
      var type = button(p.unread ? 'kit-btn' : 'link-btn', 'Type it in now', function () { edit({ id: p.id, name: p.name || '', amount: p.amount, every: p.every || '', next: p.next || '', pays: p.pays || 'me', kind: 'bill', group: 'Other', files: p.files, past: [], paper: 1 }); });
      var off = button('link-btn', 'Take it off', function () { change(p.id, { state: 'no' }, 'Taken off.'); }), one = p.what !== 'statement';
      out.push(p.unread ? [0, card('Could not be read', one ? p.name || 'Your paper bill' : 'Your statement', one ? 'Type in what it says, or take a sharper photo.' : 'Try a sharper photo or the PDF from your bank, or type the bills in.', [one ? type : button('kit-btn', 'Add another', function () { openPaper(); }), photosOf(p.files), off])]
        : [6, card('Waiting to be read', one ? p.name || 'Your paper bill' : 'Your statement', one ? 'Your next daily briefing reads it and fills in what it says.' : 'Your next daily briefing reads it and shows you which charges it found.', [photosOf(p.files), one && type, off])]);
    });
    return out.sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
  }

  // ── a year in sums ──────────────────────────────────────────────────────────
  /** Every payment known, card bills and other currencies left out. */
  function payments(list) {
    var out = [];
    list.forEach(function (b) { if (b.state !== 'no' && b.state !== 'ask' && !b.apart && !(b.cur && b.cur !== '$')) b.past.forEach(function (p) { if (p[0] <= today) out.push({ on: p[0], n: p[1], how: p[2] || 'Email', b: b }); }); });
    return out.sort(function (a, b) { return a.on.localeCompare(b.on); });
  }
  function drawYear(list) {
    var every = payments(list), years = every.map(function (p) { return p.on.slice(0, 4); }).filter(function (y, i, l) { return l.indexOf(y) === i; }).sort().reverse();
    byId('bill-year').hidden = !years.length;
    if (!years.length) return;
    if (years.indexOf(year) < 0) year = years[0];
    fill(byId('bill-years'), years.length < 2 ? [] : years.map(function (y) { var b = button('', y, function () { year = y; draw(); }); b.setAttribute('aria-pressed', String(y === year)); return b; }));
    var some = every.filter(function (p) { return p.on.slice(0, 4) === year; }), total = some.reduce(function (n, p) { return n + p.n; }, 0), by = {}, first = every[0].on, says = [];
    some.forEach(function (p) { var x = by[p.b.id] = by[p.b.id] || { b: p.b, n: 0, times: 0 }; x.n += p.n; x.times++; });
    byId('bill-year-name').textContent = 'What you spent in ' + year;
    byId('bill-year-sum').textContent = whole(total) + ', in ' + some.length + (some.length === 1 ? ' payment' : ' payments') + (year === today.slice(0, 4) ? ' so far' : '');
    var rows = Object.keys(by).map(function (id) { return by[id]; }).sort(function (a, b) { return b.n - a.n; }), few = allYear ? rows : rows.slice(0, rows.length === ROWS + 1 ? ROWS + 1 : ROWS);
    fill(byId('bill-year-rows'), few.map(function (x) { return add(el('tr'), add(el('th'), el('span', '', x.b.name), el('span', 'small', x.b.group)), el('td', '', String(x.times)), el('td', '', money(Math.round(x.n * 100) / 100))); }));
    byId('bill-year-more').hidden = rows.length <= ROWS + 1;
    byId('bill-year-more').textContent = allYear ? 'Show fewer' : 'Show all ' + rows.length;
    if (first.slice(0, 4) === year && first.slice(5) > '01-31') says.push('The earliest payment found is from ' + dayName(first) + ', so the months before are missing.');
    var guess = some.filter(function (p) { return p.how === ASSUMED; }).length;
    if (guess) says.push(guess + (guess === 1 ? ' payment is' : ' payments are') + ' counted as you typed them in. No email shows them.');
    if (some.some(function (p) { return !byMail(p.b); })) says.push('What you added yourself counts from the day you added it.');
    if (list.some(function (b) { return b.apart && b.state !== 'no'; })) says.push('Your card’s own bill is left out, so nothing counts twice.');
    byId('bill-year-says').textContent = says.join(' ');
  }
  /** As a table that can be pasted into a spreadsheet. */
  function copyYear() {
    var cell = function (x) { return String(x).replace(/[\t\n]/g, ' ').replace(/^[=+@-]/, '’$&'); };
    var words = [['Date', 'Company', 'Group', 'Amount', 'Known from']].concat(payments(all()).filter(function (p) { return p.on.slice(0, 4) === year; }).map(function (p) { return [p.on, cell(p.b.name), p.b.group, p.n.toFixed(2), p.how]; })).map(function (r) { return r.join('\t'); }).join('\n');
    var ok = function () { B.say('Copied. Open a spreadsheet and paste it there.'); };
    var byHand = function () {
      var t = el('textarea'); t.value = words; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      var did = false; try { did = document.execCommand('copy'); } catch (e) {}
      t.remove(); if (did) ok(); else B.say('This browser does not let the page copy. Try it on another device.');
    };
    if (navigator.clipboard) navigator.clipboard.writeText(words).then(ok, byHand); else byHand();
  }

  // ── the page ────────────────────────────────────────────────────────────────
  function fill(box, list) { box.textContent = ''; list.forEach(function (x) { box.appendChild(x); }); return list.length; }
  function show(id) {
    var b = all().filter(function (x) { return x.id === id; })[0];
    if (!b) return;
    opened[id] = true; draw();
    var r = byId('bill-' + id); if (!r) return;
    r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('found'); setTimeout(function () { r.classList.remove('found'); }, 2600);
  }
  function draw() {
    var on = isOn(), tab = document.querySelector('.places [data-place="bills"]'), front = byId('bill-front');
    byId('bills-on').hidden = !on; byId('bills-off').hidden = on;
    // The page itself stays where it is when it is hidden from the row above.
    if (tab) tab.hidden = !on && !!choice().hide && page.hidden;
    drawSwitch(on);
    if (!on) { byId('bill-count').textContent = ''; if (front) front.hidden = true; return; }
    var list = all(), now = live(list), pay = toPay(list), looks = lookCards(list), subs = now.filter(function (b) { return b.kind === 'sub'; }), sort = byId('bill-sort').value, any = now.length > 0;
    var due = sum(pay), rough = pay.some(function (b) { return b.varies; }), some = pay.some(function (b) { return b.amount == null; }), NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
    var much = due ? ', ' + (some ? 'at least ' + whole(due) : rough ? 'about ' + whole(due) : money(due)) + (pay.length > 1 ? ' in all' : '') : '';
    var older = given.mail && !given.looked, last = pay.length && pay[pay.length - 1].next;
    byId('bills-line').textContent = pay.length ? (NUM[pay.length] || pay.length) + (pay.length === 1 ? ' bill' : ' bills') + (daysTo(last) < 0 ? (pay.length === 1 ? ' was' : ' were') + ' due and ' + (pay.length === 1 ? 'is' : 'are') + ' yours to pay' : (pay.length === 1 ? ' is' : ' are') + ' yours to pay by ' + dayName(last)) + much + '.' : any ? 'Nothing to pay yourself in the next two weeks.' : older && !given.stuck ? 'Your next daily briefing fills this page.' : 'No bills here yet.';
    byId('bill-soon').hidden = !(older && (given.stuck || any || !pay.length));
    byId('bill-soon').textContent = given.stuck ? 'Looking through your older email did not work. New bills show up here as they come, and you can add the others yourself.' : 'It looks through about a year of your email for bills and receipts, once. You can add bills yourself right away.';
    var auto = now.filter(function (b) { return b.pays === 'auto' && b.next && daysTo(b.next) >= 0 && daysTo(b.next) <= 30 && b.state !== 'out'; });
    byId('bill-sums').hidden = byId('bill-month').hidden = !any;
    fill(byId('bill-sums'), [['In an average month', 'about ' + whole(sum(now, monthly)), 'Yearly ones spread out'], ['Of that, subscriptions', whole(sum(subs, monthly)), subs.length + ' of them, ' + whole(sum(subs, monthly) * 12) + ' a year'], ['Comes off by itself', whole(sum(auto)), 'In the next 30 days']].map(function (s) { return add(el('div'), el('dt', '', s[0]), add(el('dd'), el('b', '', s[1]), el('span', 'small', s[2]))); }));

    var days = {};
    now.filter(function (b) { return b.next && daysTo(b.next) <= 30 && b.state !== 'out'; }).sort(byNext).forEach(function (b) { (days[b.next] = days[b.next] || []).push(b); });
    if (!fill(byId('bill-days'), Object.keys(days).map(function (d) {
      var box = add(el('div', 'bill-day'), el('b', '', dayName(d, 1)));
      days[d].forEach(function (b) { var x = button('bill-chip' + (b.pays === 'me' ? ' me' : ''), '', function () { show(b.id); }); add(x, el('span', '', b.name), el('span', 'small', cost(b).replace('about ', '~') + (b.pays === 'me' ? ' · you pay' : ''))); box.appendChild(x); });
      return box;
    }))) byId('bill-month').hidden = true;

    byId('bill-turn').hidden = !fill(byId('bill-pay'), pay.map(payCard));
    byId('bill-look').hidden = !fill(byId('bill-looks'), allLooks ? looks : looks.slice(0, looks.length === FIRST + 1 ? FIRST + 1 : FIRST));
    var more = looks.length - byId('bill-looks').children.length;
    byId('bill-more').hidden = !more && !allLooks; byId('bill-more').textContent = more ? 'Show ' + more + ' more' : 'Show fewer';
    if (allLooks && looks.length <= FIRST + 1) byId('bill-more').hidden = true;
    var how = { next: byNext, cost: function (a, b) { return monthly(b) - monthly(a) || byNext(a, b); }, name: function (a, b) { return a.name.localeCompare(b.name); } }[sort];
    [['sub', 'bill-subs'], ['bill', 'bill-bills']].forEach(function (k) {
      var some = now.filter(function (b) { return b.kind === k[0]; }).sort(how);
      fill(byId(k[1]), some.map(row));
      byId(k[1] + '-sum').textContent = some.length ? 'about ' + whole(sum(some, monthly)) + ' a month' : '';
      byId(k[1]).parentNode.hidden = !some.length;
      page.querySelector('[data-bill-jump="' + k[1] + '"]').hidden = !some.length;
    });
    byId('bill-sort').parentNode.hidden = now.length < 2;

    var groups = {};
    now.forEach(function (b) { if (counts(b) && per(b)[1]) (groups[b.group] = groups[b.group] || []).push(b); });
    var ranked = Object.keys(groups).map(function (g) { return { g: g, n: sum(groups[g], monthly), of: groups[g] }; }).filter(function (r) { return r.n > 0; }).sort(function (a, b) { return b.n - a.n; });
    if (group && !groups[group]) group = '';
    byId('bill-where').hidden = !ranked.length;
    fill(byId('bill-groups'), ranked.map(function (r) {
      var li = el('li'), b = button('', '', function () { group = group === r.g ? '' : r.g; draw(); });
      b.setAttribute('aria-pressed', String(group === r.g)); b.title = r.of.map(function (x) { return x.name; }).join(', ');
      var bar = el('i'), track = add(el('span', 'bill-bar'), bar); bar.style.width = Math.max(1.5, r.n / ranked[0].n * 100) + '%';
      return add(li, add(b, el('span', '', r.g), el('b', '', whole(r.n)), track));
    }));
    byId('bill-group-says').textContent = group ? groups[group].map(function (x) { return x.name; }).join(', ') + '. Press it again to see all alike.' : 'Press one to find it in the lists.';
    page.querySelectorAll('.bill').forEach(function (r) { r.classList.toggle('faded', !!group && r.getAttribute('data-group') !== group); });
    drawYear(list);

    var ended = list.filter(function (b) { return b.state === 'ended'; }).sort(function (a, b) { return (b.endedOn || '').localeCompare(a.endedOn || ''); });
    byId('bill-ended').hidden = !ended.length;
    byId('bill-ended-name').textContent = 'Ended (' + ended.length + ')';
    fill(byId('bill-ended-list'), ended.map(function (b) {
      var on = b.endedOn ? dayName(b.endedOn) : '';
      return add(el('li'), el('b', '', b.name), el('span', 'small', b.done ? 'Paid ' + on + ', and that was all.' : b.guess ? 'Nothing has come since ' + on + ', so it looks ended.' : 'Ended ' + on + '. You hear about it if they charge you again.'), button('link-btn', b.done ? 'It is not paid' : 'I still have it', function () {
        var last = b.past.length ? b.past[b.past.length - 1][0] : '';
        if (b.done) edit(b); else change(b.id, { state: '', guess: 0, seen: ((changed(b.id, b.on) || {}).seen || []).concat(['gone:' + last, 'quiet:' + last]) }, b.name + ' is back on the list.');
      }));
    }));

    byId('bill-count').textContent = pay.length + looks.length || '';
    if (front) {
      var over = pay.length && daysTo(last) < 0;
      front.hidden = !(pay.length + looks.length);
      front.firstElementChild.textContent = [pay.length ? (pay.length === 1 ? '1 bill' : pay.length + ' bills') + ' to pay' + (over ? '' : ' by ' + dayName(last)) + much.replace(' in all', '') + '.' : '', looks.length ? looks.length + (pay.length ? ' more' : ' of your bills') + (looks.length === 1 ? ' is' : ' are') + ' worth a look.' : ''].filter(Boolean).join(' ');
    }
  }
  /** Settings, "What it reads". */
  function drawSwitch(on) {
    var box = byId('bills-switch');
    if (!box) return;
    box.classList.toggle('on', on);
    box.querySelector('h4 span').textContent = on ? 'On' : 'Off';
    var b = byId('bills-turn'); b.textContent = on ? 'Turn it off' : 'Turn it on'; b.setAttribute('data-to', on ? '' : '1');
  }

  // ── adding one, and the ways to find the missing ones ───────────────────────
  /** "$1,250", "42.5" or, as in much of Europe, "42,50". Anything else is not an amount. */
  function amountIn(words) {
    var w = String(words).replace(/[$\s]/g, '');
    if (/^\d+,\d{2}$/.test(w)) w = w.replace(',', '.');
    if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{0,2})?$/.test(w)) return null;
    var v = Number(w.replace(/,/g, ''));
    return v < 1e6 ? v : null;
  }
  function known(name) { var n = String(name).trim().toLowerCase(); return n.length > 1 && given.known.filter(function (k) { return k[0].toLowerCase() === n; })[0]; }
  function openSheet(part, title) { [form, ways, paper].forEach(function (p) { p.hidden = p !== part; }); byId('bill-sheet-name').textContent = title; if (byId('toast')) byId('toast').classList.remove('is-on'); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
  function newId() { return 'mine-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  var from = null; // the one that is changed
  function edit(b) {
    editing = b ? b.id : ''; from = b || null;
    var f = form.elements;
    f.name.value = b ? b.name : about; f.amount.value = b && b.amount != null ? b.amount : ''; f.varies.checked = !!(b && b.varies);
    f.every.value = b ? b.every || '' : 'month'; f.next.value = b ? b.next || '' : ''; f.pays.value = b ? b.pays || '' : 'auto'; f.url.value = b ? b.url || '' : ''; f.kind.value = b ? b.kind : 'bill'; f.group.value = b ? b.group : 'Other';
    byId('bill-form-says').textContent = '';
    openSheet(form, b && b.name && !b.paper ? b.name : 'Add a bill or subscription');
    if (!f.name.value) f.name.focus();
  }
  function showWays(b) {
    about = '';
    openSheet(ways, b ? 'Make ' + b.name + ' show up by itself' : 'Is one missing?');
    byId('bill-way-mail').textContent = b && b.howTo ? b.howTo : 'Nearly every company can. In their app or on their site, look for “Paperless billing” or “Notifications” and have the bill sent to ' + (given.reads || 'the email address your briefing reads') + '.';
    var open = byId('bill-way-open'); open.hidden = !(b && b.url);
    if (b && b.url) { open.href = b.url; open.textContent = 'Open ' + b.name; }
  }
  form.elements.name.addEventListener('input', function () {
    var k = known(this.value), f = form.elements;
    if (k && !f.url.value) f.url.value = k[1];
    if (k && !editing) { f.kind.value = k[3]; f.group.value = k[2]; }
  });
  /** The name, the amount and the page as typed, or what is wrong with them. */
  function typed(f, says, need) {
    var name = f.name.value.replace(/\s+/g, ' ').trim(), amount = f.amount.value.trim() ? amountIn(f.amount.value) : null;
    says.textContent = '';
    if (need && !name) { says.textContent = 'Which company is it?'; f.name.focus(); return null; }
    if (f.amount.value.trim() && amount == null) { says.textContent = 'Write the amount as a number, like 42.50.'; f.amount.focus(); return null; }
    if (f.next.value && !/^(?:19|20|21)\d\d-/.test(f.next.value)) { says.textContent = 'That day does not look right.'; f.next.focus(); return null; }
    return { name: name, amount: amount };
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements, says = byId('bill-form-says'), t = typed(f, says, true), url = f.url.value.trim(), was = editing && !(from && from.paper);
    if (!t) return;
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    try { if (url && (!/\./.test(new URL(url).hostname) || /[\s"<>]/.test(url))) throw 0; } catch (x) { says.textContent = 'That address does not look right. You can also leave it out.'; f.url.focus(); return; }
    var id = editing || newId(), old = was && from, more = old && old.state === 'ended' ? { state: '', endedOn: '', done: false } : {};
    if (from && from.paper) more.files = from.files;
    // A day that was only reckoned stays so, unless it was changed.
    var same = old && old.est && f.next.value === old.next, next = f.next.value, last = old && old.past.length ? old.past[old.past.length - 1][0] : '';
    // It comes more often or less often than was thought: the day follows from the last payment.
    if (same && last && f.every.value && f.every.value !== 'once' && f.every.value !== old.every) for (next = last; next <= today;) next = round(next, f.every.value, last);
    change(id, Object.assign({ typed: 1, name: t.name, varies: f.varies.checked, every: f.every.value, next: next, est: !!same, pays: f.pays.value, url: url, kind: f.kind.value, group: f.group.value }, same && { keep: 1 }, t.amount != null && { amount: t.amount }, more), (was ? 'Changed: ' : 'On the page: ') + t.name + '.');
    sheet.close();
    if (!was) show(id);
  });

  // ── a paper bill ────────────────────────────────────────────────────────────
  var photos = [], taking = 0, turnNo = 0;
  function openPaper() {
    photos = []; taking = 0; turnNo++; paper.reset(); byId('bill-paper-says').textContent = ''; drawPhotos(); what();
    openSheet(paper, 'Add a paper bill');
    byId('bill-sheet-name').focus({ preventScroll: true });
  }
  function what() { var one = paper.elements.what.value !== 'statement'; byId('bill-paper-one').hidden = !one; byId('bill-paper-many').hidden = one; }
  function drawPhotos() {
    fill(byId('bill-photos'), photos.map(function (f) { return add(el('li', '', f.name + ' '), button('link-btn', 'Take it off', function () { photos = photos.filter(function (x) { return x !== f; }); drawPhotos(); })); }));
    byId('bill-shoot').querySelector('span').textContent = photos.length ? 'Add the other side' : 'Take a photo';
  }
  function pick() {
    var says = byId('bill-paper-says'), files = Array.prototype.slice.call(this.files), mine = turnNo;
    this.value = ''; says.textContent = '';
    files.forEach(function (file) {
      if (photos.length + taking >= 4) { says.textContent = 'Four pages is the most for one bill.'; return; }
      if (!/^image\/|pdf$/.test(file.type) && !/\.(?:jpe?g|png|heic|webp|pdf)$/i.test(file.name)) { says.textContent = 'Choose a photo or a PDF.'; return; }
      taking++; says.textContent = 'One moment…';
      B.files.take(file).then(function (f) { if (mine !== turnNo) return ''; if (f.problem) return f.problem.replace(/ Put it in Google Drive.*$/, ' You can type it in below.'); photos.push(f); return ''; }).catch(function () { return 'The photo could not be kept just now. Try again in a minute.'; }).then(function (problem) {
        if (mine !== turnNo) return;
        taking--; if (problem) says.textContent = problem; else if (!taking && says.textContent === 'One moment…') says.textContent = '';
        drawPhotos();
      });
    });
  }
  byId('bill-shoot').querySelector('input').addEventListener('change', pick);
  byId('bill-choose').querySelector('input').addEventListener('change', pick);
  paper.addEventListener('change', what);
  paper.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = paper.elements, says = byId('bill-paper-says'), many = f.what.value === 'statement', t = many ? {} : typed(f, says, !photos.length);
    if (!t) return;
    if (taking) { says.textContent = 'The photo is still on its way. One moment…'; return; }
    if (many && !photos.length) { says.textContent = 'Add a photo or the PDF first.'; return; }
    if (!many && !photos.length && t.amount == null) { says.textContent = 'Add a photo, or write how much it is.'; f.amount.focus(); return; }
    var files = photos.map(function (p) { return { id: p.id, name: p.name, type: p.type, size: p.size }; }), id = newId(), k = !many && known(t.name);
    if (many) change(id, { paper: 'statement', files: files }, 'Kept. Your next daily briefing reads it.');
    else {
      var whole = t.name && t.amount != null && (f.next.value || !files.length), it = Object.assign({ name: t.name, every: f.every.value, next: f.next.value, pays: 'me', kind: k ? k[3] : 'bill', group: k ? k[2] : 'Other', url: k ? k[1] : '' }, t.amount != null && { amount: t.amount });
      // Everything there is typed in already: nothing is left to read.
      if (whole) change(id, Object.assign(it, { typed: 1 }, files.length && { files: files, paper: 'bill' }), 'On the page: ' + t.name + '.');
      else change(id, Object.assign(it, { paper: 'bill', files: files }), 'Kept. Your next daily briefing reads it and fills in the rest.');
    }
    photos = []; sheet.close();
    if (!many && byId('bill-' + id)) show(id);
  });

  // ── buttons ─────────────────────────────────────────────────────────────────
  document.querySelectorAll('[data-bill-on]').forEach(function (b) { b.addEventListener('click', function () { turn(true, false, given.mail ? 'It is on. Your next daily briefing looks for your bills.' : 'It is on.'); byId('bills-line').focus({ preventScroll: true }); }); });
  byId('bills-hide').addEventListener('click', function () { turn(false, true, 'Hidden. You find it again in Settings, under “What it reads”.'); B.open('briefing'); });
  if (byId('bills-turn')) byId('bills-turn').addEventListener('click', function () {
    var says = byId('bills-turn-says');
    if (this.getAttribute('data-to')) { says.textContent = 'It is on. You find it under “Bills”.'; turn(true, false); return; }
    if (says.getAttribute('data-sure')) { says.removeAttribute('data-sure'); says.textContent = 'It is off. The next briefing forgets what it found.'; turn(false, true); return; }
    says.setAttribute('data-sure', '1'); says.textContent = 'Press it once more to be sure. The next briefing then forgets the bills it found.';
  });
  page.querySelectorAll('[data-bill-add]').forEach(function (b) { b.addEventListener('click', function () { about = ''; edit(null); }); });
  document.querySelectorAll('[data-bill-paper]').forEach(function (b) { b.addEventListener('click', openPaper); });
  sheet.querySelector('[data-bill-type]').addEventListener('click', function () { edit(null); });
  page.querySelectorAll('[data-bill-ways]').forEach(function (b) { b.addEventListener('click', function () { showWays(null); }); });
  sheet.querySelectorAll('[data-bill-close]').forEach(function (b) { b.addEventListener('click', function () { sheet.close(); }); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet && !(paper.hidden === false && photos.length)) sheet.close(); });
  byId('bill-sort').addEventListener('change', draw);
  byId('bill-more').addEventListener('click', function () { var from = FIRST; allLooks = !allLooks; draw(); var next = byId('bill-looks').children[allLooks ? from : 0]; if (next) { next.tabIndex = -1; next.focus({ preventScroll: allLooks }); } });
  byId('bill-year-more').addEventListener('click', function () { allYear = !allYear; draw(); });
  byId('bill-year-copy').addEventListener('click', copyYear);
  page.querySelectorAll('[data-bill-jump]').forEach(function (b) { b.addEventListener('click', function () { var to = byId(b.getAttribute('data-bill-jump')).parentNode.querySelector('h2'); to.tabIndex = -1; to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'start', behavior: 'smooth' }); }); });
  // Without a place to keep them, a photo would be lost: then it is typed in.
  B.files.ready.then(function (box) { byId('bill-photo-part').hidden = !box; byId('bill-no-photo').hidden = !!box; if (!box) paper.elements.what.value = 'bill'; });
  if (!window.matchMedia('(pointer: coarse)').matches) byId('bill-shoot').hidden = true;

  /** What is due on a day, for the calendar. */
  B.billsOn = function (date) { return isOn() ? live(all()).filter(function (b) { return b.next === date && b.state !== 'out'; }).map(function (b) { return { id: b.id, name: b.name, title: (b.pays === 'me' ? 'Pay ' : '') + b.name, small: cost(b) + (b.pays === 'me' ? ', you pay this' : b.pays === 'auto' ? ', comes off by itself' : ''), me: b.pays === 'me' }; }) : []; };
  B.showBill = function (id) { B.open('bills'); setTimeout(function () { show(id); }, 60); };
  B.page('bills', page, draw);
  if (C) C.watch(draw); else draw();
  B.redraw = draw;
})();
