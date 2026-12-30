/**
 * Further Google accounts of {{NAME}} that Claude cannot connect itself. In each a small script
 * (helper/script.js) sends its mail once an hour, received and sent, to a branch of this private
 * repository, sealed with the memory's key, and each file attached to it beside it. This only reads it.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { helped } from './person.mjs';
import { decryptState, unseal } from './state-store.mjs';

export const BOX_FILE = 'account.enc';
/** Each account has a branch of its own. Its name does not say whose it is. */
export const branchOf = email => `account-${crypto.createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 10)}`;

/** Sent every hour. After this long the page says that newer mail is missing; after the second, none of it is used. */
export const LATE_AFTER_HOURS = 5, TOO_OLD_AFTER_HOURS = 72;

export function judgeBox(data, now) {
  const at = Date.parse(data?.exportedAt || '');
  if (!at) return { status: 'error', error: 'it does not say when it was sent' };
  const hours = (now - at) / 3600000;
  return { status: hours > TOO_OLD_AFTER_HOURS ? 'old' : hours > LATE_AFTER_HOURS ? 'late' : 'fresh', sentAt: new Date(at).toISOString() };
}

/**
 * What the scripts sent: [{ email, label, reads, status, sentAt, data, error }]. Never throws.
 * `status` is fresh, late, old (not used), missing (nothing was sent yet) or error.
 * BRIEFING_BOXES names a folder with plain files instead, for practice runs.
 */
export function loadBoxes({ accounts = helped, cwd = process.cwd(), now = new Date() } = {}) {
  const git = gitIn(cwd);
  return accounts.map(({ email, label, reads }) => {
    const about = { email, label, reads, sentAt: '', data: null }, branch = branchOf(email);
    try {
      let data;
      if (process.env.BRIEFING_BOXES) {
        const file = `${process.env.BRIEFING_BOXES}/${branch}.json`;
        if (!fs.existsSync(file)) return { ...about, status: 'missing' };
        data = JSON.parse(fs.readFileSync(file, 'utf8'));
      } else {
        if (!git(['ls-remote', 'origin', `refs/heads/${branch}`]).toString().trim()) return { ...about, status: 'missing' };
        // The branch is written anew each time, so it is taken as it is.
        git(['fetch', '-q', '--depth', '1', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
        data = decryptState(git(['show', `origin/${branch}:${BOX_FILE}`]), undefined, BOX_FILE);
      }
      if (String(data.email).toLowerCase() !== email.toLowerCase()) return { ...about, status: 'error', error: 'it is from another account' };
      const { status, sentAt = '', error } = judgeBox(data, now);
      const used = status === 'fresh' || status === 'late';
      return { ...about, status, sentAt, error, data: used ? data : null, there: used ? filesOf(email, git) : [] };
    } catch (err) { return { ...about, status: 'error', error: (err.stderr?.toString() || err.message).trim().split('\n').at(-1) }; }
  });
}

const gitIn = cwd => args => execFileSync('git', args, { cwd, stdio: 'pipe', maxBuffer: 256 * 1024 * 1024 });
/** The attached files that have arrived, by the names the script gave them. */
function filesOf(email, git = gitIn(process.cwd())) {
  const names = process.env.BRIEFING_BOXES ? fs.readdirSync(process.env.BRIEFING_BOXES) : git(['ls-tree', '--name-only', `origin/${branchOf(email)}`]).toString().split('\n');
  return names.filter(f => /^f-[0-9a-f]{20}$/.test(f));
}
/** One of them, opened. loadBoxes has fetched it. */
export function attachedFile(email, file, { cwd = process.cwd() } = {}) {
  if (!/^f-[0-9a-f]{20}$/.test(file)) throw new Error('not the name of an attached file');
  if (process.env.BRIEFING_BOXES) return fs.readFileSync(`${process.env.BRIEFING_BOXES}/${file}`);
  return unseal(gitIn(cwd)(['show', `origin/${branchOf(email)}:${file}`]), undefined, file);
}

/** What they hold, in the shapes the connections are read in. */
export const mailIn = boxes => boxes.filter(b => b.data?.threads).map(b => ({ sourceAccount: b.email, threads: b.data.threads.map(({ id, messages }) => ({ id, messages })) }));
export const eventsIn = boxes => boxes.filter(b => b.data?.events).map(b => ({ summary: b.label, calendarId: b.email, readOnly: true, events: b.data.events }));
export const filesIn = boxes => boxes.filter(b => b.data?.files).map(b => ({ asked: 'modifiedTime', account: b.email, files: b.data.files }));
