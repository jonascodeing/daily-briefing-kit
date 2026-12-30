/**
 * Change a detail in a briefing that is in use, because its person asked for it. For
 * "Change a detail" in template/prompts/help.md, from the kit that `update.mjs --kit` fetches.
 *
 *   node setup/change.mjs look <their folder> '{"timezone":"America/Denver"}' [release.json]
 *       says what would be different. Changes nothing, there or on GitHub.
 *   node setup/change.mjs save <their folder> '{"timezone":"America/Denver"}' [release.json]
 *       does it, on top of what is on `main` there now, and puts it there.
 *
 * Nobody has to press a button on GitHub for it: the person's yes in the conversation is what
 * counts. That is safe because of what this can do, which is less than a pull request could.
 * What it puts on `main` is made here from their details and this kit, never taken from the
 * folder. So nothing else that a session wrote there comes along, the lock is always the kit's
 * own, and the memory's key and the address of the updates stay as they are.
 *
 * A morning run may do it as well, for one thing: accounts the person added, changed or took away on
 * their own page (template/src/accounts-asked.mjs). Then `asked` names what was done, and only what
 * is read may change with it. If it cannot go to `main`, nothing is left behind for somebody to press.
 *
 * A copy from before this existed says in its CLAUDE.md never to push to `main`, whatever a
 * file says. An update must not talk it out of that, so there the person presses once more. That
 * change brings the new CLAUDE.md, and with it this way.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { changeFor, details } from './new-person.mjs';
import { SOURCES } from '../template/src/sources.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAID = { name: 'Name', otherNames: 'Also called', email: 'Main address', timezone: 'Time zone', pronouns: 'Pronouns', page: 'Page', sources: 'What is read', accounts: 'Other accounts', calendars: 'Other calendars' };
/** What the CLAUDE.md of a copy says once this way is allowed there. */
const ALLOWED = /change\.mjs save/;
/** And once a run may do it for what was asked on the page. */
const ALLOWED_RUN = /accounts-asked\.mjs/, FOR_RUN = ['email', 'sources', 'accounts', 'calendars', 'asked'];

const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const reason = err => (err.stderr?.toString() || err.message || '').split('\n').map(l => l.trim()).filter(Boolean).find(l => /rejected|denied|error|fatal|protected/i.test(l))?.slice(0, 200) || String(err.message).split('\n')[0].slice(0, 200);

/** What is different, a line for each thing. */
export function differences(before, after) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), shown = v => (Array.isArray(v) ? v.join(', ') : v?.url ?? v) || 'none';
  const lines = ['name', 'otherNames', 'email', 'timezone', 'pronouns', 'page'].filter(k => !same(before[k], after[k])).map(k => `${SAID[k]}: ${shown(after[k])} (was: ${shown(before[k])})`);
  const was = before.sources || ['mail', 'calendar'];
  for (const s of SOURCES) {
    if (after.sources.includes(s.id) && !was.includes(s.id)) lines.push(`NEW, is read from now on: ${s.name}. ${[s.reads, s.use, s.safe, s.needs].filter(Boolean).join(' ')}`);
    if (!after.sources.includes(s.id) && was.includes(s.id)) lines.push(`Not read any more: ${s.name}`);
  }
  const how = a => (a.kind === 'microsoft' ? 'Microsoft' : !a.reads?.length ? 'only counts as theirs' : `${a.reads.join(', ')}, through ${a.through === 'helper' ? 'a script in that account' : 'a connection in Claude'}`);
  const byMail = list => new Map((list || []).map(a => [a.email.toLowerCase(), a])), old = byMail(before.accounts), now = byMail(after.accounts);
  for (const [k, a] of now) if (!old.has(k)) lines.push(`NEW account: ${a.email} (${how(a)})`); else if (!same(old.get(k), a)) lines.push(`Account ${a.email}: ${a.label}, ${how(a)} (was: ${old.get(k).label}, ${how(old.get(k))})`);
  for (const [k, a] of old) if (!now.has(k)) lines.push(`Account not read any more: ${a.email}`);
  for (const c of after.calendars) if (!(before.calendars || []).includes(c)) lines.push(`NEW calendar: ${c}`);
  for (const c of before.calendars || []) if (!after.calendars.includes(c)) lines.push(`Calendar not read any more: ${c}`);
  return lines;
}

