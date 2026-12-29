/**
 * Bills and subscriptions, with invented mail: a year of it looked through once, then day by day.
 * What must hold: nothing is read before it is switched on, no amount or day that does not stand
 * in an email, and what someone says on the page wins.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { freshStart, workshop } from './practice.mjs';

const maria = { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/New_York', pronouns: 'she/her' };
const DAY = 86400000, now = Date.now(), ago = n => now - n * DAY;
const iso = ms => new Date(ms).toISOString(), dayOf = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(ms);
const inWords = ms => new Date(ms).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' });
let n = 0;
const mail = (from, subject, body, at, { full = true, labels = ['INBOX', 'CATEGORY_UPDATES'] } = {}) => { const id = `b${++n}`; return { id, messageCount: 1, messages: [{ id: `m${id}`, threadId: id, sender: from, toRecipients: [maria.email], subject, snippet: body.slice(0, 180), ...(full && { plaintextBody: body }), date: iso(at), labelIds: labels }] }; };

const shop = workshop(maria), mod = f => import(pathToFileURL(path.join(shop.work, `src/${f}.mjs`)));
test.after(() => shop.close());
const { amountOf, readBill, alertOf, datesIn, mayBeBill, saysAmount } = await mod('bill-mail');
const { startBills, findBills, takeBilled, rememberBills, billsForPage, settle, round } = await mod('bills');
const { pageOf, BILLERS } = await mod('billers');

test('what one email says', () => {
  const read = (subject, body, sent = '2026-12-14') => { const { type, amount, on } = readBill({ subject, body }, sent); return [type, amount, on]; };
  assert.deepEqual(read('Your Netflix receipt', 'Thanks for your payment. Total $17.99, with $1.20 tax. Next billing date: January 14, 2027'), ['paid', 17.99, '2026-12-14']);
  assert.deepEqual(read('Your AT&T bill is ready', 'Total due: $86.12. AutoPay is scheduled for Jan 5.'), ['due', 86.12, '2027-01-05']);
  assert.deepEqual(read('Your bill', 'Amount due $118.40\nDue date 01/05/2027\nPrevious balance $92.15'), ['due', 118.4, '2027-01-05']);
  assert.deepEqual(read('Your free trial ends soon', 'Your free trial ends on January 6. After that you will be charged $15.00 per month.'), ['trial', 15, '2027-01-06']);
  assert.deepEqual(read('Statement available', 'Your statement balance is $642.18. Minimum payment due $35.00. Payment due date: Jan 13, 2027.'), ['due', 642.18, '2027-01-13']);
  assert.equal(read('Payment failed', 'We were unable to process your payment of $11.99.')[0], 'failed');
  assert.equal(read('Your subscription has been cancelled', 'You will have access until Jan 20, 2027.')[0], 'ended');
  assert.equal(read('Your order', 'Shirt $20.00 and hat $15.00')[1], undefined, 'two amounts and none called the total: it does not choose');
  assert.equal(amountOf('Save $50 today! Get $20 off.'), null);
  assert.deepEqual(datesIn('Due Feb 30, 2027 or 13/45/2027', '2026-12-14'), [], 'no such day');
  assert.equal(datesIn('due January 3', '2026-12-28')[0].date, '2027-01-03', 'the year that fits');
  assert.ok(!mayBeBill({ subject: '50% off! Save $20', body: 'Get up to $50 off', labelIds: ['CATEGORY_PROMOTIONS'] }, false));
  assert.ok(!mayBeBill({ subject: 'Your invoice', body: '$20', labelIds: ['SENT'] }, true), 'what she sent is no bill of hers');
  assert.ok(saysAmount('Total: $1,250.00', 1250) && saysAmount('45,00 EUR', 45) && !saysAmount('$1,250.00', 250) && !saysAmount('$117.99', 17.99) && !saysAmount('$17.995', 17.99));
  assert.deepEqual(alertOf({ subject: 'Alert', body: 'You made a $15.49 transaction with NETFLIX.COM on Dec 6, 2026' }), { who: 'netflix', n: 15.49 });
  assert.equal(alertOf({ subject: 'Alert', body: 'Your payment of $200 was received' }), null);
});

test('where "Manage" leads', () => {
  for (const b of BILLERS) assert.match(b.url, /^https:\/\/[\w.-]+\//, b.name);
  assert.equal(pageOf('Netflix'), 'https://www.netflix.com/account');
  assert.equal(pageOf('Lakeside Fuel', 'office@mail.lakesidefuel.example'), 'https://lakesidefuel.example/');
  for (const from of ['a@stripe.com', 'joan@gmail.com', 'no-reply@chase.com']) assert.equal(pageOf('Someone', from), '', `${from} is not the company's own address`);
});

const NOW = new Date('2026-12-29T15:00:00Z'), on = { bills: { on: true } };
const msg = (id, from, subject, body, date, more) => ({ gmailMessageId: id, gmailThreadId: `t${id}`, from, subject, body, snippet: body, internalDate: Date.parse(`${date}T15:00:00Z`), sourceAccount: maria.email, labelIds: ['INBOX'], ...more });
const begin = (memory, said = {}) => startBills(memory, { docs: on, said: new Map(Object.entries(said)), now: NOW });
const take = (memory, messages, answer) => { const f = findBills(memory, messages, { now: NOW }), names = Object.fromEntries(Object.entries(f.evidence).map(([k, e]) => [e.alert || (e.words ? e.id : e.who), k])); return { f, ...takeBilled(memory, typeof answer === 'function' ? answer(names) : answer, f.evidence, { now: NOW }) }; };
const of = (memory, id) => billsForPage(structuredClone(memory), { now: NOW }).list.find(b => b.id === id);
const receipts = (who, amount, dates) => dates.map((d, i) => msg(`${who}${i}`, `${who} <info@${who.toLowerCase()}.com>`, `Your ${who} receipt`, `Thank you for your payment. Total: $${Array.isArray(amount) ? amount[i] : amount}`, d));

test('off until it is switched on, and forgotten when switched off', () => {
  const off = startBills(undefined, { now: NOW });
  assert.equal(off.on, false);
  const page = billsForPage(off, { now: NOW });
  assert.deepEqual([page.on, page.list, page.papers, page.fakes], [false, [], [], []]);
  assert.ok(page.known.length > 50, 'the form still knows the companies');
  const { memory } = take(begin(), receipts('Netflix', '17.99', ['2026-11-14', '2026-12-14']), { bills: [{ id: 'netflix', name: 'Netflix', from: ['s1'] }] });
  assert.equal(memory.list.length, 1);
  const again = startBills(memory, { docs: { bills: { on: false } }, now: NOW });
  assert.ok(!again.on && !again.list.length && !Object.keys(again.seen).length);
  assert.equal(startBills(rememberBills(memory, NOW), { now: NOW }).list.length, 1, 'if the page cannot be read, what was chosen last holds');
});

test('a subscription from its receipts, with a price that went up', () => {
  const { memory, problems } = take(begin(), receipts('Netflix', ['15.49', '15.49', '15.49', '17.99'], ['2026-09-14', '2026-10-14', '2026-11-14', '2026-12-14']), { bills: [{ id: 'netflix', name: 'Netflix', from: ['s1'] }] });
  assert.deepEqual(problems, []);
  const b = of(memory, 'netflix');
  assert.deepEqual([b.kind, b.group, b.every, b.pays, b.amount, b.next, b.varies, b.url], ['sub', 'TV & music', 'month', 'auto', 17.99, '2027-01-14', false, 'https://www.netflix.com/account']);
  assert.deepEqual(b.notes.map(x => [x.kind, x.was, x.to]), [['up', 15.49, 17.99]]);
});

test('an amount, a day, an ending or a card that is not in the email is refused', () => {
  const m = receipts('Netflix', '17.99', ['2026-12-14']), bad = (more, why) => { const memory = begin(), r = take(memory, m, k => ({ bills: [{ id: 'netflix', name: 'Netflix', from: ['s1'], ...(typeof more === 'function' ? more(k) : more) }] })); assert.match(r.problems.join('\n'), why); assert.equal(r.memory, memory, 'nothing is taken'); };
  bad({ amounts: { m1: 19.99 } }, /19\.99 does not stand in m1/);
  bad({ due: { m1: '2027-01-20' } }, /does not stand in m1/);
  bad({ ended: 'm1' }, /does not say that it was cancelled/);
  bad({ paidFrom: 'Visa ending 9999' }, /numbers that stand in none/);
  bad({ from: ['s7'] }, /"s7" is not in/);
  bad({ from: ['constructor'] }, /"constructor" is not in/);
  bad({ group: 'Fun' }, /"group" must be one of/);
  assert.match(take(begin(), m, { fakes: [{ mail: 'm1', why: 'x' }] }).problems.join(), /does write from/);
});

test('a bill she pays herself: due, overdue, paid on the page, paid by mail', () => {
  const con = (id, d, due, a) => msg(id, 'Con Edison <billing@coned.com>', 'Your Con Edison bill is ready', `Amount due: $${a}. Due date: ${due}.`, d);
  const mails = [con('c1', '2026-10-18', 'November 5, 2026', '96.10'), con('c2', '2026-11-17', 'December 5, 2026', '104.75'), con('c3', '2026-12-18', 'January 5, 2027', '118.40')];
  const first = take(begin(), mails, { bills: [{ id: 'con-edison', name: 'Con Edison', kind: 'bill', group: 'Home', from: ['s1'], pays: 'me' }] }).memory;
  let b = of(first, 'con-edison');
  assert.deepEqual([b.next, b.amount, b.pays, b.varies, b.every], ['2027-01-05', 118.4, 'me', true, 'month']);
  // On the page: paid. The next one is a month on, and only roughly known.
  const paid = begin(rememberBills(first, NOW), { 'con-edison': { on: 5, paid: [{ due: '2027-01-05', on: '2026-12-29', a: 118.4 }] } });
  b = of(paid, 'con-edison');
  assert.deepEqual([b.next, b.est, b.paidOn], ['2027-02-05', true, '2026-12-29']);
  assert.equal(b.past.filter(p => p[1] === 118.4).length, 1, 'counted once');
  // The same entry read again changes nothing.
  assert.equal(of(begin(rememberBills(paid, NOW), { 'con-edison': { on: 5, paid: [{ due: '2027-01-05', on: '2026-12-29', a: 118.4 }] } }), 'con-edison').past.length, b.past.length);
  // By mail: a receipt settles it as well.
  const mailed = take(structuredClone(first), [msg('c4', 'Con Edison <billing@coned.com>', 'Thank you for your payment', 'We received your payment of $118.40.', '2026-12-28')], { bills: [{ id: 'con-edison', from: ['s1'] }] }).memory;
  assert.equal(of(mailed, 'con-edison').next, '2027-02-05');
});

test('the company and the bank report one payment: it counts once', () => {
  const alerts = ['2026-10-15', '2026-11-15', '2026-12-15'].map((d, i) => msg(`a${i}`, 'Chase <no.reply.alerts@chase.com>', 'Your $11.99 transaction with SPOTIFY USA', 'You made a $11.99 transaction with SPOTIFY USA.', d));
  const { memory, f } = take(begin(), [...receipts('Spotify', '11.99', ['2026-10-14', '2026-11-14', '2026-12-14']), ...alerts], { bills: [{ id: 'spotify', name: 'Spotify', from: ['s1', 'a1'] }] });
  assert.match(f.text, /a1 SPOTIFY USA/);
  assert.equal(of(memory, 'spotify').past.length, 3);
  // The next alert is taken by itself.
  const later = begin(rememberBills(memory, NOW));
  findBills(later, [msg('a9', 'Chase <no.reply.alerts@chase.com>', 'Your $11.99 transaction with SPOTIFY USA', 'x', '2026-12-28')], { now: NOW });
  assert.equal(of(later, 'spotify').past.length, 4);
});

test('alerts: what repeats is shown, groceries are not', () => {
  const alert = (who, a, d, i) => msg(`${who}${i}`, 'Chase <no.reply.alerts@chase.com>', 'Alert', `You made a $${a} transaction with ${who} on it.`, d);
  const { f } = take(begin(), [...['2026-10-01', '2026-11-01', '2026-12-01'].map((d, i) => alert('PLANET FIT CLUB', '15.00', d, i)), ...['2026-12-01', '2026-12-03', '2026-12-09', '2026-12-15'].map((d, i) => alert('SHOPRITE', `${40 + i * 23}.10`, d, i))], {});
  assert.match(f.text, /PLANET FIT CLUB: .*\(a month\)/); assert.ok(!f.text.includes('SHOPRITE'));
});

test('one Apple receipt with several apps', () => {
  const apple = d => msg(`ap${d}`, 'Apple <no_reply@email.apple.com>', 'Your receipt from Apple.', 'iCloud+ with 200 GB $2.99 Monthly\nCalm Premium $14.99 Monthly\nTOTAL $17.98', d);
  const { memory, problems, f } = take(begin(), [apple('2026-11-20'), apple('2026-12-20')], { bills: [{ id: 'icloud', name: 'iCloud+', from: ['m1', 'm2'], amounts: { m1: 2.99, m2: 2.99 } }, { id: 'calm', name: 'Calm', from: ['m1', 'm2'], amounts: { m1: 14.99, m2: 14.99 } }] });
  assert.deepEqual(problems, []);
  assert.match(f.text, /sends for many companies/);
  assert.deepEqual([of(memory, 'icloud').amount, of(memory, 'calm').amount, of(memory, 'icloud').via], [2.99, 14.99, 'receipt']);
});

test('a trial, a failed payment, an ending, and a charge after it', () => {
  const { memory } = take(begin(), [
    msg('t1', 'Canva <hi@canva.com>', 'Your free trial ends soon', 'Your free trial ends on January 6, 2027. After that you will be charged $15.00 per month.', '2026-12-28'),
    msg('f1', 'Dropbox <no-reply@dropbox.com>', 'Payment failed', 'We were unable to process your payment of $11.99 for this month. Billed monthly.', '2026-12-27'),
    ...receipts('Hulu', '18.99', ['2026-10-02', '2026-11-02']), msg('h9', 'Hulu <info@hulu.com>', 'Your subscription has been cancelled', 'You have cancelled Hulu.', '2026-11-20')
  ], k => ({ bills: [{ id: 'canva', name: 'Canva', kind: 'sub', from: [k.t1] }, { id: 'dropbox', name: 'Dropbox', from: [k.f1] }, { id: 'hulu', name: 'Hulu', from: [k.Hulu], ended: k.h9 }] }));
  assert.deepEqual(of(memory, 'canva').notes.map(x => x.kind), ['trial']);
  assert.deepEqual([of(memory, 'canva').next, of(memory, 'canva').amount, of(memory, 'canva').every], ['2027-01-06', 15, 'month']);
  assert.deepEqual(of(memory, 'dropbox').notes.map(x => x.kind), ['failed']);
  assert.deepEqual([of(memory, 'hulu').state, of(memory, 'hulu').endedOn], ['ended', '2026-11-20']);
  const back = take(memory, receipts('Hulu', '18.99', ['2026-12-22']).map(m => ({ ...m, gmailMessageId: 'h22' })), { bills: [{ id: 'hulu', from: ['s1'] }] }).memory;
  assert.deepEqual([of(back, 'hulu').state, of(back, 'hulu').notes[0].kind], ['', 'again']);
});

test('a bill that did not come is named, then asked about, and one that stopped long ago is ended', () => {
  const quiet = days => take(begin(), receipts('Hulu', '18.99', days), { bills: [{ id: 'hulu', name: 'Hulu', from: ['s1'] }] }).memory;
  assert.equal(of(quiet(['2026-09-14', '2026-10-14', '2026-11-14']), 'hulu').notes[0].kind, 'quiet');
  assert.equal(of(quiet(['2026-08-20', '2026-09-20']), 'hulu').state, 'ended');
  assert.ok(of(quiet(['2026-08-20', '2026-09-20']), 'hulu').guess, 'and the page says that this is a guess');
});

test('how often and who pays are asked where the mail does not say', () => {
  const { memory, told } = take(begin(), [msg('w1', 'Village Water <office@villagewater.example>', 'Water bill', 'Balance due $64.10. Due January 20, 2027.', '2026-12-27')], { bills: [{ id: 'water', name: 'Village Water', kind: 'bill', group: 'Home', from: ['s1'], every: 'quarter', pays: 'auto' }] });
  assert.deepEqual(of(memory, 'water').notes.map(x => x.kind), ['every', 'pays']);
  assert.equal(told.length, 2);
  const b = of(begin(rememberBills(memory, NOW), { water: { on: 9, say_every: 'quarter', say_pays: 'me' } }), 'water');
  assert.deepEqual([b.every, b.pays, b.next, b.notes.length], ['quarter', 'me', '2027-01-20', 0]);
});

test('what she says wins over what the mail seems to show, and "not a bill" stays away', () => {
  const first = take(begin(), receipts('Netflix', '17.99', ['2026-11-14', '2026-12-14']), { bills: [{ id: 'netflix', name: 'Netflix', from: ['s1'] }] }).memory;
  const own = begin(rememberBills(first, NOW), { netflix: { on: 9, typed: 1, name: 'Netflix (mine)', every: 'month', pays: 'auto', kind: 'bill', group: 'Home', amount: 17.99, url: 'https://example.com/x' } });
  const next = take(own, receipts('Netflix', '17.99', ['2026-12-28']).map(m => ({ ...m, gmailMessageId: 'n9' })), { bills: [{ id: 'netflix', name: 'Netflix', kind: 'sub', group: 'TV & music', from: ['s1'] }] }).memory;
  assert.deepEqual([of(next, 'netflix').name, of(next, 'netflix').kind, of(next, 'netflix').group, of(next, 'netflix').url], ['Netflix (mine)', 'bill', 'Home', 'https://example.com/x']);
  const no = begin(rememberBills(next, NOW), { netflix: { on: 99, state: 'no' } });
  const tried = take(no, receipts('Netflix', '17.99', ['2026-12-29']).map(m => ({ ...m, gmailMessageId: 'n10' })), { bills: [{ id: 'netflix', from: ['s1'] }] });
  assert.equal(of(tried.memory, 'netflix').state, 'no');
});

test('typed in by hand: no mail needed, the 31st, and it moves on by itself', () => {
  const said = { 'mine-1': { on: 1, typed: 1, name: 'Rent', kind: 'bill', group: 'Home', amount: 1200, every: 'month', next: '2027-01-01', pays: 'me' }, 'mine-2': { on: 1, typed: 1, name: 'Gym', kind: 'sub', amount: 30, every: 'month', next: '2026-10-31', pays: 'auto' } };
  const m = begin(undefined, said);
  assert.deepEqual([of(m, 'mine-1').next, of(m, 'mine-1').via], ['2027-01-01', 'hand']);
  assert.deepEqual([of(m, 'mine-2').next, of(m, 'mine-2').past.length], ['2026-12-31', 2]);
  assert.equal(round('2027-01-31', 'month'), '2027-02-28');
  assert.equal(round('2027-02-28', 'month', '2027-01-31'), '2027-03-31');
  assert.equal(of(begin(rememberBills(m, NOW), said), 'mine-2').past.length, 2, 'reading it twice counts nothing twice');
});

test('a paper bill: a photo is read once, what she wrote stays, and it asks whether it is right', () => {
  const file = [{ id: 'asset-12345678', name: 'water.jpg', type: 'image/jpeg', size: 5 }];
  const m = begin(undefined, { 'paper-1': { on: 1, paper: 'bill', files: file, name: 'Town water' }, 'paper-2': { on: 1, paper: 'statement', files: [{ ...file[0], id: 'asset-87654321' }] }, 'paper-3': { on: 1, paper: 'bill', files: [{ ...file[0], id: 'asset-11112222' }] } });
  assert.equal(m.papers.length, 3); assert.equal(m.list.length, 0);
  assert.equal(billsForPage(structuredClone(m), { now: NOW }).papers.length, 3);
  const r = takeBilled(m, { paper: [{ id: 'paper-1', name: 'Lakeside', amount: 64.1, due: '2027-01-20', kind: 'bill', group: 'Home' }, { id: 'paper-2', found: [{ name: 'Spotify', amount: 11.99, date: '2026-12-03' }] }, { id: 'paper-3', unreadable: true }] }, {}, { now: NOW });
  assert.deepEqual(r.problems, []);
  const b = of(r.memory, 'paper-1');
  assert.deepEqual([b.name, b.amount, b.next, b.every, b.pays, b.via, b.notes[0].kind], ['Town water', 64.1, '2027-01-20', 'once', 'me', 'paper', 'photo']);
  assert.deepEqual([of(r.memory, 'spotify').state, of(r.memory, 'spotify').notes[0].kind], ['ask', 'statement'], 'not counted until she says so');
  const page = billsForPage(structuredClone(r.memory), { now: NOW });
  assert.deepEqual([page.papers.length, page.papers[0].unread, page.old], [1, true, ['asset-87654321']], 'the statement is removed once read');
  // Her page keeps what she added for some weeks. What was read already is not waiting again.
  const next = begin(rememberBills(r.memory, NOW), { 'paper-1': { on: 1, paper: 'bill', files: file, name: 'Town water' }, 'paper-2': { on: 1, paper: 'statement', files: [{ ...file[0], id: 'asset-87654321' }] } });
  assert.deepEqual([next.papers.map(p => p.id), of(next, 'paper-1').amount], [['paper-3'], 64.1]);
  // Typed in after all: the photo that could not be read goes with it.
  const typed = begin(rememberBills(r.memory, NOW), { 'paper-3': { on: 7, typed: 1, paper: 'bill', files: file, name: 'Fuel', amount: 300, next: '2027-01-15', every: 'once', pays: 'me' } });
  assert.deepEqual([typed.papers.length, of(typed, 'paper-3').amount, of(typed, 'paper-3').via], [0, 300, 'paper']);
  const done = begin(rememberBills(typed, NOW), { 'paper-3': { on: 8, paid: [{ due: '2027-01-15', on: '2026-12-29', a: 300 }] } });
  assert.deepEqual([of(done, 'paper-3').state, of(done, 'paper-3').done, of(done, 'paper-3').past.length], ['ended', true, 1]);
  for (const bad of [{ id: 'paper-9', name: 'x' }, { id: 'paper-1', name: 'x', amount: '64' }, { id: 'paper-1', name: 'x', due: 'soon' }]) assert.ok(takeBilled(m, { paper: [bad] }, {}, { now: NOW }).problems.length);
});

test('two that do the same job, once', () => {
  const m = take(begin(), [...receipts('Spotify', '11.99', ['2026-11-14', '2026-12-14']), msg('y1', 'YouTube <no-reply@youtube.com>', 'Your YouTube Premium receipt', 'Thank you for your payment. Total $13.99 a month', '2026-12-10')], k => ({ bills: [{ id: 'spotify', name: 'Spotify', from: [k.Spotify] }, { id: 'youtube-premium', name: 'YouTube Premium', from: [k.YouTube] }] })).memory;
  assert.deepEqual(billsForPage(structuredClone(m), { now: NOW }).alike.map(a => [a.bills.length, a.why]), [[2, 'Both play music.']]);
  const both = begin(rememberBills(m, NOW), { '*': { on: 3, seen: ['alike:spotify+youtube-premium'] } });
  assert.deepEqual(billsForPage(both, { now: NOW }).alike, []);
});

test('odd answers and odd entries do not break it', () => {
  const m = begin(undefined, { '*': { on: 1 }, 'x"><b': { on: 1, name: 'x' }, a: { on: 1, typed: 1, name: 'A', amount: -5, every: 'sometimes', next: '2027-02-31', url: 'javascript:alert(1)' }, b: null, c: { on: 1, state: 'ended' } });
  assert.deepEqual(m.list.map(b => [b.id, b.amount, b.every, b.next, b.url]), [['a', undefined, '', '', '']]);
  for (const answer of [{}, { bills: null }, { bills: 'x' }, { bills: [null, 3, {}] }, { no: ['zz'] }, { alike: [{ bills: ['a'] }] }, { fakes: [{}] }, { paper: [null] }]) assert.doesNotThrow(() => takeBilled(m, answer, {}, { now: NOW }));
  assert.doesNotThrow(() => settle({ id: 'e', name: 'E', marks: [], every: '', pays: '' }, '2026-12-29'));
});

test('a whole run: nothing before it is switched on, one look back, then only what is new', () => {
  const { node, received, tmp, run, read } = shop, briefFile = path.join(tmp, 'brief.json');
  const search = (query, threads) => ({ tool: 'mcp__Gmail__search_threads', input: { query, pageSize: 50 }, says: { threads } });
  const calendar = { summary: maria.email, events: [] };
  const joan = mail('Joan Reyes <joan@farm.example>', 'Fence quote', 'The fence comes to $1,250. Can you tell me by Friday?', ago(0.5), { labels: ['INBOX'] });
  const fresh = mail('Con Edison <billing@coned.com>', 'Your Con Edison bill is ready', `Amount due: $118.40. Due date: ${inWords(now + 5 * DAY)}.`, ago(0.4));
  const old = [1, 2, 3, 4, 5, 6].map(i => mail('Netflix <info@account.netflix.com>', 'Your Netflix receipt', 'Thank you for your payment. Total: $17.99', ago(i * 30.4)));
  const short = mail('Con Edison <billing@coned.com>', 'Your Con Edison bill is ready', 'Your bill is ready to view.', ago(26), { full: false });
  const brief = () => { fs.writeFileSync(briefFile, JSON.stringify({ bottomLine: 'A practice day.', quiet: true, items: [], otherDevelopments: [], otherActions: [], setAside: [] })); node('merge-narrative', briefFile); run('npm', ['run', '--silent', 'build']); node('run-state-update'); node('save-memory'); freshStart(shop); };
  const sort = () => { const s = read('sort.md'), ids = [...s.matchAll(/^- ([\w-]+): /gm)].map(m => m[1]), list = [...s.matchAll(/^(s\w+) \| /gm)].map(m => m[1]); fs.writeFileSync(path.join(tmp, 'sorted.json'), JSON.stringify({ ...(list.length && { [ids[0]]: list }), lines: Object.fromEntries([...s.matchAll(/^## (s\w+) /gm)].map(m => [m[1], 'Joan asks about the fence and wants to hear by Friday what to do.'])) })); if (list.length || /^## s\w+ /m.test(s)) node('sort-mail', path.join(tmp, 'sorted.json')); };
  const data = () => JSON.parse(shop.page().match(/id="bills-data">([\s\S]*?)<\/script>/)[1]);

  received([search('newer_than:2d', [joan, fresh]), calendar], {});
  node('save-connector-results', '--fresh');
  let log = node('run-full-briefing');
  assert.ok(!/BILLS/.test(log), 'nothing about bills before it is switched on');
  sort(); brief();
  assert.equal(data().on, false);

  const chosen = { bills: { on: true, at: iso(now) }, 'log-bills': { from: 0, list: [{ id: 'mine-1', at: now, value: { on: now, typed: 1, name: 'Rent', kind: 'bill', group: 'Home', amount: 1200, every: 'month', next: dayOf(now + 3 * DAY), pays: 'me' } }] } };
  received([search('newer_than:2d', [joan, fresh]), calendar], chosen);
  node('save-connector-results', '--fresh');
  assert.match(node('run-full-briefing'), /BILLS LOOK BACK/);
  received([search('newer_than:2d', [joan, fresh]), calendar, search('newer_than:400d subject:(bill OR receipt)', [...old, short, fresh])], chosen);
  assert.match(node('save-connector-results'), /1 of older mail for the bills/);
  log = node('run-full-briefing');
  assert.match(log, new RegExp(`FURTHER DOWN.*${short.id}`));
  assert.ok(!read('threads.md').includes('Netflix'), 'old mail is no news');
  assert.match(read('threads.md'), /Rent, \$1,200, by/);
  received([search('newer_than:2d', [joan, fresh]), calendar, search('newer_than:400d subject:(bill OR receipt)', [...old, short, fresh]),
    { tool: 'mcp__Gmail__get_thread', input: { threadId: short.id }, says: { id: short.id, messages: [{ ...short.messages[0], plaintextBody: `Amount due: $96.10. Due date: ${inWords(ago(20))}.` }] } }], chosen);
  node('save-connector-results');
  log = node('run-full-briefing');
  assert.ok(!/FURTHER DOWN/.test(log)); assert.match(log, /BILLS 8 messages/);
  const file = read('bills.md'), tag = who => file.match(new RegExp(`### (s\\d+) ${who}`))[1], billed = path.join(tmp, 'billed.json');
  fs.writeFileSync(billed, JSON.stringify({ bills: [{ id: 'netflix', name: 'Netflix', from: [tag('Netflix')], amounts: { m1: 3 } }] }));
  assert.throws(() => node('bills', billed), /BILLS NOT USED/);
  fs.writeFileSync(billed, JSON.stringify({ bills: [{ id: 'netflix', name: 'Netflix', from: [tag('Netflix')] }, { id: 'con-edison', name: 'Con Edison', from: [tag('Con Edison')], pays: 'me' }] }));
  assert.match(node('bills', billed), /Bills: 3 on the page, 1 of them subscriptions/);
  assert.match(node('bills', billed), /Bills: 3 on the page/, 'and once more gives the same');
  sort(); brief();
  const page = data(), con = page.list.find(b => b.id === 'con-edison');
  assert.deepEqual([page.on, page.list.length, page.looked], [true, 3, dayOf(now)]);
  assert.deepEqual([con.amount, con.next, con.past.length], [118.4, dayOf(now + 5 * DAY), 1]);

  // The next day: remembered, no second look back, nothing asked twice.
  received([search('newer_than:2d', [joan, fresh]), calendar], chosen);
  node('save-connector-results', '--fresh');
  log = node('run-full-briefing');
  assert.ok(!/LOOK BACK/.test(log)); assert.match(log, /BILLS: nothing new/);
  sort(); brief();
  assert.equal(data().list.length, 3);
  // An update keeps them, and does not look for new ones.
  received([search('newer_than:2d', [joan, fresh, mail('Tomas <tomas@seed.example>', 'Clover', 'Do you still want the clover?', now + 1000, { labels: ['INBOX'] })]), calendar], chosen);
  node('save-connector-results', '--fresh');
  assert.ok(!/BILLS/.test(node('run-full-briefing', '--update')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(shop.work, 'briefing.json'), 'utf8')).sections.bills.list.length, 3);
  // Off: gone from the page and from the memory.
  received([search('newer_than:2d', [joan, fresh]), calendar], { bills: { on: false } });
  node('save-connector-results', '--fresh');
  assert.ok(!/BILLS/.test(node('run-full-briefing')));
  assert.deepEqual(JSON.parse(read('briefing-state-update.json')).bills.list, []);
});
