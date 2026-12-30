/**
 * Sends new versions to a made-up person, whose copy starts every run as a fresh download,
 * as it does in the cloud. Both repositories are folders on this machine.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { project } from './new-person.mjs';
import { nextRelease } from './release.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-updates-'));
const at = (...p) => path.join(dir, ...p);
const env = { ...process.env, GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@example.com', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@example.com' };
const run = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const read = (...p) => fs.readFileSync(at(...p), 'utf8');
let passed = 0;
const ok = what => { passed++; console.log(`  ok  ${what}`); };

try {
  // The project that sends versions out: the files as they are here, whether committed or not.
  fs.mkdirSync(at('source'));
  for (const f of run(repo, 'git', 'ls-files', '--cached', '--others', '--exclude-standard').split('\n')) {
    if (/^(template|setup)\/|^package\.json$/.test(f) && f !== 'setup/release.json' && fs.existsSync(path.join(repo, f))) fs.cpSync(path.join(repo, f), at('source', f));
  }
  fs.cpSync(path.join(repo, 'node_modules'), at('source/node_modules'), { recursive: true }); // so that no network is needed
  run(at('source'), 'git', 'init', '-q', '-b', 'main');
  const commit = what => { run(at('source'), 'git', 'add', '-A', '-f'); run(at('source'), 'git', 'commit', '--allow-empty', '-qm', what); return run(at('source'), 'git', 'rev-parse', 'HEAD'); };
  let release = null;
  const sendOut = (changes, more = {}) => {
    release = nextRelease(release, { commit: commit(changes || "Nothing new"), changes, ...more });
    fs.writeFileSync(at('source/setup/release.json'), JSON.stringify(release));
    commit(`Send version ${release.version}`);
  };
  const edit = (file, from, to) => { const text = read('source', file); assert.ok(text.includes(from), `${file} lacks ${from}`); fs.writeFileSync(at('source', file), text.replace(from, to)); };
  fs.writeFileSync(at('source/first'), '');
  sendOut('The first version.');

  // The person's copy, set up with version 1. Mail from Google and Microsoft and a further account: whoever has those must get updates too.
  run(at('source'), process.execPath, 'setup/new-person.mjs', at('maria'), '{"name":"Maria","email":"maria@gmail.com","timezone":"America/Chicago","sources":["mail","calendar","drive","outlook"],"accounts":[{"email":"maria@outlook.com","kind":"microsoft"},{"email":"office@farm.example","through":"helper","reads":["drive"]}]}', 'setup/release.json');
  const person = JSON.parse(read('maria/person.json'));
  assert.strictEqual(person.updates.from, `https://github.com/${project()}`);
  person.updates.from = at('source');
  fs.writeFileSync(at('maria/person.json'), JSON.stringify(person));
  run(dir, 'git', 'init', '-q', '--bare', '-b', 'main', 'remote.git');
  for (const a of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-qm', 'Set up'], ['remote', 'add', 'origin', at('remote.git')], ['push', '-q', 'origin', 'main']]) run(at('maria'), 'git', ...a);
  let day = 0;
  const newDay = () => { day++; run(dir, 'git', 'clone', '-q', '--single-branch', at('remote.git'), `day${day}`); fs.symlinkSync(path.join(repo, 'node_modules'), at(`day${day}/node_modules`)); };
  const here = (...p) => [`day${day}`, ...p];
  const update = (...args) => run(at(...here()), process.execPath, 'update.mjs', ...args);
  const version = () => JSON.parse(read(...here('kit.json'))).version;
  const save = async () => {
    const { encryptState } = await import(pathToFileURL(at(...here('src/state-store.mjs'))));
    fs.writeFileSync(at(...here('state.enc')), encryptState({ conversations: { [`day ${day}`]: {} } }));
    return run(at(...here()), process.execPath, 'src/save-memory.mjs');
  };
  const inBranch = () => run(at('remote.git'), 'git', 'ls-tree', '--name-only', 'claude/briefing').split('\n').sort().join(' ');
  const fixed = () => ['update.mjs', 'person.json', '.claude/settings.json', '.claude/guard.mjs', 'CLAUDE.md', 'README.md'].map(f => read(...here(f))).join('\n');

  newDay();
  const asSetUp = fixed();
  assert.match(update(), /^UP TO DATE\. Version 1\./);
  await save();
  assert.strictEqual(inBranch(), 'health.json state.enc');
  ok('with nothing new, nothing changes and only the memory is saved');

  edit('template/prompts/update-prompt.md', '# Updating the briefing', '# Updating the briefing, better');
  edit('setup/files/settings.json', '"mcp__Gmail__send_message",', '');
  edit('setup/files/update.mjs', 'const here =', '// changed\nconst here =');
  commit('Work that has not been sent out');
  newDay();
  assert.match(update(), /^UP TO DATE/);
  ok('a change that has not been sent out reaches nobody');

  sendOut('Clearer updates.');
  newDay();
  assert.match(update(), /^UPDATED from version 1 to 2\. What changed: Clearer updates\./);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, better/);
  assert.strictEqual(version(), 2);
  ok('a version that was sent out arrives before the next run');
  assert.strictEqual(fixed(), asSetUp);
  assert.match(asSetUp, /mcp__Gmail__send_message/);
  ok('it leaves the blocks on sending mail, the key and the updater as they were');
  await save();
  assert.strictEqual(inBranch(), 'health.json program state.enc');
  assert.match(JSON.parse(run(at('remote.git'), 'git', 'show', 'claude/briefing:health.json')).update, /^UPDATED from version 1 to 2/);

  fs.renameSync(at('source'), at('away'));
  newDay();
  assert.strictEqual(version(), 1);
  assert.match(update(), /^NOT UPDATED: .*Carrying on with version 2\.$/);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, better/);
  assert.strictEqual(version(), 2);
  assert.match(update('--stay'), /^VERSION 2\. Updates are off/);
  fs.renameSync(at('away'), at('source'));
  ok('if the project cannot be reached, the newest version already here is used');

  edit('template/src/render-stories.mjs', 'const personal =', 'throw new Error("broken"); const personal =');
  sendOut('This one is broken.');
  newDay();
  assert.match(update(), /^NOT UPDATED: .*Carrying on with version 2\.$/);
  assert.doesNotMatch(read(...here('src/render-stories.mjs')), /"broken"/);
  await save();
  ok('a broken version fails its practice run and is not used');

  sendOut('Back to the version before.', { how: 'undo' });
  assert.strictEqual(release.commit, release.history[1].commit);
  newDay();
  assert.match(update(), /^UPDATED from version 2 to 4/);
  await save();
  ok('a version can be taken back for everybody');

  edit('template/src/render-stories.mjs', 'throw new Error("broken"); ', '');
  edit('template/prompts/update-prompt.md', 'briefing, better', 'briefing, worse');
  sendOut('Works in practice, but not in real life.');
  newDay();
  assert.match(update(), /^UPDATED from version 4 to 5/);
  assert.match(update('--back'), /^BACK on version 4\. Version 5 will not be tried here again/);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, better/);
  assert.match(update('--back'), /^NOTHING TO GO BACK TO/);
  assert.match(update(), /^VERSION 4\. Version 5 failed here before/);
  await save();
  newDay();
  assert.match(update(), /^VERSION 4\. Version 5 failed here before/);
  sendOut('Mended.');
  assert.match(update(), /^UPDATED from version 4 to 6/);
  ok('a version that fails in a real run is undone there, and the next one is tried again');

  // Version 6 is out. The owner tries the next one, and nobody else gets it.
  const firstTo = yes => { const p = JSON.parse(read(...here('person.json'))); p.updates.first = yes; fs.writeFileSync(at(...here('person.json')), JSON.stringify(p)); };
  edit('template/prompts/update-prompt.md', 'briefing, worse', 'briefing, on trial');
  sendOut('To try.', { how: 'first' });
  assert.deepStrictEqual([release.version, release.trial.version], [6, 7]);
  newDay();
  assert.match(update(), /^UPDATED from version 4 to 6/);
  firstTo(true);
  assert.match(update(), /^UPDATED from version 6 to 7\. What changed: To try\./);
  assert.match(read(...here('prompts/update-prompt.md')), /on trial/);
  sendOut('It was no good.', { how: 'undo' });
  assert.deepStrictEqual([release.version, release.trial.version, release.trial.commit], [6, 8, release.commit]);
  assert.match(update(), /^UPDATED from version 7 to 8/);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, worse/);
  assert.throws(() => sendOut('', { how: 'everyone' }), /Nothing is being tried/);
  ok('a version can be tried by the owner alone, and taken back');

  edit('template/prompts/update-prompt.md', 'briefing, on trial', 'briefing, tried');
  sendOut('Tried and good.', { how: 'first' });
  assert.match(update(), /^UPDATED from version 8 to 9/);
  edit('template/prompts/update-prompt.md', 'briefing, tried', 'briefing, later work');
  commit('Work after the trial');
  sendOut('', { how: 'everyone' });
  assert.deepStrictEqual([release.version, release.trial, release.changes], [9, undefined, 'Tried and good.']);
  assert.match(update(), /^UP TO DATE\. Version 9/);
  newDay();
  assert.match(update(), /^UPDATED from version 4 to 9/);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, tried/);
  ok('what was tried goes to everybody exactly as it was tried');

  // A detail is corrected in a copy that is in use, from the kit as it was sent out.
  assert.match(update('--kit', at('kit9')), /^KIT version 9 is in/);
  assert.match(update('--kit', at('kit9')), /^NOT FETCHED: .*there already/);
  const before = JSON.parse(read(...here('person.json')));
  run(dir, process.execPath, 'kit9/setup/new-person.mjs', '--change', at(...here()), '{"name":"Mary","timezone":"America/Denver"}', 'kit9/release.json');
  const after = JSON.parse(read(...here('person.json')));
  assert.deepStrictEqual([after.name, after.timezone, after.email, after.memoryKey, after.updates], ['Mary', 'America/Denver', before.email, before.memoryKey, before.updates]);
  assert.match(read(...here('src/when.mjs')), /America\/Denver/);
  assert.match(read(...here('CLAUDE.md')), /Mary's daily briefing/);
  assert.match(update(), /^UP TO DATE\. Version 9/);
  assert.ok(fs.existsSync(at(...here('.git'))));
  ok('a detail can be corrected, and the memory\'s key, the page and the updates stay');

  // Where git may not reach the project, its files are fetched one by one. curl is played by a script.
  fs.mkdirSync(at('bin'));
  fs.writeFileSync(at('bin/curl'), `#!/bin/sh\nfor last; do :; done\nexec "${process.execPath}" "${at('bin/fetch.mjs')}" "$last"\n`, { mode: 0o755 });
  fs.writeFileSync(at('bin/fetch.mjs'), `import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
    for (const [, ref, file, to] of fs.readFileSync(process.argv[2], 'utf8').matchAll(/url = "https:\\/\\/raw\\.githubusercontent\\.com\\/some\\/kit\\/(\\w+)\\/(.+)"\\noutput = "(.+)"/g)) {
      fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, execFileSync('git', ['-C', ${JSON.stringify(at('source'))}, 'show', ref + ':' + file], { maxBuffer: 1e8 })); }`);
  newDay();
  const p = JSON.parse(read(...here('person.json')));
  fs.writeFileSync(at(...here('person.json')), JSON.stringify({ ...p, updates: { from: 'https://github.com/some/kit' } }));
  release.files = run(at('source'), 'git', 'ls-tree', '-r', '--name-only', release.commit).split('\n').filter(f => /^(template|setup)\/|^package\.json$/.test(f));
  fs.writeFileSync(at('source/setup/release.json'), JSON.stringify(release));
  commit('With its list of files');
  const noGit = { ...env, PATH: `${at('bin')}:${env.PATH}`, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.${at('nowhere')}/.insteadOf`, GIT_CONFIG_VALUE_0: 'https://github.com/' };
  // npm is asked to install as usual; here it finds the package already there.
  fs.writeFileSync(at('bin/npm'), `#!/bin/sh\ncase "$1" in install) [ -e node_modules ] || ln -s "${path.join(repo, 'node_modules')}" node_modules;; *) exec "${run(dir, 'which', 'npm')}" "$@";; esac\n`, { mode: 0o755 });
  assert.match(execFileSync(process.execPath, ['update.mjs'], { cwd: at(...here()), env: noGit, encoding: 'utf8' }), /^UPDATED from version 4 to 9/);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, tried/);
  ok('if git may not reach the project, the files are fetched one by one');

  // The way help.md goes now: from the fetched kit, straight to main, and the next run starts from it.
  newDay();
  assert.match(run(dir, process.execPath, 'kit9/setup/change.mjs', 'save', at(...here()), '{"timezone":"Europe/Paris"}'), /^SAVED/);
  newDay();
  assert.match(update(), /^UP TO DATE\. Version 9/);
  assert.match(read(...here('src/when.mjs')), /Europe\/Paris/);
  assert.deepStrictEqual([JSON.parse(read(...here('person.json'))).memoryKey, JSON.parse(read(...here('person.json'))).updates], [before.memoryKey, before.updates]);
  ok('a change that was asked for is in the next run, without a button');

  // An account they added on their page: the morning run takes it over by itself, once.
  const home = at('home'), asks = list => {
    const record = path.join(home, '.claude/projects', fs.realpathSync(at(...here())).replace(/[^A-Za-z0-9]/g, '-')), line = content => JSON.stringify({ timestamp: new Date().toISOString(), message: { content: [content] } });
    fs.mkdirSync(record, { recursive: true });
    fs.writeFileSync(path.join(record, 's.jsonl'), [line({ type: 'tool_use', id: 't1', name: 'mcp__claude-artifacts__db_list', input: { slug: 'x', collection: 'choices' } }), line({ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: JSON.stringify({ id: 'accounts', data: { asks: list } }) }] })].join('\n'));
  };
  const takeOver = (...args) => { const file = at(...here('src/accounts-asked.mjs')); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll("'/tmp/", `'${at('tmp')}/`)); return execFileSync(process.execPath, ['src/accounts-asked.mjs', ...args], { cwd: at(...here()), env: { ...env, HOME: home }, encoding: 'utf8' }); };
  const details = () => JSON.parse(read(...here('person.json'))), onMain = () => JSON.parse(run(at('remote.git'), 'git', 'show', 'main:person.json')), wanted = { id: 'abc12345', at: new Date().toISOString(), email: 'maria@club.example', kind: 'google', label: '', reads: ['mail'] };
  newDay(); update(); asks([{ ...wanted, open: true }]);
  assert.match(takeOver(), /nothing new/);
  asks([wanted]);
  assert.match(takeOver('--update'), /nothing new/);
  assert.match(takeOver(), /^ACCOUNTS CHANGED, as Maria asked on the page:\n- NEW account: maria@club\.example \(mail, through a connection in Claude\)\n/);
  assert.ok(details().accounts.some(a => a.email === 'maria@club.example') && onMain().accounts.some(a => a.email === 'maria@club.example'), 'here and on GitHub');
  assert.match(read(...here('prompts/routine-prompt.md')), /maria@club\.example/);
  assert.deepStrictEqual([onMain().memoryKey, onMain().updates, onMain().asked], [before.memoryKey, before.updates, ['abc12345']]);
  assert.match(takeOver(), /nothing new/, 'not a second time');
  assert.strictEqual(run(at('remote.git'), 'git', 'log', '-1', '--format=%s', 'main'), 'Changed as asked on the page: what is read, other accounts');
  newDay(); assert.match(update(), /^UP TO DATE\. Version 9/); asks([wanted]);
  assert.match(takeOver(), /nothing new/, 'nor the next day');
  asks([wanted, { ...wanted, id: 'abc99999', reads: [], gone: true }]);
  assert.match(takeOver('--update'), /Account not read any more: maria@club\.example/);
  assert.ok(!onMain().accounts.some(a => a.email === 'maria@club.example'));
  ok('an account added on the page is read from the next daily briefing on, and one taken away is not');

  // GitHub does not take it: nothing changes here either, no branch is left for somebody to press, and it is tried again.
  const branches = run(at('remote.git'), 'git', 'branch', '--format=%(refname:short)');
  fs.writeFileSync(at('remote.git/hooks/pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  asks([{ ...wanted, id: 'abc77777' }]);
  assert.match(takeOver(), /^ACCOUNTS NOT CHANGED: .*main did not take it/);
  assert.ok(!details().accounts.some(a => a.email === 'maria@club.example'));
  assert.deepStrictEqual(JSON.parse(read('tmp/connector-choices/asked.json')), { refused: {}, failed: true });
  assert.strictEqual(run(at('remote.git'), 'git', 'branch', '--format=%(refname:short)'), branches);
  fs.rmSync(at('remote.git/hooks/pre-receive'));
  assert.match(takeOver(), /^ACCOUNTS CHANGED/);
  // A copy whose rules are from before this: never against its own rules.
  newDay(); update(); fs.writeFileSync(at(...here('CLAUDE.md')), read(...here('CLAUDE.md')).replace(/accounts-asked\.mjs/g, 'x')); run(at(...here()), 'git', 'commit', '-qam', 'Old rules'); run(at(...here()), 'git', 'push', '-q', 'origin', 'HEAD:main');
  const was = run(at('remote.git'), 'git', 'rev-parse', 'main');
  asks([{ ...wanted, id: 'abc88888', reads: ['mail', 'drive'] }]);
  assert.match(takeOver(), /^ACCOUNTS NOT CHANGED: .*this copy is from before/);
  assert.strictEqual(run(at('remote.git'), 'git', 'rev-parse', 'main'), was);
  ok('if it cannot be taken over, everything stays as it is and the page says so');

  assert.throws(() => nextRelease(null, { commit: 'a', changes: ' ' }), /plain words/);
  assert.throws(() => nextRelease(null, { changes: 'x', how: 'undo' }), /no earlier version/);
  ok('nothing is sent out without saying what changed');
  console.log(`\n${passed} checks passed.`);
} catch (err) {
  err.message = `${err.message}\n${err.stdout || ''}\n${err.stderr || ''}`.slice(0, 3000);
  throw err;
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
