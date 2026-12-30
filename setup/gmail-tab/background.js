/**
 * An email clicked in the daily briefing opens in a new tab. If a Gmail tab of the same account is
 * open already, this shows the email there and closes the new one. If none is, the new tab stays.
 *
 * It knows only the address and the title of Gmail tabs. It reads no mail, keeps nothing, and the
 * manifest forbids it to reach any site. A tab that was not opened just now is never closed.
 */
import { linkIn, tabFor } from './links.js';

const NEW = 30000, fresh = new Map(); // tabs opened in the last half minute, and in front

async function look(tab) {
  if (!fresh.has(tab.id)) return;
  if (Date.now() - fresh.get(tab.id) > NEW) { fresh.delete(tab.id); return; }
  const address = tab.pendingUrl || tab.url || '';
  if (!address || address === 'about:blank') return; // not known yet, or a page this may not see
  fresh.delete(tab.id); // looked at once, whatever it is
  const link = linkIn(address);
  if (!link) return;
  try {
    const found = tabFor(link, await chrome.tabs.query({ url: 'https://mail.google.com/*' }), tab);
    if (!found) return;
    await chrome.tabs.update(found.tab.id, { active: true, ...(found.address !== found.tab.url && { url: found.address }) });
    await chrome.windows.update(found.tab.windowId, { focused: true });
    await chrome.tabs.remove(tab.id);
  } catch { /* the Gmail tab was closed in the meantime: the new one stays */ }
}

chrome.tabs.onCreated.addListener(tab => { if (tab.active) { fresh.set(tab.id, Date.now()); look(tab); } });
chrome.tabs.onUpdated.addListener((id, change, tab) => { look(tab); });
chrome.tabs.onRemoved.addListener(id => { fresh.delete(id); });
