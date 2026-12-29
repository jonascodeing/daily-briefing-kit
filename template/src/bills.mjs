/**
 * Bills and subscriptions: found in the mail, remembered, and shown on the page at #bills
 * (page/bills.js). It works only for someone who switched it on there, since it looks through a
 * year of mail once to find what comes every year. Without mail it still keeps what is typed in
 * and photographed.
 *
 * How one gets here. The gather step picks out what may be a bill (bill-mail.mjs reads each one)
 * and writes it down for the agent in BILLS_FILE. The agent says what belongs together and what is
 * no bill at all. This script then looks up every amount and day in the email it is said to come
 * from, and refuses what does not stand there. What cannot be known, such as whether something is
 * paid by itself, is asked on the page and never assumed.
 *
 * What {{NAME}} says on the page wins over what the mail seems to show.
 *
 *   node src/bills.mjs [/tmp/billed.json]   takes the agent's answer into the page and the memory
 */
import './trouble.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BY_ITSELF, alertOf, amountsIn, everyIn, mayBeBill, readBill, saysAmount, saysDay, saysEnded, wordsOf } from './bill-mail.mjs';
import { BILLERS, DOES, GROUPS, HOW_TO, billerFrom, billerNamed, forOthers, isBank, pageOf, sameName, siteOf } from './billers.mjs';
import { addressesIn } from './continuity.mjs';
import { displayName } from './refs.mjs';
import { addDays, daysBetween, localDate, monthDay } from './when.mjs';

export const BILLS_FILE = '/tmp/bills.md', EVIDENCE = '/tmp/bills.json', LOOK_BACK_DIR = process.env.CONNECTOR_BILLS_FILE || '/tmp/connector-bills';
const EVERY = { week: 7, month: 30.4, quarter: 91.3, half: 182.6, year: 365.25, once: 0 };
const WORDS = { week: 'a week', month: 'a month', quarter: 'every 3 months', half: 'every 6 months', year: 'a year', once: 'once' };
const GRACE = { week: 4, month: 8, quarter: 15, half: 21 };
const MOST_MARKS = 90, MOST_MAIL = 700, SEEN_DAYS = 20;
const oneLine = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t; };
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && addDays(s, 0) === s;
const isAmount = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e6;
const cents = n => Math.round(n * 100) / 100;
const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\+/g, 'plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export const money = (n, cur = '$') => `${cur}${Number(n).toLocaleString('en-US', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {})}`;

