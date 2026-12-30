/** Files attached to mail: which are listed, how each is reached, and what comes out of the usual kinds. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { copyFor } from './new-person.mjs';

const DAY = 86400000, FARM = 'maria@farm.example', ME = 'maria@gmail.com', now = new Date();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-attached-')), copy = path.join(dir, 'copy');
copyFor(copy, { name: 'Maria', email: ME, timezone: 'America/Chicago', sources: ['mail'], accounts: [{ email: FARM, through: 'helper', reads: ['mail'] }] });
fs.symlinkSync(path.resolve(import.meta.dirname, '../node_modules'), path.join(copy, 'node_modules'));
const from = f => import(pathToFileURL(path.join(copy, 'src', f)).href);
const { attachedLines, fetched, listAttached, lockAllows, makeReadable } = await from('attached.mjs'), { officeText } = await from('office.mjs');
const { loadConnectorMessages } = await from('gmail-api.mjs'), { dedupeMessages, groupConversations, reconcileThreadStatus } = await from('continuity.mjs'), { resultsIn } = await from('save-connector-results.mjs');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A zip like Office makes them. */
export function zip(files) {
  const parts = [], list = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), packed = zlib.deflateRawSync(data), n = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, n, packed); list.push(entry, n); at += 30 + n.length + packed.length;
  }
  const end = Buffer.alloc(22), dirs = Buffer.concat(list);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dirs.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dirs, end]);
}

const letter = (id, account, more = {}) => ({ id, threadId: `t${id}`, sender: 'Joan Reyes <joan@seed.example>', toRecipients: [account], subject: `Mail ${id}`, date: new Date(now - (more.days ?? 0.2) * DAY).toISOString(), plaintextBody: more.body || 'Please look at the attached file. What do you think?', labelIds: more.labels || ['INBOX'], attachments: (more.files || []).map(f => (typeof f === 'string' ? { filename: f } : f)) });
const list = (messages, options = {}) => {
  const all = loadConnectorMessages('', ME, messages.map(([account, m]) => ({ sourceAccount: account, messages: [m] })));
  return listAttached(reconcileThreadStatus(groupConversations(dedupeMessages(all), [ME, FARM])), { tagOf: () => 'e1', since: now - 2 * DAY, now, boxes: [{ email: FARM, there: ['f-1'] }], ...options });
};

test('each file is listed once, with the way to it', () => {
  const got = list([
    [ME, letter('1', ME, { files: ['Quote.pdf', 'image001.png', 'invite.ics'], days: 0.1 })], [ME, letter('2', ME, { files: ['film.mov'], days: 0.2 })], [ME, letter('3', ME, { files: ['Old terms.docx'], days: 5 })],
    [ME, letter('4', ME, { files: ['Too old.pdf'], days: 30 })], [ME, letter('5', ME, { files: ['Offer.pdf'], labels: ['INBOX', 'CATEGORY_PROMOTIONS'] })],
    [FARM, letter('6', FARM, { files: [{ filename: 'Dates.xlsx', file: 'f-1', size: 9 }, { filename: 'Huge.pdf', size: 2e7 }], days: 0.3 })]
  ]);
  assert.deepEqual(got.map(a => [a.tag, a.name, a.how, a.isNew]), [['a1', 'Quote.pdf', 'get', true], ['a2', 'film.mov', 'kind', true], ['a3', 'Dates.xlsx', 'here', true], ['a4', 'Huge.pdf', 'away', true], ['a5', 'Old terms.docx', 'get', false]]);
  const words = attachedLines(got).join('\n');
  assert.match(words, /\[a1\].*Joan Reyes: "Quote\.pdf", with \[e1\] "Mail 1" \| NEW \| get it first: messageId 1 in maria@gmail\.com/); assert.match(words, /\[a3\].*is here/); assert.match(words, /\[a4\].*too large/);
  assert.doesNotMatch(attachedLines(got, { fresh: true }).join('\n'), /Old terms/);
  assert.deepEqual(attachedLines([]), []);
});

