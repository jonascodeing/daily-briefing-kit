/**
 * What one email says about a bill: how much, by when, and whether it was paid, is still to be
 * paid, starts after a free trial, failed or was cancelled. Only what stands in the email. Where
 * the words leave it open, this says so and the agent decides (bills.mjs), and what the agent
 * says is looked up in the same words again.
 */
import { addDays, daysBetween } from './when.mjs';

const MONEY = /(?:(?:US|CA|AU)?([$€£])\s?|\b(USD|EUR|GBP)\s)(\d{1,3}(?:,\d{3})+|\d{1,7})(\.\d{2})?(?![\d%])|(?<![\d.,$€£])(\d{1,3}(?:,\d{3})+|\d{1,7})(\.\d{2})\s?(USD|EUR|GBP|€)(?![a-z])/g;
const SIGN = { USD: '$', EUR: '€', GBP: '£' };
// How near the words before an amount are to "this is what it costs".
const FIRM = /\b(?:total(?: amount)?(?: (?:due|paid|charged|billed))?|amount(?: (?:due|paid|charged|billed))|balance due|amount|you (?:paid|owe)|new (?:statement )?balance|statement balance|premium)\W{0,24}(?:is|of|was|:)?\W{0,6}$/i;
const NEAR = /\b(?:charged?|billed|bill(?: of| is| for)?|paid|pay(?:ment)?(?: amount)?(?: of| for)?|due|price|costs?|fee|renews? (?:at|for)|then|only|at|for)\W{0,16}$/i;
const NOT = /\b(?:save[sd]?|saving|off|up to|credits?(?: of)?|refund(?:ed)?(?: of)?|discount(?: of)?|minimum(?: (?:payment|amount))?(?: due)?|late (?:fee|charge)(?: of)?|(?:sales |estimated )?tax(?:es)?|shipping|sub-?total|previous balance|last (?:bill|payment)|past due(?: balance)?|limit(?: of| is)?|over|above|more than|gift card)\W{0,14}$/i;
const NOT_AFTER = /^\s*(?:off\b|credit|savings?|discount|cash ?back|gift|limit|or more|bonus|reward)/i;
const AFTER = /^\s*(?:\/\s?(?:mo|month|yr|year)|(?:per|a|each|every) (?:month|year|week)|monthly|annually|yearly|is due|was charged|has been charged|will be charged|(?:transaction|purchase|charge|payment) (?:with|at|to|from))/i;