/** The same day one round later. The 31st is the last day of a shorter month. */
export function round(date, every, from) {
  from ||= date;
  if (every === 'week') return addDays(date, 7);
  const day = +from.slice(8), d = new Date(`${date.slice(0, 8)}01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + ({ month: 1, quarter: 3, half: 6, year: 12 }[every] || 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return `${d.toISOString().slice(0, 8)}${String(Math.min(day, last)).padStart(2, '0')}`;
}

// ── what is remembered ───────────────────────────────────────────────────────
// { on, looked, list, seen, heard, no, fakes, papers, read, old, gone, alike }. A bill in `list` has the words the
// page shows, and `marks`: each payment and each due day that is known, { d, a, k, h, m }.
const fresh = () => ({ on: false, looked: '', list: [], seen: {}, heard: {}, no: [], fakes: [], papers: [] });

/** The memory with what was changed on the page since. `docs`: what the page's store holds, `said`: the entries of page/bills.js. */
export function startBills(memory, { docs = {}, said = new Map(), now = new Date() } = {}) {
  const had = { ...fresh(), ...memory }, choice = docs.bills;
  const on = typeof choice?.on === 'boolean' ? choice.on : Boolean(had.on);
  // Switched off means forgotten, too.
  if (!on) return fresh();
  const m = structuredClone({ ...had, on }), today = localDate(now.getTime());
  for (const [id, v] of said) if (v && typeof v === 'object') takeSaid(m, id, v, today);
  for (const b of m.list) settle(b, today);
  return m;
}

const files = list => (Array.isArray(list) ? list : []).filter(f => /^[\w-]{8,64}$/.test(f?.id || '')).slice(0, 6).map(f => ({ id: f.id, name: oneLine(f.name, 120), type: oneLine(f.type, 80), size: Number(f.size) || 0 }));

/** One entry of the page: a change to a bill, a new one, or a photo to be read. */
function takeSaid(m, id, v, today) {
  if (id === '*') { m.gone = [...new Set([...(m.gone || []), ...(Array.isArray(v.seen) ? v.seen.map(String) : [])])].slice(-200); return; }
  if (!/^[a-z0-9-]{1,60}$/.test(id)) return;
  let b = m.list.find(x => x.id === id);
  if (b && (b.on || 0) >= (v.on || 0)) return;
  const paper = v.paper && files(v.files);
  if (!b) {
    if (m.became?.[id] || m.read?.some(r => r.id === id)) return; // read already
    if (v.state === 'no' || m.papers.some(p => p.id === id && p.on >= (v.on || 0))) { m.papers = m.papers.filter(p => p.id !== id || v.state !== 'no'); return; }
    // A photo without the words for it is read first.
    if (paper?.length && (v.paper === 'statement' || !v.name || !isAmount(v.amount))) {
      m.papers = [...m.papers.filter(p => p.id !== id), { id, what: v.paper === 'statement' ? 'statement' : 'bill', files: paper, on: v.on || 0, tries: 0, said: Object.fromEntries(['name', 'amount', 'next', 'every', 'pays', 'group', 'kind', 'url'].filter(k => v[k]).map(k => [k, v[k]])) }].slice(-20);
      return;
    }
    if (!oneLine(v.name, 60)) return;
    m.papers = m.papers.filter(p => p.id !== id);
    b = { id, name: oneLine(v.name, 60), kind: 'bill', group: 'Other', every: '', pays: '', via: paper?.length ? 'paper' : 'hand', marks: [], seen: [], made: today };
    m.list.push(b);
  }
  b.on = v.on || 0;
  b.mine ||= {};
  if (v.typed) {
    for (const [k, ok] of Object.entries({ name: oneLine(v.name, 60), kind: ['bill', 'sub'].includes(v.kind), every: v.every in EVERY, pays: ['auto', 'me'].includes(v.pays), group: GROUPS.includes(v.group) })) if (ok) b.mine[k] = b[k] = k === 'name' ? ok : v[k];
    if (typeof v.varies === 'boolean') b.mine.varies = b.varies = v.varies;
    if (typeof v.url === 'string') b.mine.url = b.url = /^https?:\/\/[^\s"<>]{4,400}$/.test(v.url) ? v.url : '';
    if (isAmount(v.amount)) { b.amount = v.amount; b.amountAt = today; }
    if (isDay(v.next) && !v.keep) b.anchor = b.day = v.next;
    delete b.check;
  }
  // Two answers the page asks for by themselves.
  for (const k of ['every', 'pays']) if (v[`say_${k}`]) { const x = v[`say_${k}`]; if (k === 'every' ? x in EVERY : ['auto', 'me'].includes(x)) b.mine[k] = b[k] = x; }
  for (const p of Array.isArray(v.paid) ? v.paid.slice(-20) : []) if (isDay(p?.on) && isDay(p.due)) {
    if (!b.marks.some(x => x.for === p.due)) b.marks.push({ d: p.on, k: 'paid', h: 'You said so', for: p.due, ...(isAmount(p.a) && { a: p.a }) });
    if (b.anchor && b.anchor <= p.due) b.anchor = !b.every || b.every === 'once' ? '' : round(p.due, b.every, b.day);
  }
  if (isDay(v.asked)) { b.asked = v.asked; if (isAmount(v.amount)) { b.amount = v.amount; b.amountAt = today; } }
  if (['', 'out', 'ended', 'no', 'ask'].includes(v.state)) { b.state = v.state; b.endedOn = v.state === 'ended' ? (isDay(v.endedOn) ? v.endedOn : today) : ''; if (!v.state) delete b.guess; }
  if (typeof v.task === 'string') b.task = v.task.slice(0, 80);
  if (isDay(v.reminded)) b.reminded = v.reminded;
  if (v.fine) delete b.check;
  if (Array.isArray(v.seen)) b.seen = [...new Set([...(b.seen || []), ...v.seen.map(String)])].slice(-40);
  if (paper?.length) b.files = paper;
}

/** How often something comes, going by the days alone. '' if they do not show it. */
export function everyOf(days) {
  const d = [...new Set(days)].sort(), gaps = d.slice(1).map((x, i) => daysBetween(d[i], x)).filter(n => n > 4);
  if (!gaps.length) return '';
  const mid = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const hit = [['week', 6, 8], ['month', 26, 35], ['quarter', 84, 98], ['half', 172, 192], ['year', 350, 380]].find(([, lo, hi]) => mid >= lo && mid <= hi);
  return hit && gaps.filter(n => n >= hit[1] - 4 && n <= hit[2] + 4).length >= gaps.length * 0.6 ? hit[0] : '';
}

/** Work out what follows from the marks: what it cost, what it costs now, and when it is next. */
export function settle(b, today) {
  const marks = [], near = (x, y, n) => Math.abs(daysBetween(x, y)) <= n, span = EVERY[b.every] || 30.4;
  for (const x of [...(b.marks || [])].sort((p, q) => p.d.localeCompare(q.d) || (p.k === 'due') - (q.k === 'due'))) {
    // The receipt and the bank's alert for one payment, or a bill and its reminders.
    const twin = marks.find(y => y.k === x.k && !(x.for && y.for && x.for !== y.for) && (y.d === x.d || near(y.d, x.d, Math.min(5, span / 3))) && (y.a == null || x.a == null || y.a === x.a || (x.k === 'due' && y.d === x.d)));
    if (twin) { if (twin.a == null || (x.k === 'due' && x.a != null)) twin.a = x.a ?? twin.a; if (x.for) Object.assign(twin, { for: x.for, h: twin.h || x.h }); continue; }
    marks.push({ ...x });
  }
  b.marks = marks.slice(-MOST_MARKS);
  const due = b.marks.filter(x => x.k === 'due'), paid = b.marks.filter(x => x.k === 'paid');
  for (const x of due) delete x.done;
  for (const p of paid) {
    const open = due.filter(x => !x.done && (p.for ? near(x.d, p.for, Math.min(10, span / 3)) : p.d >= (x.s || addDays(x.d, -40)) && daysBetween(x.d, p.d) <= Math.min(25, span * 0.8)));
    const hit = open.find(x => x.a != null && x.a === p.a) || open[0];
    if (hit) { hit.done = 1; if (p.a == null) p.a = hit.a; p.of = hit.d; } else if (p.for) p.of = p.for;
  }
  // What a bill came to, once for each round: its payment if one is known, or else the bill itself.
  b.past = [...paid, ...due.filter(x => !x.done && x.d <= today)].filter(x => x.a != null).sort((p, q) => p.d.localeCompare(q.d)).map(x => [x.d, x.a, x.h || 'Email']);
  const amounts = [...b.past.map(p => p[1]), ...due.filter(x => !x.done && x.d > today && x.a != null).map(x => x.a)], changes = amounts.slice(-6).filter((a, i, l) => i && a !== l[i - 1]).length;
  if (b.mine?.varies == null) b.varies = b.kind === 'bill' ? changes >= 2 : changes >= 3;
  if (b.mine?.every == null && (b.every === '' || b.loose)) { const e = everyOf(b.marks.map(x => x.of || x.d)); if (e) { b.every = e; delete b.loose; } }

  // Something typed in has no emails to go by: its day moves on once it is paid, or by itself.
  const byMail = b.marks.filter(x => x.m), lastMail = byMail.at(-1)?.d || '';
  if (b.anchor && ['email', 'alert', 'receipt'].includes(b.via) && (daysBetween(b.anchor, today) > 10 || (lastMail && daysBetween(b.anchor, lastMail) >= -10))) b.anchor = '';
  for (let i = 0; b.anchor && b.anchor < today && i < 400; i++) {
    if (b.pays === 'me' && daysBetween(b.anchor, today) <= Math.min(21, span * 0.7 || 60)) break;
    if (b.pays !== 'me' && isAmount(b.amount)) { b.marks.push({ d: b.anchor, a: b.amount, k: 'paid', h: 'As you typed it' }); b.past.push([b.anchor, b.amount, 'As you typed it']); }
    if (b.every === 'once' || !b.every) { if (b.every && b.pays !== 'me') b.state = 'ended'; b.anchor = ''; } else b.anchor = round(b.anchor, b.every, b.day || b.anchor);
  }
  // Once a newer bill has come, the one before it is no longer the one to pay.
  const late = b.pays === 'me' ? 21 : 0, open = due.filter(x => !x.done && daysBetween(x.d, today) <= late && !(x.d < today && due.some(y => y.d > x.d))).sort((p, q) => p.d.localeCompare(q.d))[0];
  const last = [...b.marks].sort((p, q) => (p.of || p.d).localeCompare(q.of || q.d)).at(-1);
  b.est = false;
  if (b.anchor) b.next = b.anchor;
  else if (open) b.next = open.d;
  else if (last && b.every && b.every !== 'once') {
    let d = last.of || last.d;
    const day = d;
    for (let i = 0; i < 400 && d <= (last.of || last.d) || d < today; i++) d = round(d, b.every, day);
    b.next = d; b.est = true;
  } else b.next = '';
  const known = [...b.marks].filter(x => x.a != null).sort((p, q) => p.d.localeCompare(q.d)).at(-1);
  if (open?.a != null && !(b.amountAt > (open.s || ''))) b.amount = open.a;
  else if (known && !(b.amountAt >= known.d)) b.amount = known.a;
  if (b.every === 'once' && !b.anchor && !open && paid.length && b.state !== 'no') { b.state = 'ended'; b.endedOn ||= paid.at(-1).d; b.done = true; }
  b.lastOn = b.marks.filter(x => x.d <= today || x.s).map(x => x.k === 'paid' ? x.d : x.s || x.d).sort().at(-1) || '';
  return b;
}

// ── what may be one, for the agent ───────────────────────────────────────────
/** Pick out of the mail what may be a bill. Bank alerts are counted by who charged, and only what repeats is shown. */
export function findBills(memory, messages, { now = new Date() } = {}) {
  const today = localDate(now.getTime()), senders = new Map(), evidence = {}, seen = memory.seen, day = m => localDate(m.internalDate || now.getTime());
  const from = m => (addressesIn(m.from).at(-1) || '').toLowerCase();
  const knownBy = new Map(memory.list.flatMap(b => (b.from || []).map(k => [k, b])));
  const open = [];
  let n = 0, left = 0;
  const some = messages.filter(m => m.gmailMessageId && !seen[m.gmailMessageId]).sort((a, b) => (b.internalDate || 0) - (a.internalDate || 0));
  for (const m of some) {
    const address = from(m), sent = day(m);
    if (!address || daysBetween(sent, today) > 420) continue;
    if (isBank(address)) {
      const a = alertOf(m);
      if (a) {
        const list = memory.heard[a.who] ||= [];
        if (!list.some(x => x[2] === m.gmailMessageId)) list.push([sent, a.n, m.gmailMessageId]);
        seen[m.gmailMessageId] = sent;
        continue;
      }
    }
    const who = oneLine(displayName(m.from) || address, 60), key = `${siteOf(address)}|${slug(who)}`, known = knownBy.get(key);
    if (memory.no.includes(key) || !mayBeBill(m, Boolean(known || billerFrom(address)))) continue;
    if (++n > MOST_MAIL) { left++; continue; }
    const s = senders.get(key) || { key, who, address, known, list: [] };
    senders.set(key, s);
    s.list.push({ m, sent, read: readBill(m, sent) });
  }
  // Those with a name known already are taken without asking again.
  for (const [who, list] of Object.entries(memory.heard)) {
    memory.heard[who] = list.filter(x => daysBetween(x[0], today) <= 420).sort((a, b) => a[0].localeCompare(b[0])).slice(-30);
    if (!memory.heard[who].length) delete memory.heard[who];
  }
  const alerts = [];
  for (const [who, list] of Object.entries(memory.heard)) {
    const b = memory.list.find(x => x.merchant?.includes(who));
    if (b) { for (const [d, a, id] of list) if (!b.marks.some(x => x.m === id)) b.marks.push({ d, a, k: 'paid', h: 'Bank alert', m: id }); continue; }
    if (memory.no.includes(`bank|${who}`)) continue;
    const every = everyOf(list.map(x => x[0])), costs = list.map(x => x[1]), known = memory.list.find(x => who.startsWith(x.name.toLowerCase()) || sameName(x.name, who));
    // The same shop once a week is shopping. The same amount each month is not.
    if (known || (every && every !== 'week' && Math.max(...costs) <= Math.min(...costs) * 1.35)) alerts.push({ who, list, every, known });
  }
  const text = [], lines = [...senders.values()].sort((a, b) => b.list.length - a.list.length || a.who.localeCompare(b.who));
  let sn = 0, mn = 0, an = 0;
  for (const s of lines) {
    const tag = `s${++sn}`, many = forOthers(s.address), refs = [];
    text.push('', `### ${tag} ${s.who} <${s.address}>${s.known ? ` (known: ${s.known.id})` : ''}${many ? ' (sends for many companies: name the messages one by one)' : ''}`);
    s.list.forEach(({ m, sent, read }, i) => {
      const ref = `m${++mn}`, words = wordsOf(m);
      refs.push(ref);
      evidence[ref] = { id: m.gmailMessageId, sent, read, key: s.key, address: s.address, who: s.who, words: words.slice(0, 6000), subject: oneLine(m.subject, 120), account: m.sourceAccount };
      const all = amountsIn(words).filter(a => a.n > 0), more = read.amount == null || many ? [...new Set(all.map(a => money(a.n, a.cur)))].slice(0, 8) : [];
      const said = { paid: 'paid', due: 'to be paid', trial: 'free trial', failed: 'PAYMENT FAILED', ended: 'CANCELLED', refund: 'refund', '': 'unclear' }[read.type];
      text.push(`- ${ref} | ${monthDay(sent)}, ${sent.slice(0, 4)} | ${said}${read.type === 'due' ? (read.on ? ` by ${read.on}` : read.several ? ', several days named' : ', no day found') : read.type === 'trial' && read.on ? ` until ${read.on}` : ''}${read.amount != null ? `, ${money(read.amount, read.cur)}` : ', amount unclear'}${more.length > (read.amount != null ? 1 : 0) ? ` (amounts in it: ${more.join(', ')})` : ''} | ${oneLine(m.subject, 90)}`);
      if (i < (many ? 3 : 1)) text.push(`  “${oneLine(words.slice(String(m.subject || '').length), 420)}”`);
      // The amount often stands only in the full email.
      if (read.amount == null && !m.body && i < 2 && ['due', 'paid', 'trial', ''].includes(read.type)) open.push({ thread: m.gmailThreadId, uri: m.uri || '', account: m.sourceAccount, known: Boolean(s.known), at: m.internalDate || 0 });
    });
    evidence[tag] = { refs, key: s.key, address: s.address, who: s.who };
  }
  if (alerts.length) text.push('', '## Charges that repeat, from the bank’s alerts');
  for (const a of alerts) {
    const tag = `a${++an}`;
    evidence[tag] = { alert: a.who, list: a.list, every: a.every };
    text.push(`- ${tag} ${a.who.toUpperCase()}${a.known ? ` (this may be ${a.known.id})` : ''}: ${a.list.slice(-6).map(([d, x]) => `${money(x)} on ${monthDay(d)}`).join(', ')}${a.every ? ` (${WORDS[a.every]})` : ''}`);
  }
  return { evidence, text: text.join('\n').trim(), count: mn + alerts.length, left, senders: senders.size, open: open.sort((a, b) => b.known - a.known || b.at - a.at) };
}