test('the same mail in two mailboxes: the copy that has arrived is taken', () => {
  const same = (id, account, files) => ({ ...letter(id, account, { files }), toRecipients: [ME, FARM], subject: 'Fence' });
  const got = list([[ME, same('1', ME, ['Quote.pdf'])], [FARM, same('9', FARM, [{ filename: 'Quote.pdf', file: 'f-1' }])]]);
  assert.deepEqual(got.map(a => [a.name, a.how]), [['Quote.pdf', 'here']]);
});

test('with a lock from before, it says so and does not try', () => {
  assert.equal(lockAllows(), true);
  const got = list([[ME, letter('1', ME, { files: ['Quote.pdf'] })]], { allowed: false });
  assert.match(attachedLines(got).join('\n'), /the lock has to be renewed/); assert.doesNotMatch(attachedLines(got).join('\n'), /messageId/);
});

test('what Gmail’s tool fetched is found in the session’s own record', () => {
  const said = [{ type: 'text', text: 'Downloaded from Gmail by Anthropic\'s download_gmail_attachment tool: "Quote.pdf" (application/pdf, 224,739 bytes).' }, { type: 'text', text: '[Resource from Gmail at gmail-attachment://1/0] Binary content (application/pdf, 219.5KB) saved to /root/.claude/projects/x/y/tool-results/mcp-Gmail-blob-1-ab.pdf' }];
  const record = [{ timestamp: now.toISOString(), message: { content: [{ type: 'tool_use', id: 'u1', name: 'mcp__Gmail__download_gmail_attachment', input: { messageId: '1', filename: 'Quote.pdf' } }] } }, { timestamp: now.toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: 'u1', content: said }] } }].map(x => JSON.stringify(x)).join('\n');
  const results = resultsIn(record, () => ''), a = { tag: 'a1', name: 'Quote.pdf', message: '1' };
  let asked = '';
  const got = fetched(a, results, f => { asked = f; return Buffer.from('%PDF'); });
  assert.equal(asked, '/root/.claude/projects/x/y/tool-results/mcp-Gmail-blob-1-ab.pdf');
  assert.match(makeReadable(a, got, path.join(dir, 'out')), /^a1 "Quote\.pdf": read .*a1\.pdf/);
  assert.equal(fetched({ ...a, message: '2' }, results, () => ''), null); assert.equal(fetched({ ...a, name: 'Other.pdf' }, results, () => ''), null);
  assert.match(makeReadable({ ...a, name: '../../x.csv' }, { data: Buffer.from('a,b') }, path.join(dir, 'out')), /out\/a1\.txt$/);
});

test('Word, Excel and PowerPoint become words, with their tables and dates', () => {
  const word = zip({ 'word/document.xml': '<w:document><w:p><w:r><w:t>Quote for </w:t></w:r><w:r><w:t xml:space="preserve">Joan &amp; Sons</w:t></w:r><w:del><w:r><w:delText>old price</w:delText></w:r></w:del></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Fence</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>$1,250</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:document>', 'word/media/x.png': 'no' });
  assert.equal(officeText(word, 'docx'), 'Quote for Joan & Sons\nFence\t$1,250');
  const excel = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Dates" sheetId="1" r:id="rId3"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId3" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>What</t></si><si><r><t>Seed</t></r><r><t>s</t></r></si></sst>', 'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="&quot;day&quot; 0"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>When</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="2"><v>7</v></c><c r="C2" s="1"><v>46391</v></c><c r="D2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>'
  });
  assert.equal(officeText(excel, 'xlsx'), '## Dates\nWhat\t\tWhen\nSeeds\t7\t2027-01-04\t2');
  const slides = zip({ 'ppt/slides/slide10.xml': '<p><a:p><a:r><a:t>Last</a:t></a:r></a:p></p>', 'ppt/slides/slide2.xml': '<p><a:p><a:r><a:t>First</a:t></a:r></a:p></p>' });
  assert.equal(officeText(slides, 'pptx'), '## Slide 1\nFirst\n\n## Slide 2\nLast');
  assert.throws(() => officeText(Buffer.from('not a zip at all, only words'), 'docx'));
});
