/**
 * How pressing something is: high, normal or low. One scale for stories, tasks and mail, so that
 * one filter fits all three (page/filter.js).
 *
 * Who decides, in this order:
 *   1. the analysis step: for a story its 1 to 5, for a conversation `matters_most` and `can_wait`
 *      when it sorts the mail (buckets.mjs);
 *   2. plain rules, for what wants an answer and nobody judged: a deadline today or tomorrow, a
 *      sender {{NAME}} always wants to hear about, a subject that says it is urgent;
 *   3. a mailing or a notice that asks nothing is low, and everything else is normal.
 * A rule gives its reason, and the page shows it. What is due by tomorrow is high whoever judged it.
 */
import { askIn } from './asks.mjs';
import { statedDay } from './scheduling.mjs';
import { addDays, dayWord, daysBetween, localDate } from './when.mjs';

export const LEVELS = { high: 'High', normal: 'Normal', low: 'Low' };
export const rankOf = level => ({ high: 0, low: 2 })[level] ?? 1;

// ── a deadline in someone's words ────────────────────────────────────────────
const DAY = '(?:today|tonight|tomorrow|(?:next |this )?(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.? \\d{1,2}(?:st|nd|rd|th)?\\b(?!:)|\\d{1,2}/\\d{1,2}\\b|the \\d{1,2}(?:st|nd|rd|th)\\b)';
const HOUR = '(?:(?:the )?(?:end|close) of (?:the )?(?:day|business)|noon|\\d{1,2}(?::\\d{2})? ?[ap]\\.?m\\.?)';
const BY = new RegExp(`\\b(?:by|before|(?:no|not) later than|due(?: on)?|deadline(?: for [\\w' ]{1,40})?(?: is)?(?: on)?):? (?:${HOUR},? (?:on )?)?(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,? (?=[a-z]{3,9}\\.? \\d))?(${DAY})`, 'gi');
const TONIGHT = /\bby (?:(?:the )?(?:end|close) of (?:the )?(?:day|business)|eod)\b/i;
/** The day is meant for {{NAME}}: something is asked, needed or due. "I will send it by Friday" is not. */
const NEEDED = /\b(?:deadline|due|rsvp|required|must|needs?|needed)\b/i;
const PROMISE = /\b(?:i|we|he|she|they)(?:['’](?:ll|d|m|re)| will| can| could| should| hope| plan| am| are)\b(?![^.?!]*\byou)[^.?!]*\b(?:by|before)\b/i;

function daysIn(text, sentAt) {
  const sent = localDate(sentAt), out = [];
  for (const s of String(text || '').replace(/https?:\/\/\S+/g, ' ').split(/(?<=[.!?])\s+|\n+/).map(x => x.replace(/\s+/g, ' ').trim())) {
    if (PROMISE.test(s) || !(askIn(s) || NEEDED.test(s))) continue;
    const named = [...s.matchAll(BY)].map(m => m[1]);
    // "Next Friday" means one day to some and another to others.
    for (const d of named) if (!/^next /i.test(d)) out.push(statedDay(d, sentAt));
    if (!named.length && TONIGHT.test(s)) out.push(sent);
  }
  return out.filter(d => d && d >= sent && daysBetween(sent, d) <= 120).sort();
}

/**
 * By when an answer is wanted, from what others wrote: { date, time } or null. The newest message
 * that names a day counts, since it may have put it off. `messages` are oldest first: { at, text, mine }.
 */
export function deadlineOf(messages, today) {
  const since = messages.slice(messages.findLastIndex(m => m.mine) + 1);
  for (const m of since.reverse()) {
    const day = m.at ? daysIn(m.text, m.at)[0] : '';
    // Long past, it says nothing any more about what to do first.
    if (day) return daysBetween(day, today) > 7 ? null : { date: day, time: '' };
  }
  return null;
}
export const isSoon = (due, today) => Boolean(due) && due.date <= addDays(today, 1);

// ── who and what ─────────────────────────────────────────────────────────────
const URGENT = /\b(?:urgent(?:ly)?|asap|time[- ]sensitive|past due|overdue|final notice|action required|immediate(?:ly)?)\b/i;
const NOT_URGENT = /\b(?:not|nothing|non|no)[- ](?:urgent|rush|hurry)\b/i;
const NO_NAME = /^(?:The|Your|Our|My|All|Any|New|Dear|From|Team|Info|Mail|Not|And|For)$/;
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether {{NAME}}'s own words under "Always tell me about" name this sender: by address, by where they write from, or by name. */
export function wantsToHear(always, name, email) {
  const words = typeof always === 'string' ? always : '', address = String(email || '').toLowerCase(), from = address.split('@')[1];
  if (!words) return false;
  const has = (x, flags = '') => new RegExp(`(?<![\\p{L}\\p{N}@.-])@?${escape(x)}(?![\\p{L}\\p{N}-])`, `u${flags}`).test(words);
  if ((address && has(address, 'i')) || (from && has(from, 'i'))) return true;
  const full = String(name || '').trim(), first = full.split(/\s+/)[0];
  return (/\s/.test(full) && has(full, 'i')) || (/^\p{Lu}\p{L}{2,}$/u.test(first) && !NO_NAME.test(first) && has(first));
}

/** The level of what a story or a task has a day for, whatever else is known of it. */
const byDay = (due, today, else_) => (isSoon(due, today) ? { level: 'high', why: '' } : else_);

/** @param r a row of the mail list (buckets.mjs) */
export function levelOfMail(r, { today, always = '' }) {
  if (r.h === 'low') return { level: 'low', why: '' };
  if (r.w && isSoon(r.d && { date: r.d }, today)) return { level: 'high', why: r.d < today ? `wanted ${dayWord(r.d, today)}` : `wanted by ${dayWord(r.d, today)}` };
  const why = r.w && wantsToHear(always, r.n, r.e) ? 'you always want to hear from them' : r.w && URGENT.test(r.s) && !NOT_URGENT.test(r.s) ? 'it says it is urgent' : '';
  if (r.h || why) return { level: 'high', why };
  return { level: r.z && !r.w ? 'low' : 'normal', why: '' };
}

/** What the page and the task list ask, for one briefing. */
export function judge({ sections = {}, choices = {}, metadata = {} }) {
  const today = metadata.date, always = choices?.wishes?.always, mail = sections.mail || {};
  const byName = new Map((mail.rows || []).map(r => [r.k, r]));
  const rowOf = names => (names || []).map(n => byName.get(mail.named?.[n])).find(Boolean);
  const ofMail = r => levelOfMail(r, { today, always });
  return {
    rowOf, ofMail,
    /** Whatever is about the mail with one of these names. */
    of: names => { const r = rowOf(names); return r ? ofMail(r) : { level: 'normal', why: '' }; },
    story: (item, due, yours) => {
      if (item.status === 'resolved') return { level: 'low', why: '' };
      const given = Number(item.priority) || 3;
      return byDay(yours && due, today, { level: given >= 4 ? 'high' : given <= 2 ? 'low' : 'normal', why: '' });
    },
    /** A task: one of a story's steps goes by its story, one from mail by that mail, a text by its own words. */
    task: (r, story) => {
      if (story && !isSoon(r.due, today)) return { level: story.level, why: '' };
      const row = rowOf([r.thread, ...(r.aliases || [])]), text = String(r.thread || '').startsWith('imsg:');
      return byDay(r.due, today, row ? ofMail(row)
        : r.high ? { level: 'high', why: 'it says it is urgent' }
          : text && wantsToHear(always, r.who, '') ? { level: 'high', why: 'you always want to hear from them' } : { level: 'normal', why: '' });
    }
  };
}
