/**
 * Companies many people have a bill or subscription with: where "Manage" leads, what sort of
 * thing it is, and which addresses their mail comes from. Each page was opened and answered when
 * it was added here. For a company that is not listed the button leads to its own site
 * (pageOf), never to a link out of an email: those can be faked.
 *
 * `does` is the job a service has. Two with the same one are pointed out once (bills.mjs).
 */
export const GROUPS = ['Home', 'Phone & internet', 'Insurance', 'TV & music', 'Apps & news', 'Health', 'Shopping', 'Car & travel', 'School & family', 'Card', 'Other'];

const PHONE = 'Phone & internet', TV = 'TV & music', APPS = 'Apps & news';
/** [name, account page, group, "bill" or "sub", domains of its mail, does] */
export const BILLERS = [
  ['AT&T', 'https://www.att.com/my/', PHONE, 'bill', 'att.com att-mail.com'],
  ['Verizon', 'https://www.verizon.com/home/myverizon/', PHONE, 'bill', 'verizon.com verizonwireless.com'],
  ['T-Mobile', 'https://www.t-mobile.com/account/', PHONE, 'bill', 't-mobile.com'],
  ['Xfinity', 'https://customer.xfinity.com/', PHONE, 'bill', 'xfinity.com comcast.net comcast.com'],
  ['Spectrum', 'https://www.spectrum.net/', PHONE, 'bill', 'spectrum.net spectrum.com charter.com'],
  ['Cox', 'https://www.cox.com/resaccount/home.html', PHONE, 'bill', 'cox.com'],
  ['Frontier', 'https://frontier.com/login', PHONE, 'bill', 'frontier.com'],
  ['Visible', 'https://www.visible.com/account', PHONE, 'bill', 'visible.com'],
  ['Google Fi', 'https://fi.google.com/account', PHONE, 'bill', ''],
  ['Con Edison', 'https://www.coned.com/en/login', 'Home', 'bill', 'coned.com'],
  ['National Grid', 'https://www.nationalgridus.com/', 'Home', 'bill', 'nationalgridus.com nationalgrid.com'],
  ['Central Hudson', 'https://www.cenhud.com/', 'Home', 'bill', 'cenhud.com'],
  ['PSE&G', 'https://nj.pseg.com/', 'Home', 'bill', 'pseg.com'],
  ['PG&E', 'https://www.pge.com/', 'Home', 'bill', 'pge.com'],
  ['Duke Energy', 'https://www.duke-energy.com/', 'Home', 'bill', 'duke-energy.com'],
  ['Ring', 'https://account.ring.com/', 'Home', 'sub', 'ring.com'],
  ['Google Nest', 'https://store.google.com/subscriptions', 'Home', 'sub', ''],
  ['Geico', 'https://ecams.geico.com/login', 'Insurance', 'bill', 'geico.com'],
  ['Progressive', 'https://account.apps.progressive.com/access/login', 'Insurance', 'bill', 'progressive.com'],
  ['State Farm', 'https://www.statefarm.com/customer-care/manage-your-accounts', 'Insurance', 'bill', 'statefarm.com'],
  ['Allstate', 'https://myaccountrwd.allstate.com/anon/account/login', 'Insurance', 'bill', 'allstate.com'],
  ['Liberty Mutual', 'https://www.libertymutual.com/log-in', 'Insurance', 'bill', 'libertymutual.com'],
  ['USAA', 'https://www.usaa.com/', 'Insurance', 'bill', 'usaa.com'],
  ['Netflix', 'https://www.netflix.com/account', TV, 'sub', 'netflix.com'],
  ['Hulu', 'https://www.hulu.com/account', TV, 'sub', 'hulu.com hulumail.com'],
  ['Disney+', 'https://www.disneyplus.com/account/subscription', TV, 'sub', 'disneyplus.com'],
  ['HBO Max', 'https://auth.hbomax.com/subscription', TV, 'sub', 'hbomax.com max.com'],
  ['Peacock', 'https://www.peacocktv.com/account/plans', TV, 'sub', 'peacocktv.com'],
  ['Paramount+', 'https://www.paramountplus.com/account/', TV, 'sub', 'paramountplus.com'],
  ['YouTube Premium', 'https://www.youtube.com/paid_memberships', TV, 'sub', 'youtube.com', 'music'],
  ['YouTube TV', 'https://tv.youtube.com/', TV, 'sub', ''],
  ['Sling', 'https://www.sling.com/account', TV, 'sub', 'sling.com'],
  ['Fubo', 'https://www.fubo.tv/account', TV, 'sub', 'fubo.tv'],
  ['Spotify', 'https://www.spotify.com/account/subscription/', TV, 'sub', 'spotify.com', 'music'],
  ['Apple Music', 'https://apps.apple.com/account/subscriptions', TV, 'sub', '', 'music'],
  ['Amazon Music', 'https://music.amazon.com/settings', TV, 'sub', '', 'music'],
  ['SiriusXM', 'https://care.siriusxm.com/login_view.action', TV, 'sub', 'siriusxm.com'],
  ['Audible', 'https://www.audible.com/account/overview', TV, 'sub', 'audible.com'],
  ['iCloud+', 'https://apps.apple.com/account/subscriptions', APPS, 'sub', '', 'files'],
  ['Google One', 'https://one.google.com/settings', APPS, 'sub', '', 'files'],
  ['Dropbox', 'https://www.dropbox.com/account/plan', APPS, 'sub', 'dropbox.com dropboxmail.com', 'files'],
  ['Microsoft 365', 'https://account.microsoft.com/services', APPS, 'sub', '', 'files'],
  ['Adobe', 'https://account.adobe.com/plans', APPS, 'sub', 'adobe.com'],
  ['ChatGPT', 'https://chatgpt.com/#settings/Subscription', APPS, 'sub', 'openai.com', 'AI'],
  ['LinkedIn Premium', 'https://www.linkedin.com/mypreferences/d/manage-premium', APPS, 'sub', ''],
  ['Grammarly', 'https://account.grammarly.com/subscription', APPS, 'sub', 'grammarly.com'],
  ['1Password', 'https://my.1password.com/', APPS, 'sub', '1password.com', 'passwords'],
  ['ExpressVPN', 'https://www.expressvpn.com/subscriptions', APPS, 'sub', 'expressvpn.com', 'VPN'],
  ['Squarespace', 'https://account.squarespace.com/', APPS, 'sub', 'squarespace.com'],
  ['Namecheap', 'https://ap.www.namecheap.com/', APPS, 'sub', 'namecheap.com'],
  ['Zoom', 'https://zoom.us/billing', APPS, 'sub', 'zoom.us'],
  ['QuickBooks', 'https://accounts.intuit.com/app/account-manager/products', APPS, 'sub', ''],
  ['Backblaze', 'https://www.backblaze.com/user_signin.htm', APPS, 'sub', 'backblaze.com'],
  ['Patreon', 'https://www.patreon.com/settings/memberships', APPS, 'sub', 'patreon.com'],
  ['Substack', 'https://substack.com/settings', APPS, 'sub', 'substack.com'],
  ['The New York Times', 'https://www.nytimes.com/account', APPS, 'sub', 'nytimes.com'],
  ['The New Yorker', 'https://www.newyorker.com/account/profile', APPS, 'sub', 'newyorker.com'],
  ['The Economist', 'https://myaccount.economist.com/s/', APPS, 'sub', 'economist.com'],
  ['Strava', 'https://www.strava.com/account', 'Health', 'sub', 'strava.com'],
  ['Headspace', 'https://www.headspace.com/subscription/manage', 'Health', 'sub', 'headspace.com', 'meditation'],
  ['Calm', 'https://www.calm.com/profile', 'Health', 'sub', 'calm.com', 'meditation'],
  ['Duolingo', 'https://www.duolingo.com/settings/super', 'School & family', 'sub', 'duolingo.com'],
  ['Amazon Prime', 'https://www.amazon.com/yourmembershipsandsubscriptions', 'Shopping', 'sub', ''],
  ['Walmart+', 'https://www.walmart.com/plus/account', 'Shopping', 'sub', ''],
  ['Costco', 'https://www.costco.com/AccountHomeView', 'Shopping', 'sub', 'costco.com'],
  ['Instacart+', 'https://www.instacart.com/store/account/instacart-plus', 'Shopping', 'sub', 'instacart.com'],
  ['HelloFresh', 'https://www.hellofresh.com/my-account/deliveries/menu', 'Shopping', 'sub', 'hellofresh.com'],
  ['E-ZPass New York', 'https://www.e-zpassny.com/', 'Car & travel', 'bill', 'e-zpassny.com'],
  ['Chase card', 'https://www.chase.com/', 'Card', 'bill', ''],
  ['American Express card', 'https://www.americanexpress.com/', 'Card', 'bill', ''],
  ['Capital One card', 'https://www.capitalone.com/', 'Card', 'bill', ''],
  ['Citi card', 'https://www.citi.com/', 'Card', 'bill', ''],
  ['Discover card', 'https://www.discover.com/', 'Card', 'bill', '']
].map(([name, url, group, kind, domains, does = '']) => ({ name, url, group, kind, domains: domains.split(' ').filter(Boolean), does }));