/** Every amount in the words: { n, cur, firm: -1 to 3 }, in the order they stand there. */
export function amountsIn(text) {
  return [...String(text || '').matchAll(MONEY)].map(m => {
    const before = text.slice(Math.max(0, m.index - 48), m.index).replace(/\s+/g, ' '), after = text.slice(m.index + m[0].length, m.index + m[0].length + 32).replace(/\s+/g, ' ');
    const n = Number(`${(m[3] || m[5]).replace(/,/g, '')}${m[4] || m[6] || ''}`), cur = m[1] || SIGN[m[2] || m[7]] || m[7] || '$';
    return { n, cur, firm: NOT.test(before) || NOT_AFTER.test(after) ? -1 : FIRM.test(before) ? 3 : AFTER.test(after) ? 2 : NEAR.test(before) ? 1 : 0 };
  }).filter(a => a.n < 1e6);
}
/** The one amount the email is about, or null if it could be one of several. */
export function amountOf(text) {
  const all = amountsIn(text).filter(a => a.firm >= 0 && a.n > 0);
  for (const from of [3, 2, 1, 0]) {
    const some = all.filter(a => a.firm >= from), kinds = new Set(some.map(a => `${a.cur}${a.n}`));
    if (kinds.size === 1) return some[0];
    if (kinds.size > 1) return null;
  }
  return null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NAMED = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE = new RegExp(`\\b${NAMED}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(20\\d\\d)\\b)?|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${NAMED}(?:,?\\s+(20\\d\\d)\\b)?|\\b(\\d{1,2})/(\\d{1,2})(?:/(20\\d\\d|\\d\\d))?\\b(?!/)|\\b(20\\d\\d)-(\\d\\d)-(\\d\\d)\\b`, 'gi');
const DUE = /(?:due(?: date| on| by)?|pay(?:able|ment)? (?:is )?(?:by|on|due|date)|(?:charged?|billed|debited|withdrawn|deducted|processed|renew(?:ed|s|al)?|bill|payment|auto-?pay)(?: again)?(?: date| scheduled)?(?: is)?(?: on| for| after| around| or after| set for| will be)*|scheduled for|next (?:billing|payment|charge|bill)(?: date)?|(?:trial|free)[^.\n]{0,40}(?:ends?|expires?|until|through)(?: on)?|ends?(?: on)?|expires?(?: on)?|until|before)\W{0,14}(?:on |is )?(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\.?,? )?$/i;

/** Every day named in the words: { date, due }. One without a year is the one that fits an email sent on `sent`. */
export function datesIn(text, sent) {
  const out = [];
  for (const m of String(text || '').matchAll(DATE)) {
    const month = m[1] ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1 : m[5] ? MONTHS.indexOf(m[5].slice(0, 3).toLowerCase()) + 1 : +(m[7] || m[11]);
    const day = +(m[2] || m[4] || m[8] || m[12]), year = m[3] || m[6] || (m[9] && (m[9].length === 2 ? `20${m[9]}` : m[9])) || m[10];
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;
    const make = y => `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, y = +sent.slice(0, 4);
    const date = year ? make(year) : [y - 1, y, y + 1].map(make).filter(d => daysBetween(sent, d) > -90 && daysBetween(sent, d) < 276)[0];
    if (!date || Number.isNaN(Date.parse(`${date}T12:00:00Z`)) || addDays(date, 0) !== date) continue;
    out.push({ date, due: DUE.test(text.slice(Math.max(0, m.index - 70), m.index).replace(/\s+/g, ' ')) });
  }
  return out;
}

const REFUND = /\brefund(?:ed)?\b/i, FAILED = /\b(?:declined|payment (?:was |has )?(?:not successful|unsuccessful|failed|didn[’']t go through)|(?:unable to|couldn[’']t|could not|can[’']t|cannot|weren[’']t able to|were unable to|problem) (?:process|charge|collect|authorize|with) (?:your|the)?|update your (?:payment|card|billing))/i;
const ENDED = /\b(?:(?:has been|have been|was|is now|successfully|you[’']ve|you have|we[’']ve|we have) cancell?ed|cancell?ation (?:is )?(?:confirmed|confirmation|complete)|confirm(?:ing|ation of)? (?:your |the )?cancell?ation|(?:subscription|membership|plan) (?:has )?(?:ended|expired))\b/i;
const TRIAL = /\b(?:free|trial)\b[^.\n]{0,60}\b(?:trial|ends?|ending|expires?|until|days?)\b/i;
const PAID = /\b(?:payment (?:was |has been |is )?(?:received|successful|posted|confirmed|confirmation|complete|processed)|received your payment|thank(?:s| you) for (?:your )?(?:payment|paying|renewing|subscribing|your purchase)|receipt|you paid|you sent a payment|(?:was|were|has been|we[’']ve|we have|we) charged|has renewed|was renewed|successfully renewed|invoice paid|paid (?:on|in full|with|via))\b/i;
const TO_PAY = /\b(?:amount due|balance due|due (?:date|on|by|in)|is (?:now )?due|(?:bill|statement|invoice|e-?bill) is (?:now )?(?:ready|available|here)|will be (?:charged|billed|debited|withdrawn|renewed|processed)|will (?:automatically )?(?:renew|charge|be deducted)|(?:auto-?)?renews?|upcoming (?:payment|charge|bill|renewal)|payment (?:is )?scheduled|new (?:bill|invoice|statement)|please pay|past due|overdue)\b/i;
/** The words that show it is paid without anyone doing something. */
export const BY_ITSELF = /auto-?pay|automatic(?:ally)?|auto-?renew|will be (?:charged|billed|debited|withdrawn)|(?:card|account|visa|mastercard|amex|discover)[^.\n]{0,20}(?:ending|ends) in|direct debit|(?:was|been|we) charged|subscription|renew(?:s|ed|al)|recurring/i;
const EVERY = [['month', /\/\s?mo(?:nth)?\b|\b(?:monthly|(?:per|a|each|every|1|one)[- ]month)\b/i], ['year', /\/\s?y(?:ea)?r\b|\b(?:annual(?:ly)?|yearly|(?:per|a|each|every|1|one)[- ]year|12[- ]months?)\b/i], ['half', /\b(?:6|six)[- ]months?\b|semi-?annual/i], ['quarter', /\bquarterly\b|\bevery (?:3|three) months\b/i], ['week', /\/\s?w(?:ee)?k\b|\b(?:weekly|(?:per|a|each|every) week)\b/i]];
export const everyIn = text => EVERY.filter(([, re]) => re.test(text)).map(([id]) => id);

/** The words of a message that count. What stands far below is small print. */
export const wordsOf = m => `${m.subject || ''}\n${(m.body && m.body.length > (m.snippet || '').length ? m.body : m.snippet || m.body || '').slice(0, 6000)}`.replace(/&#0?39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&nbsp;|\u00a0/g, ' ').replace(/&#0?36;/g, '$');

/**
 * What one email says: { type: 'paid' | 'due' | 'trial' | 'failed' | 'ended' | 'refund' | '', amount, cur, on }.
 * `on` is the day it is due or was paid. Amount and day are left out where the words leave them open.
 */
export function readBill(m, sent) {
  const text = wordsOf(m), subject = String(m.subject || ''), best = amountOf(text);
  const later = datesIn(text, sent).filter(d => d.date >= addDays(sent, -1) && daysBetween(sent, d.date) <= 400), named = later.filter(d => d.due);
  const ahead = [...new Set((named.length ? named : later.filter(d => d.date > sent)).map(d => d.date))];
  const type = REFUND.test(subject) ? 'refund' : FAILED.test(subject) || (FAILED.test(text.slice(0, 900)) && !PAID.test(subject)) ? 'failed' : ENDED.test(subject) || ENDED.test(text.slice(0, 500)) ? 'ended'
    : TRIAL.test(text) && !PAID.test(subject) ? 'trial' : PAID.test(subject) ? 'paid' : TO_PAY.test(subject) ? 'due' : PAID.test(text.slice(0, 700)) ? 'paid' : TO_PAY.test(text) ? 'due' : best ? 'paid' : '';
  const on = type === 'due' || type === 'trial' ? (ahead.length === 1 ? ahead[0] : '') : sent;
  return { type, on, ...(best && { amount: best.n, cur: best.cur }), several: ahead.length > 1 };
}

const SUBJECT = /\b(?:e-?bill|bill(?:s|ed|ing)?|invoices?|statement|receipts?|payments?|paid|auto-?pay|subscriptions?|subscribed|membership|renew(?:al|s|ed|ing)?|premium|trial|charged?|past due|overdue|amount due|balance|dues|transaction|debit)\b/i;
const INSIDE = /\b(?:amount due|balance due|will be charged|was charged|auto-?renews?|auto-?pay|your (?:subscription|membership|bill|invoice|plan)|thank you for your payment|next billing|total paid|free trial)\b/i;
/** Whether an email is worth a look at all. `known`: it comes from someone who has billed before. */
export function mayBeBill(m, known) {
  if (m.fromMe || (m.labelIds || []).some(l => /^(?:SENT|DRAFT|TRASH|SPAM|CATEGORY_SOCIAL)$/.test(l))) return false;
  const text = wordsOf(m), money = amountsIn(text).length > 0, ad = (m.labelIds || []).includes('CATEGORY_PROMOTIONS');
  if (SUBJECT.test(m.subject || '')) return !ad || INSIDE.test(text) || known;
  return INSIDE.test(text) ? money || known : Boolean(known && money && !ad);
}

const WHO = '([A-Z0-9][^\\n$<>]{1,60}?)';
const ALERTS = [
  new RegExp(`\\$[\\d,.]+\\s+(?:\\w+\\s+)?(?:transaction|purchase|charge|payment|debit)\\s+(?:was |has been )?(?:made |approved |authorized )?(?:with|at|to|from|by)\\s+${WHO}(?=\\s+(?:on|was|has|is|using|with your|for)\\b|[.,;](?:\\s|$)|\\n|$)`, 'i'),
  new RegExp(`(?:transaction|purchase|charge|payment|debit)\\s+(?:of|for)\\s+\\$[\\d,.]+\\s+(?:was |has been )?(?:made |approved |authorized )?(?:with|at|to|from|by)\\s+${WHO}(?=\\s+(?:on|was|has|is|using|with your|for)\\b|[.,;](?:\\s|$)|\\n|$)`, 'i'),
  new RegExp(`\\$[\\d,.]+\\s+(?:at|to|from|with)\\s+${WHO}(?=\\s+(?:on|was|has|is|using|with your|for)\\b|[.,;](?:\\s|$)|\\n|$)`, 'i'),
  new RegExp(`(?:at|to|with)\\s+${WHO}[,\\s]+(?:a pending authorization or purchase )?(?:in the amount of|for|of)\\s+\\$[\\d,.]+`, 'i'),
  new RegExp(`(?:merchant|where|description|payee)\\s*:?\\s+${WHO}(?=\\n|$|\\s{2,}|\\s+(?:amount|date)\\b)`, 'i')
];
/** Who charged a card, as the bank's alert names them: { who, n } or null. */
export function alertOf(m) {
  const text = wordsOf(m).replace(/[ \t]+/g, ' ');
  const who = ALERTS.map(re => text.match(re)?.[1]).find(Boolean), paid = amountsIn(text).filter(a => a.firm >= 0 && a.n > 0);
  if (!who || !paid.length || new Set(paid.map(a => a.n)).size > 1) return null;
  const name = merchant(who);
  return name ? { who: name, n: paid[0].n } : null;
}
/** "SQ *PLANET FIT CLUB #2231 NY" → "planet fit club": the same shop is not always written alike. */
export const merchant = s => String(s).toLowerCase().replace(/^(?:sq|tst|pp|paypal|py|sp|apl|google)\s?\*\s?/, '').replace(/\.com\b.*$/, '').replace(/[*#]\s?\S*.*$/, '').replace(/\b\d[\d-]*\b/g, ' ').replace(/[^a-z&+' ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');

/** Whether this very amount stands in the words, however it is written there. */
export function saysAmount(text, n) {
  if (!(n >= 0)) return false;
  const [whole, cents] = Number(n).toFixed(2).split('.'), long = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  const forms = [whole, long].flatMap(w => [`${w}.${cents}`, `${w.replaceAll(',', '.')},${cents}`, ...(cents === '00' ? [w] : [])]);
  return forms.some(f => new RegExp(`(?<![\\d.,])${f.replace(/[.]/g, '\\.')}(?![\\d]|[.,]\\d)`).test(text));
}
export const saysDay = (text, sent, date) => datesIn(text, sent).some(d => d.date === date);
export const saysEnded = text => ENDED.test(text) || /cancel|\bend(?:s|ed)\b|expire/i.test(text);
