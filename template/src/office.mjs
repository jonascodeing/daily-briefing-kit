/**
 * The words in a Word, Excel or PowerPoint file (.docx, .xlsx, .pptx): zip files with XML in them.
 * Only what is needed to read them, so that nothing has to be installed. Never runs anything in them.
 */
import { inflateRawSync } from 'node:zlib';

const MOST = 60 * 1024 * 1024, ROWS = 2000;

/** The files in a zip whose names match: Map of name → text. */
export function unzip(buf, wanted) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a file of this kind');
  const out = new Map();
  let at = buf.readUInt32LE(end + 16), room = MOST;
  for (let n = buf.readUInt16LE(end + 10); n > 0 && buf.readUInt32LE(at) === 0x02014b50; n--) {
    const way = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), long = buf.readUInt16LE(at + 28), start = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + long);
    if (wanted.test(name)) {
      const from = start + 30 + buf.readUInt16LE(start + 26) + buf.readUInt16LE(start + 28), raw = buf.subarray(from, from + size);
      const data = way === 8 ? inflateRawSync(raw, { maxOutputLength: room }) : raw;
      if ((room -= data.length) <= 0) throw new Error('too large to read');
      out.set(name, data.toString('utf8'));
    }
    at += 46 + long + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = s => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex || dec ? String.fromCodePoint(Math.min(0x10ffff, parseInt(hex || dec, hex ? 16 : 10))) : NAMED[name] ?? all));
const attr = (tag, name) => plain(tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? '');
const inOrder = (files, re) => [...files].filter(([n]) => re.test(n)).sort(([a], [b]) => a.match(/\d+/)?.[0] - b.match(/\d+/)?.[0]);

/** Running text of Word (w:) and PowerPoint (a:). What a change took out is in other tags and stays out. */
function words(xml, p) {
  let out = '';
  for (const m of xml.matchAll(new RegExp(`<${p}:t(?:\\s[^>]*)?>([^<]*)</${p}:t>|<${p}:(tab|br|cr)\\b[^>]*/>|</${p}:(p|tc|tr)>`, 'g'))) {
    if (m[1] !== undefined) out += plain(m[1]);
    else if (m[2]) out += m[2] === 'tab' ? '\t' : '\n';
    else if (m[3] === 'p') out += '\n';
    else out = `${out.replace(/\n+$/, '')}${m[3] === 'tc' ? '\t' : '\n'}`;
  }
  return out.replace(/\t\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Excel keeps a date as a number of days, and only the look of the cell says that it is one. */
function dateLooks(styles) {
  const own = new Map([...styles.matchAll(/<numFmt\b[^>]*>/g)].map(([t]) => [attr(t, 'numFmtId'), attr(t, 'formatCode')]));
  const isDate = id => (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[ymdh]/i.test((own.get(String(id)) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
  return [...(styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0] || '').matchAll(/<xf\b[^>]*>/g)].map(([t]) => isDate(Number(attr(t, 'numFmtId'))));
}
const spelled = (days, from1904) => { const s = new Date(Math.round((days + (from1904 ? 1462 : 0) - 25569) * 86400) * 1000).toISOString(); return days < 1 ? s.slice(11, 16) : days % 1 ? s.slice(0, 16).replace('T', ' ') : s.slice(0, 10); };
const column = ref => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function sheets(files) {
  const book = files.get('xl/workbook.xml') || '', links = files.get('xl/_rels/workbook.xml.rels') || '', from1904 = /date1904="(?:1|true)"/.test(book);
  const target = new Map([...links.matchAll(/<Relationship\b[^>]*>/g)].map(([t]) => [attr(t, 'Id'), attr(t, 'Target').replace(/^\/?(?:xl\/)?/, 'xl/')]));
  const text = xml => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(m => plain(m[1])).join('');
  const shared = [...(files.get('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => text(m[1] || '')), dates = dateLooks(files.get('xl/styles.xml') || '');
  return [...book.matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => {
    const xml = files.get(target.get(attr(tag, 'r:id'))) || '', rows = [];
    let left = 0;
    for (const [, inside] of xml.matchAll(/<row\b[^>]*[^/]>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const [, tag, body = ''] of inside.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const kind = attr(tag, 't'), v = plain(body.match(/<v[^>]*>([^<]*)<\/v>/)?.[1] ?? '');
        const says = kind === 's' ? shared[v] : kind === 'inlineStr' ? text(body) : kind === 'b' ? (v === '1' ? 'yes' : 'no') : !kind || kind === 'n' ? (v !== '' && dates[attr(tag, 's') || 0] && Number(v) >= 0 && Number(v) < 2958466 ? spelled(Number(v), from1904) : v) : v;
        const at = attr(tag, 'r') ? column(attr(tag, 'r')) : cells.length;
        if (says && at < 200) cells[at] = says.replace(/\s+/g, ' ');
      }
      if (!cells.length) continue;
      if (rows.length < ROWS) rows.push(Array.from(cells, c => c ?? '').join('\t')); else left++;
    }
    return `## ${attr(tag, 'name')}\n${rows.join('\n') || '(empty)'}${left ? `\n(${left} more rows not shown)` : ''}`;
  }).join('\n\n');
}

/** The text of such a file, by its ending: docx, xlsx or pptx. */
export function officeText(buf, kind) {
  if (kind === 'xlsx') return sheets(unzip(buf, /^xl\/(?:workbook\.xml|sharedStrings\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/));
  if (kind === 'pptx') return inOrder(unzip(buf, /^ppt\/slides\/slide\d+\.xml$/), /./).map(([, xml], i) => `## Slide ${i + 1}\n${words(xml, 'a')}`).join('\n\n');
  const files = unzip(buf, /^word\/(?:document|footnotes)\.xml$/);
  if (!files.has('word/document.xml')) throw new Error('not a file of this kind');
  return [...files].sort(([a], [b]) => a.localeCompare(b)).map(([, xml]) => words(xml, 'w')).filter(Boolean).join('\n\n');
}