/** Said on the page for two that have the same job. */
export const DOES = { music: 'Both play music.', files: 'Both keep your files.', AI: 'Both are AI assistants.', passwords: 'Both keep your passwords.', VPN: 'Both are a VPN.', meditation: 'Both are for meditation.' };

/** What a company says about its bills by email, where it was looked up. */
export const HOW_TO = { 'AT&T': 'AT&T always emails “Your bill is ready” to your billing address. If it is not here, it goes to another address or to spam. Open AT&T, go to your profile, and see which email address is there.' };

/** Mail from these is about a card or a bank account, so the company that charged is another one. */
const BANKS = 'chase.com capitalone.com americanexpress.com aexp.com discover.com citi.com citibank.com bankofamerica.com wellsfargo.com usbank.com pnc.com td.com tdbank.com truist.com ally.com sofi.com chime.com navyfederal.org schwab.com barclaysus.com synchronybank.com synchrony.com mtb.com keybank.com citizensbank.com regions.com 53.com'.split(' ');
/** These send receipts for many companies, so the address does not say whose bill it is. */
const COUNTERS = 'apple.com google.com paypal.com stripe.com squareup.com square.com intuit.com quickbooks.com bill.com shopify.com amazon.com microsoft.com venmo.com zellepay.com klarna.com affirm.com paddle.com paddle.net recurly.com chargebee.com fastspring.com invoicecloud.com invoicecloud.net paymentus.com paymentus.net doxo.com freshbooks.com waveapps.com xero.com'.split(' ');
const PRIVATE = /^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|gmx|proton|protonmail|mail|zoho)\.[a-z.]+$/;

