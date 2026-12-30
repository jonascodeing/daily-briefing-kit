/** Accounts a made-up person added, changed or took away on their own page: what becomes of each, and what cannot. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { changeFor, copyFor } from './new-person.mjs';
import { fromMicrosoft, workshop } from './practice.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-asked-test-')), HOUR = 3600000, iso = ms => new Date(ms).toISOString();
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const ME = 'maria@gmail.com', FARM = 'maria@farm.example', LIVE = 'maria@outlook.com', CLUB = 'maria@club.example';
const maria = { name: 'Maria', email: ME, timezone: 'America/Chicago', sources: ['mail', 'calendar'] };
const release = { version: 7, commit: 'a'.repeat(40) };
copyFor(path.join(dir, 'sample'), maria, release);
const { asksIn, withAsks } = await import(pathToFileURL(path.join(dir, 'sample/src/accounts-asked.mjs')).href);
let n = 0;
const ask = (email, reads, more = {}) => ({ id: `ask${String(++n).padStart(5, '0')}`, at: iso(Date.now()), email, kind: 'google', label: '', reads, ...more });

/** What a person's details are after what they asked for, checked by the kit itself, as in a real copy. */
function done(person, asks, how) {
  const at = path.join(dir, `p${++n}`), details = { ...maria, ...person }, file = path.join(at, 'person.json');
  copyFor(at, details, release);
  const before = JSON.parse(fs.readFileSync(file, 'utf8')), { changes, refused } = withAsks(before, asksIn({ asks }), how);
  if (changes) changeFor(at, changes, release);
  const now = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([now.memoryKey, now.updates, now.name, now.timezone], [before.memoryKey, before.updates, before.name, before.timezone]);
  return { changes, refused: Object.values(refused), now, reads: [now.email, now.sources.join(' '), ...(now.accounts || []).map(a => `${a.email} ${a.kind === 'microsoft' ? 'microsoft' : a.reads.join(' ')}`)], prompt: fs.readFileSync(path.join(at, 'prompts/routine-prompt.md'), 'utf8') };
}
const farm = reads => ({ email: FARM, label: 'Farm', through: 'connection', reads });

test('one more account is read, with what was ticked for it and nothing else', () => {
  const one = ask(FARM, ['mail']), after = done({}, [one]);
  assert.deepEqual(after.reads, [ME, 'mail calendar', `${FARM} mail`]);
  assert.deepEqual(after.now.asked, [one.id]);
  assert.match(after.prompt, /maria@farm\.example/);
  assert.deepEqual(done({}, [ask(FARM, ['mail', 'drive'])]).reads, [ME, 'mail calendar drive', `${FARM} mail drive`], 'files are then read in the main one too, as the page says');
  assert.deepEqual(done({}, [ask(LIVE, ['mail', 'calendar'], { kind: 'microsoft' })]).reads, [ME, 'mail calendar outlook outlookcal', `${LIVE} microsoft`]);
  assert.deepEqual(done({}, [ask(FARM, ['mail']), ask(CLUB, ['calendar']), ask(LIVE, ['drive'], { kind: 'microsoft' })]).reads, [ME, 'mail calendar onedrive', `${FARM} mail`, `${CLUB} calendar`, `${LIVE} microsoft`]);
});

test('an account can be changed and taken away', () => {
  const had = { accounts: [farm(['mail'])] };
  const renamed = done(had, [ask(FARM, ['mail', 'calendar'], { label: 'The farm' })]);
  assert.deepEqual([renamed.reads.at(-1), renamed.now.accounts[0].label], [`${FARM} mail calendar`, 'The farm']);
  assert.deepEqual(done(had, [ask(FARM, [], { gone: true })]).reads, [ME, 'mail calendar']);
  const shared = done({ accounts: [farm(['mail'])], calendars: [FARM, 'family@group.calendar.google.com'] }, [ask(FARM, [], { gone: true })]);
  assert.deepEqual(shared.now.calendars, ['family@group.calendar.google.com'], 'nor is its calendar, if that was shared');
  assert.deepEqual(done({ sources: ['mail', 'calendar', 'outlook'], accounts: [{ email: LIVE, kind: 'microsoft' }] }, [ask(LIVE, [], { gone: true })]).reads, [ME, 'mail calendar']);
  assert.deepEqual(done({}, [ask(ME, ['mail', 'drive'])]).reads, [ME, 'mail drive'], 'the main account: Drive on, the calendar off');
  assert.deepEqual(done({ sources: ['mail', 'texts'] }, [ask(ME, [])]).reads, [ME, 'texts'], 'texts are left alone');
});

