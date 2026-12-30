/** Which address is an email from the briefing, and which open tab is the Gmail it belongs to. */

/** A Gmail address and a mailbox can be written in several ways that mean the same one. */
const same = email => { const [name, at] = String(email || '').trim().toLowerCase().split('@'); return !at ? '' : /^(gmail|googlemail)\.com$/.test(at) ? `${name.split('+')[0].replaceAll('.', '')}@gmail.com` : `${name}@${at}`; };

function gmail(address) {
  let u;
  try { u = new URL(address); } catch { return null; }
  const place = u.origin === 'https://mail.google.com' && u.pathname.match(/^\/mail\/(?:u\/(?:(\d+)\/?)?)?$/);
  // One with "view" is a window of its own, such as an email being written or printed.
  return place && !u.searchParams.has('view') ? { number: place[1] || '', email: same(u.searchParams.get('authuser')), hash: u.hash, base: address.split('#')[0] } : null;
}

/** An email as the briefing links it (template/src/home-account.mjs), or null for any other address. */
export function linkIn(address) {
  const at = gmail(address), mail = at?.hash.match(/^#all\/([0-9a-f]{10,20})$/i)?.[1];
  return mail && (at.email || at.number) ? { mail, email: at.email, number: at.number } : null;
}

/** Gmail's title says whose it is, near the end: "Inbox (3) - maria@gmail.com - Gmail". */
const ownerIn = title => same(String(title || '').split(' - ').filter(part => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part.trim())).at(-1));

/** The Gmail tab of the same account that was used last, with the address that shows this email in it; or null. */
export function tabFor(link, tabs, fresh) {
  const mine = tabs.filter(t => {
    const at = t.id !== fresh.id && t.incognito === fresh.incognito && gmail(t.url);
    if (!at) return false;
    const email = ownerIn(t.title) || at.email;
    return link.email && email ? link.email === email : Boolean(link.number) && link.number === at.number;
  }).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  // Only the end of the address changes, so Gmail stays open as it is and nothing is loaded anew.
  return mine.length ? { tab: mine[0], address: `${gmail(mine[0].url).base}#all/${link.mail}` } : null;
}
