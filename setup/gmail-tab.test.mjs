/** The add-on for Chrome that shows an email from the briefing in the Gmail tab that is open already. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { linkIn, tabFor } from './gmail-tab/links.js';
import { copyFor } from './new-person.mjs';

const ID = '18c2f0a1b2c3d4e5', ME = 'maria@gmail.com', FARM = 'maria@farm.example';
const tab = (id, url, title, more = {}) => ({ id, url, title, incognito: false, windowId: 1, lastAccessed: id, ...more });
const fresh = { id: 99, incognito: false }, box = (n, email, name = 'Gmail') => tab(n + 1, `https://mail.google.com/mail/u/${n}/#inbox`, `Inbox (3) - ${email} - ${name}`);

test('it knows the links that the briefing makes, and no others', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-tab-'));
  try {
    copyFor(dir, { name: 'Maria', email: ME, timezone: 'America/Chicago', sources: ['mail'], accounts: [{ email: FARM, through: 'connection', reads: ['mail'] }] });
    const { gmailThreadUrl } = await import(pathToFileURL(path.join(dir, 'src/home-account.mjs')).href);
    assert.deepEqual(linkIn(gmailThreadUrl(ME, ID)), { mail: ID, email: ME, number: '' });
    // Another account comes by way of Google's chooser, which leads on to the same form.
    const other = new URL(gmailThreadUrl(FARM, ID));
    assert.equal(other.hostname, 'accounts.google.com'); assert.deepEqual(linkIn(other.searchParams.get('continue')), { mail: ID, email: FARM, number: '' });
    // The page's own links no longer offer a helper that is not in the kit.
    assert.doesNotMatch((await import(pathToFileURL(path.join(dir, 'src/link-routing.mjs')).href)).linkRoutingJs(ME), /needs the Mac helper/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepEqual(linkIn(`https://mail.google.com/mail/u/1/#all/${ID}`), { mail: ID, email: '', number: '1' });
  for (const no of ['', 'about:blank', 'nonsense', 'https://mail.google.com/mail/u/0/#inbox', 'https://mail.google.com/mail/u/0/#all/FMfcgzQbfLXyzVwTnKcRdJhPq', `https://mail.google.com/mail/#all/${ID}`,
    'https://mail.google.com/mail/?view=cm&fs=1&authuser=a%40gmail.com', `https://mail.google.com.evil.example/mail/u/0/#all/${ID}`, `http://mail.google.com/mail/u/0/#all/${ID}`, `https://mail.google.com/chat/u/0/#all/${ID}`]) assert.equal(linkIn(no), null, no);
});

test('the tab of the same account is taken, and only its end changes', () => {
  const link = { mail: ID, email: FARM, number: '' };
  const got = tabFor(link, [box(0, ME), box(1, FARM, 'Farm Mail')], fresh);
  assert.equal(got.tab.id, 2); assert.equal(got.address, `https://mail.google.com/mail/u/1/#all/${ID}`);
  assert.equal(tabFor(link, [box(0, ME)], fresh), null, 'the mail of one account is not shown in another');
  assert.equal(tabFor({ mail: ID, email: '', number: '1' }, [box(0, ME), box(1, FARM)], fresh).tab.id, 2);
  // An address in the subject is not the owner, and one name may be the end of another.
  assert.equal(tabFor(link, [tab(5, 'https://mail.google.com/mail/u/0/#all/x', `Ask - ${FARM} - ${ME} - Gmail`)], fresh), null);
  assert.equal(tabFor({ ...link, email: ME }, [box(0, `ana${ME}`)], fresh), null);
  assert.equal(tabFor({ ...link, email: ME }, [box(0, 'Ma.Ria+x@googlemail.com')], fresh).tab.id, 1);
});

test('of several the last one used, and never one that is something else', () => {
  const link = { mail: ID, email: ME, number: '' };
  assert.equal(tabFor(link, [{ ...box(0, ME), id: 7, lastAccessed: 9 }, { ...box(0, ME), id: 8, lastAccessed: 3 }], fresh).tab.id, 7);
  assert.equal(tabFor(link, [{ ...box(0, ME), id: 99 }, { ...box(0, ME), incognito: true }, tab(3, `https://mail.google.com/mail/u/0/?view=cm&fs=1`, `Compose - ${ME} - Gmail`), tab(4, 'https://mail.google.com/chat/u/0/#chat', `Chat - ${ME}`), tab(5, 'https://mail.google.com/mail/u/0/#inbox', 'Gmail')], fresh), null);
});

test('it asks for Gmail alone and can reach nothing', () => {
  const m = JSON.parse(fs.readFileSync(new URL('./gmail-tab/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(m.host_permissions, ['https://mail.google.com/*']);
  assert.equal(m.permissions, undefined); assert.equal(m.content_scripts, undefined); assert.match(m.content_security_policy.extension_pages, /connect-src 'none'/);
});