/** What the agent reads. The rules stand in prompts/routine-prompt.md. */
export function billsText(memory, found) {
  const live = memory.list.filter(b => b.state !== 'no'), out = ['# Bills and subscriptions', '', 'How to answer stands in prompts/routine-prompt.md, "Bills and subscriptions".'];
  if (live.length) out.push('', '## On the page already', ...live.map(b => `- ${b.id}: ${b.name}, ${b.kind === 'sub' ? 'subscription' : 'bill'}, ${b.amount != null ? `${b.varies ? 'about ' : ''}${money(b.amount, b.cur)}` : 'amount not known'}${b.every ? ` ${WORDS[b.every]}` : ', how often is not known'}${b.state === 'ended' ? ', ENDED' : ''}`));
  const no = memory.list.filter(b => b.state === 'no').map(b => b.name);
  if (no.length) out.push('', `{{NAME}} does not want these here, so never list them: ${no.join('; ')}`);
  if (memory.papers.length) out.push('', '## Photos to read', ...memory.papers.map(p => `- ${p.id}: ${p.what === 'statement' ? 'a statement from a bank or card' : 'a paper bill'}${Object.keys(p.said || {}).length ? ` ({{NAME}} wrote: ${Object.entries(p.said).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}. ${p.files.map(f => `read_asset id ${f.id} (${f.name}, ${f.type})`).join('; ')}`));
  if (found.text) out.push('', `## New in the mail${found.left ? ` (${found.left} more were left out)` : ''}`, found.text);
  return `${out.join('\n')}\n`;
}

// ── what the agent says, looked up ───────────────────────────────────────────
const CHECK = { kind: ['bill', 'sub'], every: Object.keys(EVERY), pays: ['auto', 'me', ''], via: ['email', 'alert', 'receipt'] };

/** Take the agent's answer into the memory. Nothing is taken if there are `problems`. */
export function takeBilled(memory, answer, evidence, { now = new Date() } = {}) {
  const m = structuredClone(memory), today = localDate(now.getTime()), problems = [], told = [], used = new Set();
  const wrong = (at, why) => problems.push(`${at}: ${why}`);
  const list = (x, name) => { if (x == null) return []; if (!Array.isArray(x)) { wrong(name, 'must be a list'); return []; } return x; };
  const byId = id => m.list.find(b => b.id === id);

  list(answer.bills, 'bills').forEach((g, i) => {
    const at = `bills[${i}]${g?.id ? ` (${g.id})` : ''}`;
    if (!g || typeof g !== 'object') return wrong(at, 'is not an entry');
    const id = slug(g.id || g.name), name = oneLine(g.name, 60), old = byId(id) || (name && m.list.find(b => sameName(b.name, name)));
    if (!id) return wrong(at, 'needs an "id"');
    if (!old && !name) return wrong(at, 'needs a "name"');
    if (old?.state === 'no') return told.push(`${old.name} is left out: {{NAME}} does not want it here.`);
    for (const k of Object.keys(CHECK)) if (g[k] != null && !CHECK[k].includes(g[k])) wrong(at, `"${k}" must be one of ${CHECK[k].map(x => `"${x}"`).join(', ')}`);
    if (g.group != null && !GROUPS.includes(g.group)) wrong(at, `"group" must be one of ${GROUPS.join(', ')}`);
    const from = list(g.from, `${at}.from`), refs = [], alerts = [];
    for (const f of from) {
      const e = Object.hasOwn(evidence, f) && evidence[f];
      if (!e) wrong(at, `"${f}" is not in ${BILLS_FILE}`);
      else if (e.alert) alerts.push(e);
      else if (e.refs) refs.push(...e.refs);
      else refs.push(f);
    }
    if (!old && !refs.length && !alerts.length) wrong(at, 'needs "from": which messages it is known by');
    const not = new Set(list(g.not, `${at}.not`)), amounts = g.amounts || {}, due = g.due || {}, mine = [...new Set(refs)].filter(r => !not.has(r));
    for (const [what, map] of [['amounts', amounts], ['due', due]]) for (const r of Object.keys(map)) if (!mine.includes(r)) wrong(at, `"${what}" names ${r}, which is not among its messages`);
    for (const r of mine) {
      if (r in amounts && amounts[r] !== null && !saysAmount(evidence[r].words, amounts[r])) wrong(at, `${JSON.stringify(amounts[r])} does not stand in ${r}. Leave it out if the amount is not there`);
      if (r in due && !(isDay(due[r]) && saysDay(evidence[r].words, evidence[r].sent, due[r]))) wrong(at, `the day ${JSON.stringify(due[r])} does not stand in ${r}. Leave it out if none is named`);
    }
    const ended = g.ended == null ? [] : [].concat(g.ended);
    for (const r of ended) if (!evidence[r]?.words || !saysEnded(evidence[r].words)) wrong(at, `${r} does not say that it was cancelled or ended`);
    const says = mine.map(r => evidence[r].words).join('\n');
    if (g.paidFrom && !(oneLine(g.paidFrom, 40).match(/\d{4}/g) || ['']).every(d => says.includes(d))) wrong(at, `"paidFrom" has numbers that stand in none of its messages`);
    if (problems.length) return;

    const b = old || { id, name, kind: 'sub', group: 'Other', every: '', pays: '', via: 'email', marks: [], seen: [], made: today };
    if (!old) m.list.push(b);
    const own = b.mine || {}, set = (k, v) => { if (v != null && v !== '' && own[k] == null) b[k] = v; };
    const first = evidence[mine[0]], known = billerNamed(name || b.name);
    set('name', name); set('kind', g.kind || (!old && known?.kind)); set('group', g.group || (!old && known?.group));
    if (b.via === 'hand' && (mine.length || alerts.length)) { b.via = 'email'; }
    if (!old || g.via) b.via = g.via || (alerts.length && !mine.length ? 'alert' : first && siteOf(first.address) === 'apple.com' ? 'receipt' : 'email');
    if (g.paidFrom) b.card = oneLine(g.paidFrom, 40);
    if (own.url == null && !b.url) b.url = pageOf(b.name, first?.address);
    // A sender who writes for many is not this company's address.
    for (const r of mine) if (!forOthers(evidence[r].address)) b.from = [...new Set([...(b.from || []), evidence[r].key])].slice(-6);
    for (const a of alerts) { b.merchant = [...new Set([...(b.merchant || []), a.alert])].slice(-6); for (const [d, n, x] of a.list) if (!b.marks.some(y => y.m === x)) b.marks.push({ d, a: n, k: 'paid', h: 'Bank alert', m: x }); }
    const wasEnded = b.state === 'ended' && b.endedOn;
    for (const r of mine) {
      used.add(r);
      const e = evidence[r], read = e.read, a = r in amounts ? amounts[r] : read.amount, how = b.via === 'receipt' ? 'Apple receipt' : b.via === 'alert' ? 'Bank alert' : 'Email';
      if (b.marks.some(x => x.m === e.id)) continue;
      if (read.cur && read.cur !== '$') b.cur = read.cur;
      const mark = (k, d, more) => b.marks.push({ d, k, ...(a != null && { a }), h: how, m: e.id, ...more });
      if (ended.includes(r) || read.type === 'refund') continue;
      if (read.type === 'failed') { b.failed = e.sent; continue; }
      const on = due[r] || read.on;
      if (read.type === 'trial' || g.trial === r) { if (isDay(on)) { b.trial = on; mark('due', on, { s: e.sent }); } } else if (r in due || read.type === 'due') { if (isDay(on)) mark('due', on, { s: e.sent }); else mark('due', e.sent, { s: e.sent }); } else if (read.type !== 'ended' && a != null) mark('paid', e.sent);
    }
    // How often: by the days, or by the words of the emails. Otherwise the page asks.
    const byDays = everyOf(b.marks.map(x => x.d)), words = everyIn(says);
    if (own.every == null) {
      if (byDays) { b.every = byDays; delete b.loose; }
      else if (g.every && (g.every === 'once' || words.includes(g.every))) { b.every = g.every; b.loose = g.every !== 'once'; }
      else if (!b.every && words.length === 1) { b.every = words[0]; b.loose = true; }
      else if (g.every && !b.every) told.push(`How often ${b.name} comes stands nowhere, so the page asks.`);
    }
    if (own.pays == null) {
      if (g.pays === 'auto' && (alerts.length || BY_ITSELF.test(says))) b.pays = 'auto';
      else if (g.pays === 'me') b.pays = 'me';
      else if (!b.pays) { if (b.kind === 'sub' || alerts.length) b.pays = 'auto'; else if (g.pays === 'auto') told.push(`Whether ${b.name} is paid by itself stands nowhere, so the page asks.`); }
    }
    b.apart = b.group === 'Card';
    for (const r of ended) { used.add(r); b.state = 'ended'; b.endedOn = evidence[r].sent; delete b.guess; }
    settle(b, today);
    const span = EVERY[b.every] || 0;
    if (!old && b.state !== 'ended' && span && b.lastOn && daysBetween(b.lastOn, today) > span * 2 + 12 && !(b.next >= today && !b.est)) { b.state = 'ended'; b.endedOn = b.lastOn; b.guess = 1; }
    const back = wasEnded && b.marks.filter(x => x.k === 'paid' && x.m && x.d > addDays(wasEnded, 1)).at(-1);
    if (back && !ended.length) { b.state = ''; b.endedOn = ''; b.again = back.d; }
  });

  list(answer.no, 'no').forEach((r, i) => {
    const e = Object.hasOwn(evidence, r) && evidence[r];
    if (!e) return wrong(`no[${i}]`, `"${r}" is not in ${BILLS_FILE}`);
    if (e.alert) m.no.push(`bank|${e.alert}`); else if (e.refs && !forOthers(e.address)) m.no.push(e.key);
  });
  m.no = [...new Set(m.no)].slice(-400);

  list(answer.fakes, 'fakes').forEach((f, i) => {
    const at = `fakes[${i}]`, e = Object.hasOwn(evidence, f?.mail) && evidence[f.mail];
    if (!e?.words) return wrong(at, '"mail" must be one of the messages');
    if (!f.why || String(f.why).length > 300) return wrong(at, 'needs a "why" of one or two sentences');
    if (billerFrom(e.address) || m.list.some(b => b.state !== 'no' && (b.from || []).includes(e.key))) return wrong(at, `${e.address} is the address this company does write from, so it cannot be called a fake`);
    used.add(f.mail);
    if (!m.fakes.some(x => x.id === slug(e.id))) m.fakes.push({ id: slug(e.id), title: `${oneLine(e.subject, 70)}${e.read.amount != null && !e.subject.includes(String(e.read.amount)) ? `, ${money(e.read.amount, e.read.cur)}` : ''}`, why: oneLine(f.why, 300), at: e.sent });
  });
  m.fakes = m.fakes.filter(f => daysBetween(f.at, today) <= 30).slice(-20);

  list(answer.alike, 'alike').forEach((a, i) => {
    const ids = list(a?.bills, `alike[${i}].bills`).map(slug);
    if (ids.length < 2 || ids.some(x => !byId(x))) return wrong(`alike[${i}]`, 'names at least two ids of bills on the page');
    if (!a.why || String(a.why).length > 120) return wrong(`alike[${i}]`, 'needs a short "why"');
    const key = [...ids].sort().join('+');
    m.alike = [...(m.alike || []).filter(x => x.key !== key), { key, bills: ids, why: oneLine(a.why, 120) }].slice(-20);
  });

  list(answer.paper, 'paper').forEach((p, i) => {
    const at = `paper[${i}]`, photo = m.papers.find(x => x.id === p?.id);
    if (!photo) return wrong(at, `"${p?.id}" is not one of the photos to read`);
    const drop = () => { m.papers = m.papers.filter(x => x !== photo); };
    if (p.unreadable) { photo.unread = true; return; }
    if (photo.what === 'statement') {
      list(p.found, `${at}.found`).forEach((f, n) => {
        if (!oneLine(f?.name, 60) || !isAmount(f.amount) || !isDay(f.date) || f.date > today) return wrong(`${at}.found[${n}]`, 'needs a "name", an "amount" as a number and the "date" of the charge');
        if (f.group != null && !GROUPS.includes(f.group)) return wrong(`${at}.found[${n}]`, `"group" must be one of ${GROUPS.join(', ')}`);
        const had = m.list.find(b => sameName(b.name, f.name)), mark = { d: f.date, a: f.amount, k: 'paid', h: 'Your statement' };
        if (had) { had.marks.push(mark); settle(had, today); return; }
        const known = billerNamed(f.name), id = slug(f.name);
        m.list.push(settle({ id: byId(id) ? `${id}-2` : id, name: oneLine(f.name, 60), kind: known?.kind || 'sub', group: f.group || known?.group || 'Other', every: '', pays: 'auto', via: 'statement', url: pageOf(f.name), marks: [mark], seen: [], made: today, state: 'ask' }, today));
      });
      if (!problems.length) { m.old = [...(m.old || []), ...photo.files.map(f => f.id)].slice(-60); m.read = [...(m.read || []), { id: photo.id, found: (p.found || []).length, at: today }].slice(-60); drop(); }
      return;
    }
    const said = photo.said || {}, name = oneLine(said.name || p.name, 60);
    if (!name) return wrong(at, 'needs the "name" on the bill, or "unreadable": true');
    if (p.amount != null && !isAmount(p.amount)) return wrong(at, '"amount" must be a number');
    if (p.due != null && !isDay(p.due)) return wrong(at, '"due" must be a day like 2027-01-31');
    for (const k of ['kind', 'every']) if (p[k] != null && !CHECK[k].includes(p[k])) return wrong(at, `"${k}" must be one of ${CHECK[k].join(', ')}`);
    if (p.group != null && !GROUPS.includes(p.group)) return wrong(at, `"group" must be one of ${GROUPS.join(', ')}`);
    if (problems.length) return;
    const known = billerNamed(name), amount = isAmount(said.amount) ? said.amount : p.amount;
    const b = { id: photo.id, name, kind: said.kind || p.kind || 'bill', group: said.group || p.group || known?.group || 'Other', every: said.every || p.every || 'once', pays: said.pays || 'me', via: 'paper', files: photo.files, url: said.url || known?.url || '', marks: [], seen: [], made: today, on: photo.on, anchor: isDay(said.next) ? said.next : p.due || '', day: isDay(said.next) ? said.next : p.due || '', check: 1, ...(amount != null && { amount, amountAt: today }) };
    // The next one from someone who sent one before goes with it.
    const had = m.list.find(x => x.via === 'paper' && x.state !== 'no' && x.every !== 'once' && sameName(x.name, name));
    if (had) { Object.assign(had, { files: b.files, anchor: b.anchor || had.anchor, day: b.anchor || had.day, check: 1, ...(amount != null && { amount, amountAt: today }) }); m.became = { ...m.became, [photo.id]: had.id }; settle(had, today); } else m.list.push(settle(b, today));
    drop();
  });

  if (problems.length) return { memory, problems, told };
  for (const e of Object.values(evidence)) if (e.words) m.seen[e.id] = e.sent;
  return { memory: m, problems, told, used: used.size };
}

/** What is kept for the next run: without what only this one needed. */
export function rememberBills(m, now = new Date()) {
  const today = localDate(now.getTime());
  return { ...m, seen: Object.fromEntries(Object.entries(m.seen || {}).filter(([, d]) => daysBetween(d, today) <= SEEN_DAYS)), list: m.list.map(({ past, next, est, lastOn, ...b }) => b) };
}

// ── for the page ─────────────────────────────────────────────────────────────
const nth = d => `${+d.slice(8)}${['th', 'st', 'nd', 'rd'][(+d.slice(8) % 100 >> 3 ^ 1) && +d.slice(8) % 10] || 'th'}`;

function notesOf(b, today) {
  const out = [], span = EVERY[b.every], last = b.past.at(-1), prev = b.past.filter(p => p[1] !== last?.[1]).at(-1);
  if (b.state === 'ended' || b.state === 'no') return out;
  if (b.state === 'ask') return [{ kind: 'statement', key: 'statement', on: last?.[0], amount: last?.[1] }];
  if (b.again) out.push({ kind: 'again', key: `again:${b.again}`, on: b.again, amount: last?.[1] });
  if (b.failed && daysBetween(b.failed, today) <= 21 && !b.marks.some(x => x.k === 'paid' && x.d > b.failed)) out.push({ kind: 'failed', key: `failed:${b.failed}`, on: b.failed });
  if (b.check) out.push({ kind: 'photo', key: `photo:${b.files?.[0]?.id || ''}` });
  if (!b.every) out.push({ kind: 'every', key: 'every' });
  if (!b.pays) out.push({ kind: 'pays', key: 'pays' });
  if (b.trial && b.trial >= today) out.push({ kind: 'trial', key: `trial:${b.trial}`, ends: b.trial });
  const due = b.marks.find(x => x.k === 'due' && x.d > today && x.a != null), now = due && last && due.a !== last[1] ? [due.d, due.a] : last, was = due && last && due.a !== last[1] ? last : prev;
  if (!b.varies && now && was && now[1] > was[1] && daysBetween(now[0], today) <= 45 && b.every !== 'once') out.push({ kind: 'up', key: `up:${now[0]}`, was: was[1], to: now[1], since: now[0] });
  if (['email', 'alert', 'receipt'].includes(b.via) && GRACE[b.every] && b.lastOn && b.est) {
    const missed = daysBetween(b.lastOn, today) - span;
    if (missed > GRACE[b.every]) out.push(missed > span * 1.6 ? { kind: 'gone', key: `gone:${b.lastOn}`, last: b.lastOn, amount: last?.[1] } : { kind: 'quiet', key: `quiet:${b.lastOn}`, usual: nth(b.lastOn), last: b.lastOn, amount: last?.[1] });
  }
  if (['year', 'half'].includes(b.every) && b.next >= today && daysBetween(today, b.next) <= 30) out.push({ kind: 'renews', key: `renews:${b.next}` });
  return out;
}

/** The facts page/bills.js draws from. */
export function billsForPage(m, { reads = '', mail = true, now = new Date() } = {}) {
  const today = localDate(now.getTime());
  const known = BILLERS.map(b => [b.name, b.url, b.group, b.kind]);
  if (!m.on) return { on: false, mail, reads, looked: '', list: [], alike: [], fakes: [], papers: [], read: [], became: {}, old: [], known };
  const list = m.list.map(b => {
    settle(b, today);
    const { marks, seen, mine, from, merchant, anchor, amountAt, loose, failed, trial, lastOn, made, guess, again, ...it } = b, paid = marks.filter(x => x.k === 'paid').at(-1);
    return { ...it, every: b.every || '', url: b.url || '', seen: seen || [], past: b.past.slice(-60), notes: b.state === 'no' ? [] : notesOf(b, today), ...(paid && b.pays === 'me' && { paidOn: paid.d }), ...(guess && { guess }), ...(HOW_TO[b.name] && { howTo: HOW_TO[b.name] }) };
  });
  const live = list.filter(b => b.kind === 'sub' && !['ended', 'no', 'ask'].includes(b.state || '')), job = b => billerNamed(b.name)?.does, gone = m.gone || [];
  const alike = Object.keys(DOES).map(does => ({ bills: live.filter(b => job(b) === does).map(b => b.id), why: DOES[does] })).filter(a => a.bills.length > 1)
    .concat((m.alike || []).map(a => ({ bills: a.bills.filter(id => live.some(b => b.id === id)), why: a.why })).filter(a => a.bills.length > 1 && !a.bills.every(id => job(live.find(b => b.id === id)))))
    .map(a => ({ ...a, key: `alike:${[...a.bills].sort().join('+')}` })).filter(a => !gone.includes(a.key));
  // A photo goes once its bill is long paid, and a statement once it was read.
  const done = m.list.filter(b => b.files?.length && (b.state === 'no' || (b.done && daysBetween(b.endedOn || today, today) > 60))).flatMap(b => b.files.map(f => f.id));
  return {
    on: true, mail, reads, looked: m.looked || '', stuck: !m.looked && (m.tries || 0) >= 3, list, alike, became: m.became || {}, old: [...new Set([...(m.old || []), ...done])], read: (m.read || []).map(({ id }) => ({ id })),
    fakes: m.fakes.filter(f => !gone.includes(f.id)).map(({ id, title, why }) => ({ id, title, why })),
    papers: m.papers.map(({ id, what, files: f, unread, on }) => ({ id, what, files: f, unread: Boolean(unread), on })),
    known
  };
}

/** For whoever writes the briefing: what {{NAME}} has to pay himself in the days around it. */
export function billLines(m, { about, now = new Date() }) {
  if (!m.on) return [];
  const today = localDate(now.getTime()), soon = m.list.filter(b => b.pays === 'me' && !b.est && b.next && !['no', 'ended', 'ask'].includes(b.state || '') && daysBetween(about, b.next) <= 7).sort((a, b) => a.next.localeCompare(b.next));
  return ['', '## Bills {{NAME}} pays himself', '', 'Bills have a page of their own, "Bills", which lists them all with their days. So make no story, step or entry in "otherActions" of an ordinary bill or receipt.', '',
    ...(soon.length ? ['One that is overdue or due on the day of this briefing may go in the bottom line.', '', ...soon.map(b => `- ${b.name}${b.amount != null ? `, ${b.varies ? 'about ' : ''}${money(b.amount, b.cur)}` : ''}, ${b.next < today ? `was due ${monthDay(b.next)}, and nothing shows that it was paid` : `by ${monthDay(b.next)}`}`)] : ['Nothing is due in the next week.'])];
}

/** Those he pays himself, for the week at the top of the page. */
export const dueDays = (bills, first, last) => (bills?.on ? bills.list.filter(b => b.pays === 'me' && !b.est && b.next >= first && b.next <= last && !['no', 'ended', 'ask'].includes(b.state || '')).map(b => ({ date: b.next, name: b.name, title: `${b.name}${b.amount != null ? `, ${b.varies ? 'about ' : ''}${money(b.amount, b.cur)}` : ''}` })) : []);

function main() {
  const file = process.argv[2] || '/tmp/billed.json', facts = process.env.BRIEFING_JSON || 'briefing.json', stage = '/tmp/briefing-state-update.json';
  const fail = why => { console.error(`BILLS NOT USED: ${why}`); process.exit(1); };
  const read = (f, why) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (err) { return fail(`${why || `cannot read ${f}`}: ${err.message}`); } };
  const answer = read(file), evidence = read(EVIDENCE, 'run src/run-full-briefing.mjs first'), briefing = read(facts), update = read(stage);
  if (!update.bills?.on) fail('the page for bills is not switched on');
  // The answer always goes on top of what the gather step left, so it can be corrected and taken again.
  const now = new Date(briefing.metadata?.generatedAt || Date.now()), { memory, problems, told } = takeBilled(update.billsBefore || update.bills, answer, evidence, { now });
  if (problems.length) fail(`correct this and run it again:\n  ${problems.slice(0, 15).join('\n  ')}`);
  update.billsBefore ||= update.bills;
  if (memory.looking) { memory.looked = memory.looking; delete memory.looking; }
  update.bills = rememberBills(memory, now);
  briefing.sections.bills = billsForPage(structuredClone(memory), { reads: briefing.sections.bills?.reads, mail: briefing.sections.bills?.mail, now });
  fs.writeFileSync(facts, JSON.stringify(briefing, null, 2));
  fs.writeFileSync(stage, JSON.stringify(update, null, 2));
  for (const t of [...new Set(told)].slice(0, 20)) console.log(t);
  const live = memory.list.filter(b => !['no', 'ended', 'ask'].includes(b.state || ''));
  console.log(`Bills: ${live.length} on the page, ${live.filter(b => b.kind === 'sub').length} of them subscriptions. ${memory.papers.length ? `${memory.papers.length} photos are still to be read.` : ''}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
