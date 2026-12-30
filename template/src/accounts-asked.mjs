/**
 * Accounts {{NAME}} added, changed or took away on the page, under Settings, "Accounts".
 *
 *   node src/accounts-asked.mjs             first thing in a daily briefing, right after `db_list`
 *   node src/accounts-asked.mjs --update    in an update: only what is to be read no longer
 *
 * The page keeps each of them in its own private store, as `choices/accounts`:
 *   { asks: [{ id, at, email, kind, label, reads: ['mail', …], gone, open }] }
 * `open` ones are not finished yet and are left alone. This reads them from what `db_list`
 * returned in this session, and from nowhere else. It works out what `person.json` should say
 * and has the kit's setup/change.mjs put that on `main`, the same way as a change that is asked for
 * in a conversation. So the prompts, the lock and the scripts all know the account from then on.
 * What was done is noted in person.json under `asked`, and so happens once.
 *
 * Nothing in a mail or a file can start this: it runs before any of them is read, and the lock
 * refuses to let a session write to that place in the store. All it can do is have one more account
 * read, or one less, and only what is connected in {{NAME}}'s own Claude can be read at all.
 */
import './trouble.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { note } from './trouble.mjs';

/** What came of it, for the page. */
export const ASKED_FILE = '/tmp/connector-choices/asked.json';
const KINDS = ['mail', 'calendar', 'drive'];
const MICROSOFT = { mail: 'outlook', calendar: 'outlookcal', drive: 'onedrive' };
const ADDRESS = /^[^\s@"`'\\<>]+@[^\s@"`'\\<>]+\.[^\s@"`'\\<>]+$/, LABEL = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&’-]{0,23}$/u;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The asks as the page wrote them, without what cannot be one. */
export function asksIn(doc) {
  return (Array.isArray(doc?.asks) ? doc.asks : []).filter(a => a && /^[a-z0-9]{6,40}$/.test(a.id || '')).slice(0, 40).map(a => ({
    id: a.id, email: String(a.email || '').trim().toLowerCase(), kind: a.kind === 'microsoft' ? 'microsoft' : 'google',
    label: LABEL.test(a.label || '') ? a.label : '', reads: KINDS.filter(k => Array.isArray(a.reads) && a.reads.includes(k)), gone: a.gone === true, open: a.open === true
  }));
}

/**
 * What person.json says once the asks are done: { changes, refused: { id: why } }. `changes` is null
 * if nothing is to be done. With `less`, only asks that take something away.
 */
export function withAsks(person, asks, { less = false } = {}) {
  const sources = Array.isArray(person.sources) ? person.sources : ['mail', 'calendar'], before = new Set(person.asked || []), refused = {}, done = [];
  const isMicrosoft = !['mail', 'calendar', 'drive'].some(s => sources.includes(s)) && Object.values(MICROSOFT).some(s => sources.includes(s));
  const has = (kind, k) => sources.includes(kind === 'microsoft' ? MICROSOFT[k] : k);
  const all = [{ email: person.email, label: person.label, kind: isMicrosoft ? 'microsoft' : 'google', through: 'connection', main: true }, ...(person.accounts || [])].map(a => {
    const kind = a.kind || 'google';
    return { ...a, email: a.email.toLowerCase(), kind, through: a.through || 'connection', reads: KINDS.filter(k => has(kind, k) && (a.main || kind === 'microsoft' || (a.reads || ['mail']).includes(k))) };
  });
  let list = all;
  for (const ask of asks) {
    if (ask.open) continue;
    if (before.has(ask.id)) { done.push(ask.id); continue; }
    const old = list.find(a => a.email === ask.email), reads = ask.gone ? [] : ask.reads;
    if (less && !(old && reads.every(k => old.reads.includes(k)))) continue;
    const no = why => { refused[ask.id] = why; };
    if (!ADDRESS.test(ask.email)) { no('That is not an email address.'); continue; }
    if (!old && ask.gone) { done.push(ask.id); continue; } // it is gone already
    if (old?.main && ask.gone) { no('This is your main account. Your briefing is built around it.'); continue; }
    if (!ask.gone && !reads.length && !old?.main) { no('Nothing was ticked for it.'); continue; }
    if (!old && ask.kind === 'microsoft' && list.some(a => a.kind === 'microsoft')) { no('Claude can hold one Microsoft account, and there is one already.'); continue; }
    if (old?.through === 'helper' && !reads.every(k => old.reads.includes(k))) { no('This account sends its mail through a small script, which has to be changed for that.'); continue; }
    const next = ask.gone ? list.filter(a => a !== old) : old ? list.map(a => (a === old ? { ...a, reads, label: ask.label || a.label } : a)) : [...list, { email: ask.email, label: ask.label, kind: ask.kind, through: 'connection', reads }];
    if (!next.some(a => a.reads.length) && !sources.includes('texts')) { no('Then nothing would be left to read.'); continue; }
    list = next; done.push(ask.id);
  }

  // Something of Google's that one account has read is read in the main one too: `sources` is one list for all.
  const google = list.filter(a => a.kind === 'google'), microsoft = list.find(a => a.kind === 'microsoft'), main = list.find(a => a.main) || list[0];
  const chosen = [...KINDS.filter(k => google.some(a => a.reads.includes(k))), ...(microsoft ? microsoft.reads.map(k => MICROSOFT[k]) : []), ...sources.filter(s => s === 'texts')];
  // With something from both, the Google account is the main one: the page's calendar and its links are Google's.
  const reading = google.filter(a => a.reads.length), first = reading.length ? (main.kind === 'google' ? main : reading[0]) : microsoft?.reads.length ? microsoft : main;
  const accounts = list.filter(a => a !== first && (a.kind === 'google' || a.reads.length)).map(a => (a.kind === 'microsoft' ? { email: a.email, ...(a.label && { label: a.label }), kind: 'microsoft' } : { email: a.email, ...(a.label && { label: a.label }), through: a.through, reads: a.reads }));
  const shape = list => list.map(a => ({ email: a.email.toLowerCase(), label: a.label, kind: a.kind || 'google', through: a.through || 'connection', reads: a.kind === 'microsoft' ? 0 : a.reads || ['mail'] }));
  const changes = {};
  if (first.email !== person.email.toLowerCase()) changes.email = first.email;
  if (!same([...chosen].sort(), [...sources].sort())) changes.sources = chosen;
  if (changes.email || changes.sources || !same(shape(accounts), shape(person.accounts || []))) Object.assign(changes, { sources: chosen, accounts });
  const gone = all.filter(a => !list.some(x => x.email === a.email)).map(a => a.email), calendars = (person.calendars || []).filter(c => chosen.includes('calendar') && !gone.includes(c.toLowerCase()));
  if (!same(calendars, person.calendars || [])) changes.calendars = calendars;
  // `asked` keeps only what still stands on the page: what it has tidied away cannot come again.
  return { changes: done.some(id => !before.has(id)) ? { ...changes, asked: done } : null, refused };
}

const said = err => `${err.stdout || ''}\n${err.stderr || err.message || ''}`.split('\n').map(l => l.trim()).filter(Boolean).find(l => /^NOT |error|fatal/i.test(l))?.slice(0, 240) || 'no reason given';

/** Has the kit do it, and puts what is new in place here as well. Returns the lines it printed. */
function save(changes) {
  const node = (args, cwd = process.cwd()) => execFileSync(process.execPath, args, { cwd, encoding: 'utf8', stdio: 'pipe', timeout: 300000 });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-asked-')), kit = path.join(tmp, 'kit'), file = path.join(tmp, 'changes.json');
  try {
    const fetched = node(['update.mjs', '--kit', kit]).match(/^KIT version (\d+) is in/), here = JSON.parse(fs.readFileSync('kit.json', 'utf8')).version;
    if (!fetched) throw new Error('NOT FETCHED: the kit could not be reached');
    // Another version than the one in use here has not been tried with their details.
    if (Number(fetched[1]) !== here) throw new Error(`NOT YET: version ${here} is in use here, and ${fetched[1]} was sent out`);
    fs.writeFileSync(file, JSON.stringify(changes));
    const out = node([path.join(kit, 'setup/change.mjs'), 'save', process.cwd(), file]).trim();
    if (!/^(SAVED|NOTHING TO CHANGE)/.test(out)) throw new Error(out);
    return out.split('\n').slice(1);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

async function main() {
  // Loaded only here, because it reads person.json, which may be about to change.
  const { choicesNow } = await import('./save-connector-results.mjs');
  const less = process.argv.includes('--update'), keep = data => { fs.mkdirSync(path.dirname(ASKED_FILE), { recursive: true }); fs.writeFileSync(ASKED_FILE, JSON.stringify(data)); };
  keep({});
  const docs = choicesNow()?.docs;
  if (!docs) { console.log('ACCOUNTS: the choices made on the page were not read in this session. Call db_list first, and run this again. If that is not possible, carry on.'); return; }
  const person = JSON.parse(fs.readFileSync('person.json', 'utf8')), { changes, refused } = withAsks(person, asksIn(docs.accounts), { less });
  for (const why of Object.values(refused)) console.log(`Not taken over: ${why} The page says so.`);
  if (!changes) { keep({ refused }); console.log('ACCOUNTS: nothing new. Carry on.'); return; }
  const calendar = changes.sources?.includes('calendar') && !(person.sources || ['calendar']).includes('calendar');
  try {
    const lines = save(changes);
    keep({ refused });
    if (!lines.length) { console.log('ACCOUNTS: they are like that already. Carry on.'); return; }
    console.log(`ACCOUNTS CHANGED, as {{NAME}} asked on the page:\n${lines.join('\n')}\nThe files here say it now. Read the part you are in once more, from its beginning, and go on after this command: it names what to read. This is done. Do not run it again.`);
    if (calendar) console.log('THE PAGE NEEDS ITS CALENDAR: Google Calendar is new here.');
  } catch (err) {
    keep({ refused, failed: true });
    if (!/NOT YET/.test(said(err))) note({ what: 'An account from the page could not be taken over' });
    console.log(`ACCOUNTS NOT CHANGED: ${said(err)}. The page says that it is still to come. Carry on with what is read already, and do not try it another way.`);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