export function change(how, folder, changes, release) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length) throw new Error('say what changes, like {"timezone":"America/Denver"}');
  const byRun = Object.hasOwn(changes, 'asked');
  if (byRun && (!Array.isArray(changes.asked) || changes.asked.length > 40 || changes.asked.some(id => !/^[a-z0-9]{6,40}$/.test(id)) || Object.keys(changes).some(k => !FOR_RUN.includes(k)))) throw new Error('what was asked on the page can only change what is read');
  for (const k of Object.keys(changes)) if (!Object.hasOwn(SAID, k) && k !== 'asked') throw new Error(`"${k}" cannot be changed. These can: ${Object.keys(SAID).join(', ')}`);
  const git = (args, cwd = folder) => execFileSync('git', args, { cwd, stdio: 'pipe', timeout: 300000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).toString().trim();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-save-')), next = path.join(tmp, 'next');
  try {
    git(['fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main']);
    git(['worktree', 'add', '-q', '--detach', next, 'origin/main']);
    const person = path.join(next, 'person.json'), before = json(person), allowed = (byRun ? ALLOWED_RUN : ALLOWED).test(fs.readFileSync(path.join(next, 'CLAUDE.md'), 'utf8'));
    changeFor(next, changes, release);
    const after = json(person), lines = differences(before, after);
    if (after.memoryKey !== before.memoryKey || JSON.stringify(after.updates) !== JSON.stringify(before.updates)) throw new Error('the key or the updates would change');
    // No update replaces the lock, so it may be older than this kit.
    if (!byRun && git(['status', '--porcelain', '--', '.claude'], next)) lines.push('The lock is brought up to date.');
    if (!lines.length && JSON.stringify(before.asked) === JSON.stringify(after.asked)) return ['NOTHING TO CHANGE. It is like that already.'];
    if (how === 'look') return ['WOULD CHANGE, and nothing has changed yet:', ...lines.map(l => `- ${l}`)];

    git(['add', '-A'], next);
    git(['commit', '-q', '-m', `Changed as asked${byRun ? ' on the page' : ''}: ${Object.keys(changes).filter(k => SAID[k]).map(k => SAID[k].toLowerCase()).join(', ') || 'nothing new'}`], next);
    const commit = git(['rev-parse', 'HEAD'], next);
    let why = 'this copy is from before changes were saved without it. This is the last time';
    if (allowed) {
      try {
        git(['push', '-q', 'origin', 'HEAD:refs/heads/main'], next);
        if (!git(['ls-remote', 'origin', 'refs/heads/main']).startsWith(commit)) throw new Error('it did not arrive on main');
        why = '';
      } catch (err) { why = `main did not take it (${reason(err)})`; }
    }
    if (why && byRun) throw new Error(why);
    if (why) {
      const branch = `claude/change-${commit.slice(0, 8)}`;
      git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], next);
      return [`ONE PRESS NEEDED: ${why}. The change waits on the branch ${branch}:`, ...lines.map(l => `- ${l}`)];
    }
    // This session goes on with what is now in place.
    for (const f of fs.readdirSync(next).filter(f => f !== '.git')) {
      fs.rmSync(path.join(folder, f), { recursive: true, force: true });
      fs.cpSync(path.join(next, f), path.join(folder, f), { recursive: true });
    }
    git(['update-ref', 'refs/remotes/origin/main', commit]);
    try { git(['merge-base', '--is-ancestor', 'HEAD', commit]); git(['reset', '-q', commit]); } catch { /* it has work of its own, which stays */ }
    return ['SAVED. It counts from the next run:', ...lines.map(l => `- ${l}`)];
  } finally {
    try { git(['worktree', 'remove', '--force', next]); } catch { /* there was none */ }
    fs.rmSync(tmp, { recursive: true, force: true });
    try { git(['worktree', 'prune']); } catch { /* the folder is no repository */ }
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [how, folder, given, release = path.join(kit, 'release.json')] = process.argv.slice(2);
  try {
    if (!['look', 'save'].includes(how) || !folder || !given) throw new Error('Usage: node setup/change.mjs look|save <folder> \'{"timezone":"America/Denver"}\' [release.json]');
    console.log(change(how, path.resolve(folder), details(given), json(release)).join('\n'));
  } catch (err) { console.error(`NOT CHANGED: ${reason(err)}`); process.exitCode = 1; }
}