/** "info@account.netflix.com" → "netflix.com" */
export function siteOf(address) {
  const host = String(address || '').toLowerCase().split('@').pop().replace(/[^a-z0-9.-]/g, ''), p = host.split('.').filter(Boolean);
  if (p.length < 2) return '';
  return p.slice(p.length > 2 && /^(?:co|com|org|net|gov|ac|edu)$/.test(p.at(-2)) && p.at(-1).length === 2 ? -3 : -2).join('.');
}
export const isBank = address => BANKS.includes(siteOf(address));
export const isPrivate = address => PRIVATE.test(siteOf(address));
/** Whether the address alone does not tell which company the bill is from. */
export const forOthers = address => COUNTERS.includes(siteOf(address)) || isBank(address) || isPrivate(address);

const plain = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/^the\s+/, '').replace(/[^a-z0-9+]+/g, '');
export const sameName = (a, b) => plain(a) === plain(b);
export const billerNamed = name => BILLERS.find(b => sameName(b.name, name));
export const billerFrom = address => { const site = siteOf(address); return site && BILLERS.find(b => b.domains.includes(site)); };

/** Where "Manage" leads: the page listed above, or else the company's own site, if its mail came from there. */
export const pageOf = (name, address) => billerNamed(name)?.url || billerFrom(address)?.url || (address && siteOf(address) && !forOthers(address) ? `https://${siteOf(address)}/` : '');