test('somebody with only Outlook adds a Gmail', () => {
  const after = done({ email: LIVE, sources: ['outlook', 'outlookcal'] }, [ask(ME, ['mail'])]);
  assert.deepEqual(after.reads, [ME, 'mail outlook outlookcal', `${LIVE} microsoft`]);
  assert.deepEqual(done({ email: LIVE, sources: ['outlook'] }, [ask(LIVE, ['calendar'], { kind: 'microsoft' })]).reads, [LIVE, 'outlookcal']);
});

test('what cannot be is refused, and the page can say why', () => {
  assert.match(done({}, [ask(ME, [], { gone: true })]).refused[0], /main account/);
  assert.match(done({}, [ask(FARM, [])]).refused[0], /Nothing was ticked/);
  assert.match(done({}, [ask('nobody', ['mail'])]).refused[0], /not an email address/);
  assert.match(done({}, [ask(ME, [])]).refused[0], /nothing would be left/);
  assert.match(done({ sources: ['mail', 'outlook'], accounts: [{ email: LIVE, kind: 'microsoft' }] }, [ask('other@outlook.com', ['mail'], { kind: 'microsoft' })]).refused[0], /one Microsoft account/);
  assert.match(done({ accounts: [{ ...farm(['mail']), through: 'helper' }] }, [ask(FARM, ['mail', 'drive'])]).refused[0], /small script/);
  const mixed = done({}, [ask(ME, [], { gone: true }), ask(FARM, ['mail'])]);
  assert.deepEqual([mixed.reads.at(-1), mixed.refused.length], [`${FARM} mail`, 1], 'one that cannot be does not hold up the others');
});

test('each is done once, unfinished ones wait, and nonsense is nothing', () => {
  const one = ask(FARM, ['mail']);
  assert.equal(done({ asked: [one.id] }, [one]).changes, null);
  assert.equal(done({}, [ask(FARM, ['mail'], { open: true })]).changes, null);
  assert.deepEqual(done({}, [ask(ME, ['mail', 'calendar'])]).changes.asked.length, 1, 'as it is already: noted, so that the page can stop saying it');
  assert.deepEqual(done({}, [ask(FARM, [], { gone: true })]).reads, [ME, 'mail calendar'], 'taken away before it was ever read');
  for (const doc of [null, undefined, 'x', {}, { asks: 'x' }, { asks: [null, 1, 'x', {}, { id: '../../x', email: FARM, reads: ['mail'] }, { id: 5 }] }]) assert.deepEqual(withAsks({ email: ME, sources: ['mail'] }, asksIn(doc)), { changes: null, refused: {} });
  const odd = asksIn({ asks: [{ id: 'abcdef', email: ` ${FARM.toUpperCase()} `, kind: 'x', label: '<b>', reads: ['mail', 'texts', 'constructor'], gone: 'yes' }] })[0];
  assert.deepEqual(odd, { id: 'abcdef', email: FARM, kind: 'google', label: '', reads: ['mail'], gone: false, open: false });
});

test('an update only ever takes away', () => {
  const less = { less: true }, had = { sources: ['mail', 'calendar', 'drive'], accounts: [farm(['mail', 'drive'])] };
  assert.equal(done({}, [ask(FARM, ['mail'])], less).changes, null);
  assert.equal(done(had, [ask(FARM, ['mail', 'calendar'])], less).changes, null);
  assert.deepEqual(done(had, [ask(FARM, ['mail'])], less).reads.at(-1), `${FARM} mail`);
  assert.deepEqual(done(had, [ask(FARM, [], { gone: true })], less).reads, [ME, 'mail calendar drive']);
});

test('no session can write there for them', () => {
  const lock = (tool, input) => spawnSync(process.execPath, [path.join(dir, 'sample/.claude/guard.mjs')], { input: JSON.stringify({ tool_name: tool, tool_input: input }), encoding: 'utf8' });
  const page = 'mcp__claude-artifacts__';
  for (const [tool, input] of [['db_write', { slug: 'x', ops: [{ op: 'set', path: 'choices/accounts', data: {} }] }], ['db_write', { slug: 'x', ops: [{ op: 'set', path: 'choices//accounts', data: {} }] }], ['db_write', { slug: 'x', ops: [{ op: 'set', path: 'choices%2Faccounts', data: {} }] }], ['db_write', { slug: 'x', ops: '[{"op":"set","path":"choices\\/accounts"}]' }], ['db_write_files', { slug: 'x', files: [{ path: 'choices/accounts', file: 'x' }] }], ['db_str_replace', { slug: 'x', path: '/choices/accounts', old_str: 'a', new_str: 'b' }]]) {
    const r = lock(page + tool, input); assert.equal(r.status, 2, JSON.stringify(input)); assert.match(r.stderr, /set by Maria on the page/);
  }
  for (const [tool, input] of [['db_list', { slug: 'x', collection: 'choices' }], ['db_get', { slug: 'x', path: 'choices/accounts' }], ['db_write', { slug: 'x', ops: [{ op: 'set', path: 'choices/buckets', data: { a: 'accounts' } }] }]]) assert.equal(lock(page + tool, input).status, 0, tool);
});

