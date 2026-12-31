/** How pressing something is, by when an answer is wanted, and what the one filter goes by. All mail is invented. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { copyFor } from './new-person.mjs';
import { workshop } from './practice.mjs';

const HOUR = 3600000, DAY = 24 * HOUR, now = Date.now(), iso = ms => new Date(ms).toISOString(), ZONE = 'America/Chicago';
const ME = 'maria@gmail.com', FARM = 'maria@farm.example';
const maria = { name: 'Maria', email: ME, timezone: ZONE, sources: ['mail', 'calendar', 'texts'], accounts: [{ email: FARM, label: 'Farm', through: 'connection', reads: ['mail'] }] };
const dayOf = ms => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(ms), weekday = ms => new Intl.DateTimeFormat('en-US', { timeZone: ZONE, weekday: 'long' }).format(ms);

const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-priority-')), 'copy');
copyFor(copy, maria);
const from = file => import(pathToFileURL(path.join(copy, 'src', file)).href);
const { deadlineOf, judge, levelOfMail, wantsToHear } = await from('priority.mjs');
const { applySorted, remember, sortMail } = await from('buckets.mjs');
const { orderStories } = await from('page-facts.mjs');
test.after(() => fs.rmSync(path.dirname(copy), { recursive: true, force: true }));

test('the day an answer is wanted by is found in plain words, and never guessed', () => {
  const at = Date.parse('2027-03-10T16:00:00Z'), day = text => deadlineOf([{ at, text }], '2027-03-10')?.date || ''; // a Wednesday
  for (const [text, date] of [
    ['Can you tell me by Friday if we should order it?', '2027-03-12'], ['Please sign and return the form by March 12.', '2027-03-12'], ['The deadline for the grant is Monday, March 15.', '2027-03-15'],
    ['We need it by end of day.', '2027-03-10'], ['Please answer by noon tomorrow.', '2027-03-11'], ['Could you do it before 3pm on Friday?', '2027-03-12'], ['Payment is due 3/20.', '2027-03-20'], ['Please bring it by the 20th.', '2027-03-20'],
    // What someone else will do, what is no deadline, and what could be one of two days.
    ['I will send it by Friday.', ''], ["We'll have it done by Friday, ok?", ''], ['Can we meet Friday?', ''], ['Can you do it by next Friday?', ''], ['Due to the weather on Friday we close.', ''], ['Do you want 10 by 12 feet?', ''], ['Please send it by May', '']
  ]) assert.equal(day(text), date, text);
  const ask = { at, text: 'Can you tell me by Friday?' };
  assert.equal(deadlineOf([ask, { at: at + HOUR, text: 'Could you make that by Monday?' }], '2027-03-10').date, '2027-03-15', 'the newest day counts');
  assert.equal(deadlineOf([ask, { at: at + HOUR, text: 'Yes, order it.', mine: true }], '2027-03-10'), null, 'what is answered has no day left');
  assert.equal(deadlineOf([ask], '2027-03-14').date, '2027-03-12'); assert.equal(deadlineOf([ask], '2027-04-14'), null, 'long past, it says nothing');
});

test('who is named under "Always tell me about" is known by address or name, not by a like word', () => {
  const always = 'Anything from the school. My brother Tom, and lena@seed.example. All of farm.example.';
  assert.deepEqual([['Tom Berg', 'tom@x.example'], ['Lena', 'lena@seed.example'], ['Rosa', 'rosa@farm.example'], ['The Club', 'a@b.example'], ['Lena', 'lena@other.example']].map(x => wantsToHear(always, ...x)), [true, true, true, false, false]);
  assert.equal(wantsToHear('Tomato plants', 'Tom Berg', ''), false); assert.equal(wantsToHear('Deadlines for the grant', 'Grant Miller', 'g@x.example'), false); assert.equal(wantsToHear(undefined, 'Tom', ''), false);
});

test('a message is as pressing as the run said, then as the rules say', () => {
  const today = '2027-03-10', level = (r, always) => { const x = levelOfMail({ w: 1, s: 'Hello', n: 'Ann Lee', e: 'ann@x.example', ...r }, { today, always }); return x.level + (x.why && `: ${x.why}`); };
  assert.equal(level({}), 'normal'); assert.equal(level({ w: 0, z: 1 }), 'low'); assert.equal(level({ z: 1 }), 'normal');
  assert.equal(level({ s: 'Urgent: call us' }), 'high: it says it is urgent'); assert.equal(level({ s: 'Not urgent, a question' }), 'normal'); assert.equal(level({ s: 'Urgent: 20% off', w: 0, z: 1 }), 'low');
  assert.equal(level({ d: '2027-03-11' }), 'high: wanted by tomorrow'); assert.equal(level({ d: '2027-03-15' }), 'normal');
  assert.equal(level({}, 'Ann'), 'high: you always want to hear from them'); assert.equal(level({ h: 'high' }), 'high'); assert.equal(level({ h: 'low', s: 'Urgent' }, 'Ann'), 'low');
});

test('what the run says of a conversation is checked, and holds until someone writes again', () => {
  const talk = (id, at, words = 'Hello') => { const m = { from: 'Ann <ann@x.example>', to: ME, subject: id, body: words, internalDate: at, labelIds: [] }; return { conversationKey: `gthread:${ME}:${id}`, aliases: [], messages: [m], latestMessage: m }; };
  const args = { choices: { buckets: [{ id: 'work', name: 'Work', about: '', from: [] }], moves: {}, docs: {} }, threadOf: c => c.conversationKey.split(':').at(-1), needsAnswer: () => true, sentTo: () => FARM, now };
  const first = sortMail({ ...args, conversations: [talk('one', now - HOUR), talk('two', now - 2 * HOUR)] }), [one, two] = first.rows.map(r => r.k), mail = { ...first, open: first.open.map(r => r.k) };
  assert.equal(first.rows[0].to, FARM);
  const wrong = answer => applySorted(structuredClone(mail), answer).problems.join(' ');
  assert.match(wrong({ matters_most: ['s0000'] }), /is not in/); assert.match(wrong({ matters_most: one }), /needs a list/); assert.match(wrong({ matters_most: [one], can_wait: [one] }), /cannot both/);
  assert.deepEqual(applySorted(mail, { work: [one, two], lines: { [one]: 'Ann says hello.' }, matters_most: [one], can_wait: [two] }).problems, []);
  assert.deepEqual(mail.rows.map(r => r.h), ['high', 'low']);
  const memory = JSON.parse(JSON.stringify(remember(mail))), next = sortMail({ ...args, memory, conversations: [talk('one', now - HOUR), talk('two', now - HOUR / 2)] });
  assert.deepEqual(Object.fromEntries(next.rows.map(r => [r.t, r.h])), { one: 'high', two: undefined });
});

test('a story that is due by tomorrow stands with the high ones', () => {
  const item = (id, priority, date) => ({ id, priority, status: 'action_required', title: id, action: 'Do it', story: { due: date ? { date, time: '' } : null, steps: [{ id }], threads: [] } });
  assert.deepEqual(orderStories([item('three', 3), item('two', 2, '2027-03-11'), item('five', 5), item('later', 2, '2027-03-20')], '2027-03-10').map(i => i.id), ['five', 'two', 'three', 'later']);
  const j = judge({ metadata: { date: '2027-03-10' }, sections: {} });
  assert.deepEqual([[item('a', 4), null, true], [item('b', 3), null, true], [item('c', 1), null, true], [item('d', 1), { date: '2027-03-10' }, true], [{ ...item('e', 5), status: 'resolved' }, null, false]].map(x => j.story(...x).level), ['high', 'normal', 'low', 'high', 'low']);
});

test('the tasks stand by day, then by how pressing they are, and each part knows where it is from', () => {
  const shop = workshop(maria);
  try {
    const mail = (id, who, to, subject, body, hours, labelIds = ['INBOX']) => ({ id, messageCount: 1, messages: [{ id: `m${id}`, threadId: id, sender: who, toRecipients: [to], subject, snippet: body, plaintextBody: body, date: iso(now - hours * HOUR), labelIds }] });
    const threads = [
      mail('t1', 'Lena <lena@seed.example>', FARM, 'Clover', 'Do you want ten or twenty pounds?', 3), mail('t2', 'Dentist <desk@dental.example>', ME, 'Urgent: your appointment', 'Could you call us back?', 9),
      mail('t3', 'School <office@school.example>', ME, 'Trip form', `Please sign and return the form by ${weekday(now + 3 * DAY)}.`, 12), mail('t4', 'Rosa Lind <rosa@farm.example>', FARM, 'Barn roof', 'Should I call the roofer?', 20),
      mail('t5', 'Shop <news@shop.example>', ME, 'Everything 20% off', 'Our sale is here. Unsubscribe.', 5, ['INBOX', 'CATEGORY_PROMOTIONS'])];
    const text = (id, handle, who, words, hours, mine = false) => ({ id, chat_id: handle, chat_name: '', handle, sender_name: who, text: words, date: iso(now - hours * HOUR), is_from_me: mine });
    // The day in the first chat is one that Maria set for Tom. In the second it is meant for her.
    shop.sendTexts([text(1, '+15550100', 'Tom Lind', `Can you fix the gate by ${weekday(now + 2 * DAY)}?`, 7, true), text(2, '+15550100', 'Tom Lind', 'Can you bring the ladder?', 6), text(3, '+15550101', 'Elise Moor', `Could you send me the list by ${weekday(now + 4 * DAY)}?`, 8)]);
    shop.received([{ threads }, { summary: ME, events: [] }], { buckets: { list: [{ id: 'all', name: 'All sorts', about: '' }] }, wishes: { always: 'Rosa', never: '' } });
    shop.node('save-connector-results', '--fresh'); shop.node('run-full-briefing');
    assert.match(shop.read('sort.md'), /Always matters: Rosa/);
    const data = JSON.parse(fs.readFileSync(path.join(shop.work, 'briefing.json'), 'utf8')), rows = data.sections.mail.rows, row = s => rows.find(r => r.s === s);
    assert.equal(row('Trip form').d, dayOf(now + 3 * DAY)); assert.deepEqual([row('Clover').to, row('Trip form').to], [FARM, ME]);
    fs.writeFileSync(path.join(shop.tmp, 'sorted.json'), JSON.stringify({ can_wait: [row('Clover').k] })); shop.node('sort-mail', path.join(shop.tmp, 'sorted.json'));
    fs.writeFileSync(path.join(shop.tmp, 'brief.json'), JSON.stringify({ bottomLine: 'A quiet day.', quiet: true, keyPoints: [], items: [], otherDevelopments: [] }));
    shop.node('merge-narrative', path.join(shop.tmp, 'brief.json')); shop.run('npm', ['run', '--silent', 'build']);
    const page = shop.page(), list = [...page.slice(page.indexOf('id="task-list"')).split('id="own-blank"')[0].matchAll(/<li class="row"([^>]*)>[\s\S]*?class="what">([^<]*)</g)].map(([, at, what]) => { const of = k => (at.match(new RegExp(`data-${k}="([^"]*)"`)) || [])[1]; return [what.replace(/^Answer /, ''), of('group'), of('level'), of('via')]; });
    assert.deepEqual(list, [
      ['School: Trip form', `By ${weekday(now + 3 * DAY)}`, 'normal', 'mail a0'], ['Elise Moor’s text', `By ${weekday(now + 4 * DAY)}`, 'normal', 'text'], ['Dentist: Urgent: your appointment', 'When you can', 'high', 'mail a0'], ['Rosa Lind: Barn roof', 'When you can', 'high', 'mail a1'],
      ['Tom Lind’s text', 'When you can', 'normal', 'text'], ['Lena: Clover', 'When you can', 'low', 'mail a1']]);
    assert.match(page, /High priority<i>: it says it is urgent<\/i>/); assert.match(page, /High priority<i>: you always want to hear from them<\/i>/);
    const given = JSON.parse(page.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]).rows, of = s => given.find(r => r[4] === s).slice(13);
    assert.deepEqual([of('Clover'), of('Everything 20% off'), of('Barn roof')], [['a1', 'low', ''], ['a0', 'low', ''], ['a1', 'high', 'you always want to hear from them']]);
    // The same filter on all three pages, with both accounts.
    for (const place of ['briefing', 'tasks', 'mail']) { const bar = page.split(`data-filter="${place}"`)[1].split('data-clear')[0]; assert.match(bar, /value="a0">Email to Personal</); assert.match(bar, /value="a1">Email to Farm</); assert.match(bar, /data-by="bucket"/); assert.match(bar, /data-by="level"/); }
  } finally { shop.close(); }
});
