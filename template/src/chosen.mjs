/** The memory without what came from something {{NAME}} no longer wants read. */
import { accounts, reads } from './person.mjs';

const CAME_FROM = { email: 'mail', imessage: 'texts', calendar: 'calendar' };

export function onlyChosen(state) {
  const out = { ...state, openTasks: (state.openTasks || []).filter(t => !CAME_FROM[t.origin] || reads(CAME_FROM[t.origin])) };
  if (!reads('texts')) out.names = {};
  else if (!reads('mail')) out.names = Object.fromEntries(Object.entries(state.names || {}).map(([k, { mail, ...e }]) => [k, e]));
  if (!reads('mail')) Object.assign(out, { conversations: {}, sorting: undefined, patterns: undefined, ...(state.bills && { bills: { ...state.bills, looked: '', seen: {}, heard: {}, no: [], fakes: [], list: (state.bills.list || []).filter(b => !['email', 'alert', 'receipt'].includes(b.via)) } }) });
  // The same for one account that was taken away, or whose mail is no longer read. `reading` says what was
  // read at the end of the last run. A project or a bill they keep stays, wherever it came from.
  const now = accounts.flatMap(a => a.reads.map(k => `${k}:${a.email.toLowerCase()}`)), gone = new Set((state.reading || []).filter(k => !now.includes(k)));
  const left = (what, email) => !gone.has(`${what}:${String(email || '').toLowerCase()}`), mail = email => left('mail', email);
  if (gone.size) {
    out.openTasks = out.openTasks.filter(t => mail(t.account));
    out.done = (out.done || []).filter(d => mail(d.account));
    out.conversations = Object.fromEntries(Object.entries(out.conversations || {}).filter(([, c]) => (c.accountsSeen?.length ? c.accountsSeen.some(mail) : mail(c.sourceAccount))));
    out.storylines = Object.fromEntries(Object.entries(out.storylines || {}).filter(([, s]) => mail(s.account)));
    if (out.sorting?.rows) out.sorting = { ...out.sorting, rows: out.sorting.rows.filter(r => mail(r.a)) };
    if (out.lastBrief) out.lastBrief = { ...out.lastBrief, calendar: (out.lastBrief.calendar || []).filter(e => left('calendar', e.calendarId)) };
  }
  if (!reads('calendar') && out.lastBrief) out.lastBrief = { ...out.lastBrief, calendar: [] };
  return { ...out, reading: now };
}