test('events of a further account are its own, and the page hears what came from where', () => {
  const shop = workshop({ ...maria, sources: ['mail', 'calendar', 'outlook'], accounts: [farm(['mail', 'calendar']), { email: LIVE, kind: 'microsoft' }] }), now = Date.now();
  const event = (id, summary) => ({ id, summary, status: 'confirmed', start: { dateTime: iso(now + 30 * HOUR) }, end: { dateTime: iso(now + 31 * HOUR) } });
  try {
    shop.received([
      { tool: 'mcp__Google_Calendar__list_events', input: { calendarId: ME }, says: { summary: ME, events: [event('e1', 'Dentist')] } },
      { tool: 'mcp__Google_Calendar__list_events', input: { calendarId: FARM }, says: { summary: 'Work', events: [event('e2', 'Seed order')] } },
      { tool: 'mcp__Gmail__search_threads', input: { query: 'newer_than:2d' }, says: { threads: [{ id: 't1', messages: [{ id: 'm1', threadId: 't1', sender: 'Tomas <tomas@seed.example>', toRecipients: [ME], subject: 'Clover', snippet: 'x', plaintextBody: 'x', date: iso(now - HOUR), labelIds: ['INBOX'] }] }] } },
      ...fromMicrosoft({ now }).slice(0, 1)
    ], { accounts: { asks: [] } });
    shop.node('save-connector-results', '--fresh');
    const saved = fs.readdirSync(path.join(shop.tmp, 'connector-calendar')).map(f => JSON.parse(shop.read(`connector-calendar/${f}`)));
    assert.deepEqual(saved.map(d => [d.events[0].summary, d.calendarId || '', d.readOnly === true]).sort(), [['Dentist', '', false], ['Seed order', FARM, true]]);
    assert.deepEqual(JSON.parse(shop.read('connector-choices/reached.json')).sort(), [`calendar:${FARM}`, `calendar:${ME}`, `mail:${LIVE}`, `mail:${ME}`].sort());
    assert.match(shop.node('accounts-asked'), /nothing new/);
    shop.node('run-full-briefing');
    const { reading } = JSON.parse(fs.readFileSync(path.join(shop.work, 'briefing.json'), 'utf8'));
    assert.deepEqual(reading.list.map(a => [a.email, a.main, a.got.join(' ')]), [[ME, true, 'mail calendar'], [FARM, false, 'calendar'], [LIVE, false, 'mail']], 'the farm\'s mail did not come, and the page can say so');
  } finally { shop.close(); }
});

test('what is remembered of an account goes when it is taken away', () => {
  const at = path.join(dir, 'forgets'); copyFor(at, maria, release);
  const said = spawnSync(process.execPath, ['--input-type=module', '-e', `const { onlyChosen } = await import(${JSON.stringify(pathToFileURL(path.join(at, 'src/chosen.mjs')).href)});
    const had = { reading: ['mail:${ME}', 'calendar:${ME}', 'mail:${FARM}'], openTasks: [{ id: 1, account: '${FARM}' }, { id: 2, account: '${ME}' }, { id: 3 }], conversations: { a: { sourceAccount: '${FARM}', accountsSeen: ['${FARM}'] }, b: { sourceAccount: '${ME}', accountsSeen: ['${ME}', '${FARM}'] } }, sorting: { rows: [{ k: 1, a: '${FARM}' }, { k: 2, a: '${ME}' }] }, storylines: { s1: { id: 's1', account: '${FARM}' }, s2: { id: 's2', account: '${ME}' } } };
    const now = onlyChosen(had); console.log(JSON.stringify([now.openTasks.map(t => t.id), Object.keys(now.conversations), now.sorting.rows.map(r => r.k), Object.keys(now.storylines), now.reading, Object.keys(onlyChosen({ ...had, reading: undefined }).conversations)]));`], { encoding: 'utf8' });
  assert.equal(said.status, 0, said.stderr);
  assert.deepEqual(JSON.parse(said.stdout), [[2, 3], ['b'], [2], ['s2'], [`mail:${ME}`, `calendar:${ME}`], ['a', 'b']]);
});
