// The page for bills and subscriptions at #bills: what is to be paid, what is worth a look, and
// every one of them with the way to its own account page. It pays nothing and cancels nothing: it
// opens the company's page. What is changed here is kept like the tasks.
//
// A bill that never comes by email is the hard case. So each one says how it is known, a bill that
// should have come and did not is named ("quiet"), and "Is one missing?" gives four ways to mend it.
(function () {
  'use strict';
  var B = window.briefing, byId = function (id) { return document.getElementById(id); };
  var page = byId('bills-page');
  if (!page) return;
  var given = JSON.parse(byId('bills-data').textContent), KEPT = 'briefing.bills.v1', today = document.body.getAttribute('data-date');
  var DAY = 86400000, SOON = 14, sheet = byId('bill-sheet'), form = byId('bill-form'), ways = byId('bill-ways'), editing = '', about = '', opened = {}, group = '', allLooks = false, FIRST = 3;
  var EVERY = { week: ['a week', 52 / 12, 7], month: ['a month', 1], quarter: ['every 3 months', 1 / 3], half: ['every 6 months', 1 / 6], year: ['a year', 1 / 12] };
  var VIA = { email: 'From your email', alert: 'From your bank’s alerts', text: 'From a text', receipt: 'From an Apple receipt', hand: 'You added it' };

  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var add = function (to) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) to.appendChild(arguments[i]); return to; };
  function kept() { try { return JSON.parse(B.shelf.getItem(KEPT)) || {}; } catch (e) { return {}; } }
  function button(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function link(cls, text, url) { var a = el('a', cls, text); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; }

  // ── days and money ──────────────────────────────────────────────────────────
  function plus(date, n) { return new Date(Date.parse(date + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10); }
  function daysTo(date) { return Math.round((Date.parse(date) - Date.parse(today)) / DAY); }
  function dayName(date, long) { return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', long ? { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' } : { timeZone: 'UTC', month: 'short', day: 'numeric' }); }
  function inWords(date) { var n = daysTo(date); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? -n + ' days ago' : n <= 60 ? 'in ' + n + ' days' : 'on ' + dayName(date); }
  /** The same day one round later. The 31st is the last day of a shorter month. */
  function round(date, every) {
    if (every === 'week') return plus(date, 7);
    var d = new Date(date + 'T12:00:00Z'), day = d.getUTCDate(), m = { month: 1, quarter: 3, half: 6, year: 12 }[every] || 1;
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m);
    d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    return d.toISOString().slice(0, 10);
  }
  function money(n) { return '$' + Number(n).toLocaleString('en-US', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}); }
  function whole(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function monthly(b) { return b.amount == null || b.apart ? 0 : b.amount * EVERY[b.every][1]; }
  function sum(list, f) { return list.reduce(function (n, b) { return n + (f ? f(b) : b.apart ? 0 : b.amount || 0); }, 0); }
  function cost(b) { return b.amount == null ? 'Amount not known' : (b.varies ? 'about ' : '') + money(b.amount); }

  // ── what is known, with what was changed here ───────────────────────────────
  function all() {
    var mine = kept(), out = given.list.map(function (b) { return Object.assign({ past: [], notes: [] }, b, mine[b.id]); });
    Object.keys(mine).forEach(function (id) { if (mine[id].name && !given.list.some(function (b) { return b.id === id; })) out.push(Object.assign({ id: id, past: [], notes: [], via: 'hand' }, mine[id])); });
    return out;
  }
  function change(id, what, words) {
    var before = kept(), after = kept();
    after[id] = Object.assign({}, after[id], what, { on: Date.now() });
    B.shelf.setItem(KEPT, JSON.stringify(after)); draw();
    if (words) B.say(words, 'Undo', function () {
      var now = kept();
      if (before[id]) now[id] = before[id]; else delete now[id];
      B.shelf.setItem(KEPT, JSON.stringify(now));
      if (what.task) B.dropTask(what.task);
      draw();
    });
  }
  function live(list) { return list.filter(function (b) { return b.state !== 'ended' && b.state !== 'no'; }); }
  function byNext(a, b) { return (a.next || '9999').localeCompare(b.next || '9999') || a.name.localeCompare(b.name); }
  function toPay(list) { return live(list).filter(function (b) { return b.pays === 'me' && b.next && daysTo(b.next) <= SOON; }).sort(byNext); }

  // ── one of them ─────────────────────────────────────────────────────────────
  function goTo(b, cls) {
    if (!b.url) return button(cls, 'Add its page', function () { edit(b); });
    var a = link(cls, b.kind === 'sub' ? 'Manage' : 'Open account', b.url);
    a.setAttribute('aria-label', (b.kind === 'sub' ? 'Manage ' : 'Open the account of ') + b.name);
    a.appendChild(document.querySelector('#icons') ? byId('icons').content.querySelector('[data-icon="app"]').firstElementChild.cloneNode(true) : el('span'));
    return a;
  }
  function paid(b) { change(b.id, { next: round(b.next, b.every), paidOn: today, amount: b.amount, past: b.past.concat([[today, b.amount, 'You said so']]) }, b.name + ' is paid. Next one: ' + dayName(round(b.next, b.every)) + '.'); }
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
  function badge(b) {
    if (b.state === 'out') return ['gold-tag', 'To cancel by ' + dayName(b.next && daysTo(b.next) > 1 ? plus(b.next, -1) : today)];
    if (b.pays === 'me' && b.next && daysTo(b.next) < 0) return ['gold-tag', 'Was due'];
    if (b.pays === 'me' && b.next && daysTo(b.next) <= SOON) return ['gold-tag', 'You pay'];
    if (b.paidOn && daysTo(b.paidOn) > -8) return ['turn', 'Paid ' + dayName(b.paidOn)];
    return null;
  }
  function row(b) {
    var li = el('li', 'bill' + (opened[b.id] ? ' open' : '')); li.id = 'bill-' + b.id; li.setAttribute('data-group', b.group);
    var line = el('div', 'bill-line'), h = el('h4'), t = button('toggle', b.name, function () { opened[b.id] = !opened[b.id]; draw(); byId('bill-' + b.id).querySelector('.toggle').focus({ preventScroll: true }); });
    t.setAttribute('aria-expanded', String(!!opened[b.id]));
    var name = add(el('div', 'bill-name'), add(h, t)), mark = badge(b);
    name.appendChild(el('span', 'small', b.group + ' · ' + VIA[b.via]));
    var amount = add(el('div', 'bill-cost'), el('b', '', cost(b)), el('span', 'small', b.apart ? 'not in the totals' : EVERY[b.every][0]));
    var next = el('div', 'bill-next');
    if (mark) next.appendChild(el('span', mark[0], mark[1]));
    if (b.next && b.state !== 'out') next.appendChild(el('span', '', (b.pays === 'me' ? 'By ' : b.every === 'year' ? 'Renews ' : 'Next ') + dayName(b.next)));
    if (!b.next) next.appendChild(el('span', '', 'No date yet'));
    if (b.pays !== 'me') next.appendChild(el('span', 'small', 'By itself'));
    add(line, name, amount, next, add(el('div', 'bill-go'), goTo(b, 'check')));
    line.insertAdjacentHTML('beforeend', '<svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
    li.appendChild(line);
    if (opened[b.id]) li.appendChild(inside(b));
    return li;
  }
  function fact(label, value) { return add(el('div', 'field'), el('span', '', label), add(el('div'), typeof value === 'string' ? el('p', '', value) : value)); }
  function inside(b) {
    var box = el('div', 'bill-inside'), left = el('div', 'fields'), right = el('div'), tools = el('div', 'bill-tools');
    if (b.apart) left.appendChild(fact('Why apart', 'What you bought with this card is listed by itself, so the card’s bill would count it twice.'));
    if (b.amount != null && b.every !== 'year' && !b.apart) left.appendChild(fact('In a year', (b.varies ? 'About ' : '') + whole(monthly(b) * 12)));
    left.appendChild(fact('Paid', b.pays === 'me' ? 'You pay it yourself' : 'By itself' + (b.card ? ', from ' + b.card : '')));
    left.appendChild(fact('Known from', { email: 'The emails ' + b.name + ' sends you', alert: 'Your bank’s email about each charge. ' + b.name + ' itself sends you no bills', text: 'The texts ' + b.name + ' sends you', receipt: 'Apple’s receipts. One receipt can hold several apps', hand: 'You added it. Your briefing reminds you, and cannot see whether it was paid' }[b.via]));
    if (b.past.length) {
      right.appendChild(el('h5', '', 'What it cost'));
      var ul = el('ul', 'bill-past');
      b.past.slice(-6).reverse().forEach(function (p, i, l) {
        var older = l[i + 1], up = older && p[1] !== older[1] && !b.varies;
        ul.appendChild(add(el('li'), el('span', '', dayName(p[0])), el('b', '', money(p[1])), el('span', 'small', (up ? (p[1] > older[1] ? 'up ' : 'down ') + money(Math.abs(Math.round((p[1] - older[1]) * 100) / 100)) + ' · ' : '') + (p[2] || 'Email'))));
      });
      right.appendChild(ul);
    }
    if (b.kind === 'sub') {
      if (b.state === 'out') tools.appendChild(button('check', 'It is cancelled', function () { B.dropTask(b.task); change(b.id, { state: 'ended', endedOn: today }, b.name + ' is under “Ended” now. You hear about it if they charge you again.'); }));
      tools.appendChild(b.state === 'out' ? button('link-btn', 'Keep it after all', function () { B.dropTask(b.task); change(b.id, { state: '', task: '' }, 'You keep ' + b.name + '.'); }) : button('check', 'I want to cancel this', function () { wantOut(b); }));
      if (b.state !== 'out' && b.next && b.reminded !== b.next) tools.appendChild(button('link-btn', 'Remind me before it renews', function () { remind(b); }));
    } else if (b.pays === 'me' && b.next) tools.appendChild(button('check', 'I’ve paid it', function () { paid(b); }));
    tools.appendChild(button('link-btn', 'Change', function () { edit(b); }));
    tools.appendChild(button('link-btn', b.kind === 'sub' ? 'Not a subscription' : 'Not a bill', function () { change(b.id, { state: 'no' }, b.name + ' is off this page. It will not come back.'); }));
    return add(box, left, right, tools);
  }

  // ── what needs something ────────────────────────────────────────────────────
  function card(tag, title, words, tools, gold) {
    var li = el('li', 'look');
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
      tools = [ask, was != null && button('link-btn', 'Same as last time, ' + money(was), function () { change(b.id, { asked: b.next }, b.name + ': ' + money(was) + ' again.'); })];
      return card('How much is it?', b.name, 'Due ' + dayName(b.next, 1) + '. The amount changes, and they send you no email, so only you can see it.', tools.filter(Boolean), true);
    }
    if (b.url) tools.push(link('kit-btn', 'Open ' + b.name, b.url));
    tools.push(button(b.url ? 'check' : 'kit-btn', 'I’ve paid it', function () { paid(b); }));
    return card(n < 0 ? 'Was due ' + dayName(b.next) : n < 2 ? 'Due ' + inWords(b.next) : 'By ' + dayName(b.next, 1), b.name + ', ' + cost(b), n < 0 ? 'Nothing shows that it was paid.' : b.via === 'hand' ? 'You pay this yourself' + (n > 1 ? ', ' + inWords(b.next) : '') + '.' : 'You pay this yourself. The bill came by email.', tools, true);
  }
  function lookCards(list) {
    var out = [];
    live(list).forEach(function (b) {
      (b.notes || []).forEach(function (n) {
        if ((b.seen || []).indexOf(n.kind) >= 0 || b.state === 'out') return;
        var fine = function (words) { return button('link-btn', words, function () { change(b.id, { seen: (b.seen || []).concat([n.kind]) }, 'Noted.'); }); };
        var out_ = button('check', 'I want to cancel this', function () { wantOut(b); }), open = b.url && link('check', 'Open ' + b.name, b.url);
        if (n.kind === 'quiet') out.push([0, card('No bill came', b.name, 'It usually comes around the ' + n.usual + '. The last one was ' + dayName(n.last) + ', ' + money(n.amount) + '. It may be waiting in their app.', [open, button('link-btn', 'Make it show up by itself', function () { showWays(b); }), fine('It’s fine')].filter(Boolean))]);
        if (n.kind === 'trial') out.push([1, card('Free until ' + dayName(n.ends), b.name, 'After that it costs ' + money(b.amount) + ' ' + EVERY[b.every][0] + '. To pay nothing, cancel by ' + dayName(plus(n.ends, -1)) + '.', [out_, fine('Keep it')])]);
        if (n.kind === 'up') out.push([2, card('Price went up', b.name, 'From ' + money(n.was) + ' to ' + money(b.amount) + ' ' + EVERY[b.every][0] + ', since ' + dayName(n.since) + '. That is ' + money(Math.round((b.amount - n.was) * EVERY[b.every][1] * 1200) / 100) + ' more in a year.', [link('check', 'Manage', b.url), fine('It’s fine')])]);
        if (n.kind === 'renews') out.push([3 + daysTo(b.next) / 1000, card('Renews ' + dayName(b.next), b.name, money(b.amount) + ' for ' + (b.every === 'year' ? 'a whole year' : 'the next 6 months') + ', ' + inWords(b.next) + '.', [b.kind === 'sub' ? out_ : open, fine('Keep it')].filter(Boolean))]);
      });
    });
    var gone = (kept()['*'] || {}).seen || [];
    given.fakes.forEach(function (f) {
      if (gone.indexOf(f.id) < 0) out.push([4, card('Looks fake', '“' + f.title + '”', f.why, [button('link-btn', 'Got it', function () { change('*', { seen: gone.concat([f.id]) }, 'Noted.'); })])]);
    });
    return out.sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
  }

  // ── the page ────────────────────────────────────────────────────────────────
  function fill(box, list) { box.textContent = ''; list.forEach(function (x) { box.appendChild(x); }); return list.length; }
  function show(id) { opened[id] = true; draw(); var r = byId('bill-' + id); r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('found'); setTimeout(function () { r.classList.remove('found'); }, 2600); }
  function draw() {
    var list = all(), on = live(list), pay = toPay(list), looks = lookCards(list), subs = on.filter(function (b) { return b.kind === 'sub'; }), sort = byId('bill-sort').value;
    var due = sum(pay), rough = pay.some(function (b) { return b.varies; }), NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
    byId('bills-line').textContent = pay.length ? (NUM[pay.length] || pay.length) + (pay.length === 1 ? ' bill is' : ' bills are') + ' yours to pay by ' + dayName(pay[pay.length - 1].next) + ', ' + (rough ? 'about ' + whole(due) : money(due)) + (pay.length > 1 ? ' in all.' : '.') : 'Nothing to pay yourself in the next two weeks.';
    var auto = on.filter(function (b) { return b.pays !== 'me' && b.next && daysTo(b.next) >= 0 && daysTo(b.next) <= 30 && b.state !== 'out'; });
    fill(byId('bill-sums'), [['In an average month', 'about ' + whole(sum(on, monthly)), 'Yearly ones spread out'], ['Of that, subscriptions', whole(sum(subs, monthly)), subs.length + ' of them, ' + whole(sum(subs, monthly) * 12) + ' a year'], ['Comes off by itself', whole(sum(auto)), 'In the next 30 days']].map(function (s) { return add(el('div'), el('dt', '', s[0]), add(el('dd'), el('b', '', s[1]), el('span', 'small', s[2]))); }));

    var days = {};
    on.filter(function (b) { return b.next && daysTo(b.next) <= 30 && b.state !== 'out'; }).sort(byNext).forEach(function (b) { (days[b.next] = days[b.next] || []).push(b); });
    fill(byId('bill-days'), Object.keys(days).map(function (d) {
      var box = add(el('div', 'bill-day'), el('b', '', dayName(d, 1)));
      days[d].forEach(function (b) { var x = button('bill-chip' + (b.pays === 'me' ? ' me' : ''), '', function () { show(b.id); }); add(x, el('span', '', b.name), el('span', 'small', cost(b).replace('about ', '~') + (b.pays === 'me' ? ' · you pay' : ''))); box.appendChild(x); });
      return box;
    }));

    byId('bill-turn').hidden = !fill(byId('bill-pay'), pay.map(payCard));
    byId('bill-look').hidden = !fill(byId('bill-looks'), allLooks ? looks : looks.slice(0, looks.length === FIRST + 1 ? FIRST + 1 : FIRST));
    var more = looks.length - byId('bill-looks').children.length;
    byId('bill-more').hidden = !more && !allLooks; byId('bill-more').textContent = more ? 'Show ' + more + ' more' : 'Show fewer';
    if (allLooks && looks.length <= FIRST + 1) byId('bill-more').hidden = true;
    var how = { next: byNext, cost: function (a, b) { return monthly(b) - monthly(a) || byNext(a, b); }, name: function (a, b) { return a.name.localeCompare(b.name); } }[sort];
    [['sub', 'bill-subs'], ['bill', 'bill-bills']].forEach(function (k) {
      var some = on.filter(function (b) { return b.kind === k[0]; }).sort(how);
      fill(byId(k[1]), some.map(row));
      byId(k[1] + '-sum').textContent = some.length ? 'about ' + whole(sum(some, monthly)) + ' a month' : '';
      byId(k[1]).parentNode.hidden = !some.length;
    });

    var groups = {};
    on.forEach(function (b) { if (!b.apart) (groups[b.group] = groups[b.group] || []).push(b); });
    var ranked = Object.keys(groups).map(function (g) { return { g: g, n: sum(groups[g], monthly), of: groups[g] }; }).sort(function (a, b) { return b.n - a.n; });
    if (group && !groups[group]) group = '';
    fill(byId('bill-groups'), ranked.map(function (r) {
      var li = el('li'), b = button('', '', function () { group = group === r.g ? '' : r.g; draw(); });
      b.setAttribute('aria-pressed', String(group === r.g)); b.title = r.of.map(function (x) { return x.name; }).join(', ');
      var bar = el('i'), track = add(el('span', 'bar'), bar); bar.style.width = Math.max(1.5, r.n / ranked[0].n * 100) + '%';
      return add(li, add(b, el('span', '', r.g), el('b', '', whole(r.n)), track));
    }));
    byId('bill-group-says').textContent = group ? groups[group].map(function (x) { return x.name; }).join(', ') + '. Press it again to see all alike.' : 'Press one to find it in the lists.';
    page.querySelectorAll('.bill').forEach(function (r) { r.classList.toggle('faded', !!group && r.getAttribute('data-group') !== group); });

    var ended = list.filter(function (b) { return b.state === 'ended'; });
    byId('bill-ended').hidden = !ended.length;
    byId('bill-ended-name').textContent = 'Ended (' + ended.length + ')';
    fill(byId('bill-ended-list'), ended.map(function (b) { return add(el('li'), el('b', '', b.name), el('span', 'small', 'Ended ' + dayName(b.endedOn) + '. No charge since. You hear about it if one comes.'), button('link-btn', 'I still have it', function () { change(b.id, { state: '' }, b.name + ' is back on the list.'); })); }));

    byId('bill-count').textContent = pay.length + looks.length || '';
    var front = byId('bill-front');
    if (front) { front.hidden = !(pay.length + looks.length); front.firstElementChild.textContent = [pay.length ? (pay.length === 1 ? '1 bill' : pay.length + ' bills') + ' to pay by ' + dayName(pay[pay.length - 1].next) + ', ' + (rough ? 'about ' + whole(due) : money(due)) + '.' : '', looks.length ? looks.length + (pay.length ? ' more' : ' of your bills') + (looks.length === 1 ? ' is' : ' are') + ' worth a look.' : ''].filter(Boolean).join(' '); }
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
  function openSheet(part, title) { form.hidden = part !== form; ways.hidden = part !== ways; byId('bill-sheet-name').textContent = title; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
  function edit(b) {
    editing = b ? b.id : '';
    var f = form.elements;
    f.name.value = b ? b.name : about; f.amount.value = b && b.amount != null ? b.amount : ''; f.varies.checked = !!(b && b.varies);
    f.every.value = b ? b.every : 'month'; f.next.value = b ? b.next || '' : ''; f.pays.value = b ? b.pays : 'auto'; f.url.value = b ? b.url || '' : ''; f.kind.value = b ? b.kind : 'bill';
    byId('bill-form-says').textContent = '';
    openSheet(form, b ? b.name : 'Add a bill or subscription');
    if (!b) f.name.focus();
  }
  function showWays(b) {
    about = '';
    openSheet(ways, b ? 'Make ' + b.name + ' show up by itself' : 'Is one missing?');
    byId('bill-way-mail').textContent = b && b.howTo ? b.howTo : 'Nearly every company can. In their app or on their site, look for “Paperless billing” or “Notifications” and have the bill sent to ' + given.reads + '.';
    var open = byId('bill-way-open'); open.hidden = !(b && b.url);
    if (b && b.url) { open.href = b.url; open.textContent = 'Open ' + b.name; }
  }
  form.elements.name.addEventListener('input', function () {
    var k = known(this.value), f = form.elements;
    if (k && !f.url.value) f.url.value = k[1];
    if (k && !editing) f.kind.value = k[3];
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements, says = byId('bill-form-says'), name = f.name.value.replace(/\s+/g, ' ').trim(), amount = f.amount.value.trim() ? amountIn(f.amount.value) : null, k = known(name), url = f.url.value.trim();
    if (!name) { says.textContent = 'Which company is it?'; f.name.focus(); return; }
    if (f.amount.value.trim() && amount == null) { says.textContent = 'Write the amount as a number, like 42.50.'; f.amount.focus(); return; }
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    try { if (url && !/\./.test(new URL(url).hostname)) throw 0; } catch (x) { says.textContent = 'That address does not look right. You can also leave it out.'; f.url.focus(); return; }
    var id = editing || 'mine-' + Date.now().toString(36), was = editing && all().filter(function (b) { return b.id === editing; })[0];
    change(id, { name: name, amount: amount, varies: f.varies.checked, every: f.every.value, next: f.next.value, pays: f.pays.value, url: url, kind: f.kind.value, group: was ? was.group : k ? k[2] : 'Other' }, (was ? 'Changed: ' : 'On the page: ') + name + '.');
    sheet.close();
    if (!was) show(id);
  });
  page.querySelectorAll('[data-bill-add]').forEach(function (b) { b.addEventListener('click', function () { about = ''; edit(null); }); });
  sheet.querySelector('[data-bill-type]').addEventListener('click', function () { edit(null); });
  page.querySelectorAll('[data-bill-ways]').forEach(function (b) { b.addEventListener('click', function () { showWays(null); }); });
  sheet.querySelectorAll('[data-bill-close]').forEach(function (b) { b.addEventListener('click', function () { sheet.close(); }); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
  byId('bill-photo').addEventListener('change', function () { if (!this.files.length) return; var n = this.files[0].name; this.value = ''; sheet.close(); B.say('Kept: ' + n + '. Your next briefing reads it and fills in what it finds.'); });
  byId('bill-sort').addEventListener('change', draw);
  byId('bill-more').addEventListener('click', function () { var from = FIRST; allLooks = !allLooks; draw(); var next = byId('bill-looks').children[allLooks ? from : 0]; if (next) { next.tabIndex = -1; next.focus({ preventScroll: allLooks }); } });
  page.querySelectorAll('[data-bill-jump]').forEach(function (b) { b.addEventListener('click', function () { var to = byId(b.getAttribute('data-bill-jump')).parentNode.querySelector('h2'); to.tabIndex = -1; to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'start', behavior: 'smooth' }); }); });
  B.page('bills', page, draw);
  draw();
})();
