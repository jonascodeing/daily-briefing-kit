/**
 * The parts of the page around the briefing: the filter that three pages share, the sorted mail (#mail), the
 * calendar (#calendar), the introduction and settings (#start), feedback (#feedback), and at the foot
 * who makes it, with a way to support that. What they do in the browser is in page/choices.js, mail.js, filter.js, cal-live.js,
 * calendar.js, accounts.js, start.js and talk.js.
 */
import { GROUPS } from './billers.mjs';
import { gmailThreadUrl, openAs } from './home-account.mjs';
import { maker } from './maker.mjs';
import { accountOf, accounts, chose, commit, mailboxes, person, reads, sources, version } from './person.mjs';
import { LEVELS } from './priority.mjs';
import { KINDS, SAFETY, SOURCES, includes } from './sources.mjs';
import { lines, noted } from './trouble.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** What belongs to something that is not read is not shown: page.css. */
export const without = () => KINDS.filter(k => !reads(k)).join(' ');
const them = maker.name || 'the maker';
/** The top of a page that opens over the briefing. */
const top = (id, title, more = '') => `<div class="task-top"><div class="wrap"><div class="bar"><h2 id="${id}-title" tabindex="-1" autofocus>${title}</h2><button type="button" class="check" data-close>Back to the briefing</button></div>${more}</div></div>`;

/** First in the page: notes what breaks later. Words of a message that could quote mail are left out. */
export const watchErrors = `<script>window.briefingErrors = [];
(function () {
  function note(err, line) {
    if (!err || !/^(Type|Reference|Range|Syntax)Error$/.test(err.name)) return;
    var words = /JSON|token/i.test(err.message) ? '' : ': ' + String(err.message).replace(/"[^"]*"/g, '…').slice(0, 120);
    if (window.briefingErrors.length < 5) window.briefingErrors.push(err.name + words + (line ? ' (line ' + line + ')' : ''));
    var show = function () { var b = document.getElementById('broke'); if (b) { b.hidden = false; b.parentNode.hidden = false; } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
  }
  addEventListener('error', function (e) { note(e.error, e.lineno); });
  addEventListener('unhandledrejection', function (e) { note(e.reason); });
})();</script>`;

/** Said at the top of the page if the run or the page had a problem. */
export function troubleNote() {
  const report = said => `<a class="open-talk" data-at="problem" href="https://github.com/${maker.kit}/issues/new?title=${encodeURIComponent('Problem: the page')}" target="_blank" rel="noopener">${said}</a>`;
  return `${noted().length ? `<p>Something went wrong while this was made. The rest is as it should be. ${report('Report it')}</p>` : ''}<p id="broke" hidden>A part of this page did not work. ${report('Report it')}</p>`;
}
export const anyTrouble = () => noted().length > 0;

/** The account something was sent to, as the filter knows it: "a0" is the first mailbox. */
export const boxCode = email => { const i = mailboxes.findIndex(a => a.email.toLowerCase() === String(email || '').toLowerCase()); return i < 0 ? '' : `a${i}`; };

/**
 * The filter, the same on the Briefing, under Tasks and under Mail: first where it comes from, then the
 * bucket within email, then how pressing it is. One choice holds for all three (page/filter.js, which also
 * puts the buckets in, by the names they have now). `on` is the place, `more` what only that place can filter by.
 */
const oneOf = (by, name, list, cls = '') => `<label${cls}><span>${name}</span><select data-by="${by}">${list.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></label>`;
export const filterButton = on => `<button type="button" class="check filter-open" aria-expanded="false" aria-controls="filter-${on}">Filter</button>`;
export const filterBar = (on, more = '') => {
  const each = mailboxes.length > 1 ? mailboxes.map(a => [boxCode(a.email), `Email to ${a.label || a.email}`]) : [];
  const from = on === 'mail' ? [['', 'All email'], ...each]
    : [['', 'Everywhere'], ...(mailboxes.length ? [['mail', each.length ? 'All email' : 'Email'], ...each] : []), ...(reads('texts') ? [['text', 'Texts']] : []), ...(reads('calendar') ? [['event', 'Calendar']] : []), ...(on === 'tasks' ? [['own', 'Your own tasks']] : [])];
  return `<div class="filters" id="filter-${on}" data-filter="${on}">
        ${from.length > 2 ? oneOf('from', 'Where from', from) : ''}
        ${mailboxes.length ? oneOf('bucket', 'Email bucket', [['', 'All buckets']]) : ''}
        ${oneOf('level', 'Priority', [['', 'Any priority'], ...Object.entries(LEVELS)])}
        ${more}</div>
      <p class="filter-says small" data-says="${on}" hidden><span role="status"></span> <button type="button" class="link-btn" data-clear>Clear the filter</button></p>`;
};

/** The new mail in a few lines, at the end of the briefing. */
export const mailSide = () => `<section class="group for-mail" id="mail-box"><div class="group-top"><h2>New mail, <span class="mail-count">0</span></h2></div>
      <p class="small" id="mail-hint">Sorted into your buckets. Press one to see its mail.</p>
      <ul id="mail-side"></ul>
      <div class="set"><button type="button" class="kit-btn open-mail">Open all mail</button><button type="button" class="link-btn open-start" data-at="buckets">Change the buckets</button><button type="button" class="link-btn open-start" data-at="accounts">Add an account</button></div></section>`;

export const mailPage = () => `
<div class="view" id="mail-page" data-view="mail" hidden>
  <div class="band"><div class="wrap">
    <h2 class="vh">Mail</h2>
    <div class="tools">
      <label class="find"><span>Search</span><input type="search" id="mail-find" placeholder="Name or word" autocomplete="off"></label>
      <label><span>Show</span><select id="mail-since"><option value="new">What is new</option><option value="week">The whole week</option><option value="wants">What wants an answer</option></select></label>
      ${filterButton('mail')}
      ${filterBar('mail')}
    </div></div></div>
  <div class="wrap body">
    <p class="small"><span id="mail-about"></span> Press a message to read it. Moving one here changes nothing in ${mailboxes.some(a => a.kind === 'google') ? 'Gmail' : 'Outlook'}. <button type="button" class="link-btn open-start" data-at="buckets">Change the buckets</button></p>
    <ul id="mail-list"></ul>
    <p id="mail-none" hidden></p>
    <button type="button" class="check" id="mail-more" hidden>Show more</button>
  </div>
</div>`;

const OFTEN = [['month', 'Every month'], ['quarter', 'Every 3 months'], ['half', 'Every 6 months'], ['year', 'Every year'], ['week', 'Every week'], ['once', 'Just once']];
const options = list => list.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
const pickFile = (id, words, more) => `<label class="check pick-file" id="${id}"><span>${words}</span><input type="file" class="vh" ${more}></label>`;

/** The bills and subscriptions at #bills, drawn by page/bills.js from `sections.bills`. Off until it is switched on. */
export const billsPage = bills => !bills ? '' : `
<div class="view" id="bills-page" data-view="bills" hidden>
<div id="bills-off"${bills.on ? ' hidden' : ''}><div class="band"><div class="wrap">
    <div class="bottom-line"><p>Bills and subscriptions</p><h2>All of them in one place: what each one costs, when it is due, and a button to its account page.</h2></div>
  </div></div>
  <div class="wrap body bills-ask">
    <h3>This is off until you turn it on</h3>
    <ul class="safety">
      ${bills.mail ? '<li>Your next daily briefing then looks through about a year of your email, once, for bills and receipts and nothing else. After that it looks at new mail only.</li>' : '<li>You did not choose email, so nothing is looked up. You type your bills in, or take a photo of them.</li>'}
      <li>Paper bills fit in too: take a photo, or type them in.</li>
      <li>It pays nothing and cancels nothing. It never signs in to a company or a bank, and never asks for a password.</li>
    </ul>
    <div class="look-do"><button type="button" class="kit-btn" data-bill-on>Turn it on</button><button type="button" class="link-btn" id="bills-hide">No thanks, hide this</button></div>
  </div></div>
<div id="bills-on"${bills.on ? '' : ' hidden'}><div class="band"><div class="wrap">
    <div class="bottom-line"><p>Bills and subscriptions</p><h2 id="bills-line" tabindex="-1"></h2><p id="bill-soon" hidden></p>
      <div class="bill-jump"><button type="button" class="link-btn" data-bill-jump="bill-subs">All subscriptions</button><button type="button" class="link-btn" data-bill-jump="bill-bills">All bills</button><button type="button" class="link-btn" data-bill-paper>Add a paper bill</button><button type="button" class="link-btn" data-bill-ways>Is one missing?</button></div></div>
    <dl id="bill-sums"></dl>
    <div id="bill-month"><h3 class="band-name">The next 30 days</h3><div class="bill-strip" tabindex="0" role="group" aria-label="The next 30 days"><div id="bill-days"></div></div></div>
  </div></div>
  <div class="wrap body">
    <div class="bill-first">
      <section class="group" id="bill-turn"><div class="group-top"><h2><span class="gold">Your turn</span></h2></div><ul class="looks" id="bill-pay"></ul></section>
      <section class="group" id="bill-look"><div class="group-top"><h2>Worth a look</h2></div><ul class="looks" id="bill-looks"></ul><button type="button" class="link-btn" id="bill-more" hidden></button></section>
    </div>
    <div class="bill-lists">
      <div class="bill-tools-top"><button type="button" class="kit-btn" data-bill-paper>Add a paper bill</button><button type="button" class="plain" data-bill-add>Type one in</button><label>Sort by <select id="bill-sort"><option value="next">Next date</option><option value="cost">What it costs</option><option value="name">Name</option></select></label></div>
      <section class="group"><div class="group-top"><h2>Subscriptions</h2><span class="small" id="bill-subs-sum"></span></div><ul id="bill-subs"></ul></section>
      <section class="group"><div class="group-top"><h2>Bills</h2><span class="small" id="bill-bills-sum"></span></div><ul id="bill-bills"></ul></section>
      <details id="bill-ended"><summary id="bill-ended-name"></summary><ul id="bill-ended-list"></ul></details>
      <section class="group" id="bill-year" hidden><div class="group-top"><h2 id="bill-year-name"></h2><div class="pick" id="bill-years" role="group" aria-label="Which year"></div></div>
        <p class="bill-year-sum" id="bill-year-sum"></p>
        <table><thead><tr><th>Company</th><th>Payments</th><th>In all</th></tr></thead><tbody id="bill-year-rows"></tbody></table>
        <div class="bill-tools"><button type="button" class="link-btn" id="bill-year-more" hidden></button><button type="button" class="check" id="bill-year-copy">Copy the list for a spreadsheet</button></div>
        <p class="small" id="bill-year-says"></p></section>
    </div>
    <aside class="bill-aside">
      <section id="bill-where"><h3>Where it goes in a month</h3><ul id="bill-groups"></ul><p class="small" id="bill-group-says" role="status"></p></section>
      <section class="bill-missing"><h3>Is one missing?</h3><p>Some companies never send the bill by email. There are four ways to have it here anyway.</p><button type="button" class="check" data-bill-ways>Show me how</button></section>
    </aside>
  </div></div>
</div>
<dialog id="bill-sheet" class="sheet" aria-labelledby="bill-sheet-name"><h2 id="bill-sheet-name" tabindex="-1"></h2>
  <datalist id="bill-known">${bills.known.map(k => `<option value="${esc(k[0])}">`).join('')}</datalist>
  <form id="bill-form" novalidate>
    <label class="big"><span>Company</span><input type="text" name="name" maxlength="60" list="bill-known" autocomplete="off"></label>
    <div class="two"><label class="big"><span>How much?</span><input type="text" name="amount" inputmode="decimal" placeholder="$" autocomplete="off"></label>
    <label class="big"><span>How often?</span><select name="every">${options([...OFTEN, ['', 'Not known yet']])}</select></label></div>
    <label class="tickbox"><input type="checkbox" name="varies"><span>It is a different amount each time</span></label>
    <div class="two"><label class="big"><span>Next on</span><input type="date" name="next"></label>
    <label class="big"><span>Who pays it?</span><select name="pays">${options([['auto', 'It comes off by itself'], ['me', 'I pay it myself'], ['', 'Not known yet']])}</select></label></div>
    <div class="two"><label class="big"><span>What is it?</span><select name="kind"><option value="bill">A bill</option><option value="sub">A subscription</option></select></label>
    <label class="big"><span>What is it for?</span><select name="group">${options(GROUPS.map(g => [g, g]))}</select></label></div>
    <label class="big"><span>Its account page</span><input type="text" name="url" inputmode="url" placeholder="Not needed" autocomplete="off"></label>
    <p class="saved" id="bill-form-says" role="status"></p>
    <div class="sheet-do"><button type="submit" class="kit-btn">Save</button><button type="button" class="plain" data-bill-close>Cancel</button></div>
  </form>
  <form id="bill-paper" novalidate hidden>
    <div id="bill-photo-part">
      <div class="bill-shoot">${pickFile('bill-shoot', 'Take a photo', 'accept="image/*" capture="environment"')}${pickFile('bill-choose', 'Choose a photo or PDF', 'accept="image/*,application/pdf" multiple')}</div>
      <ul id="bill-photos" class="own-files"></ul>
      <fieldset class="bill-what"><legend>What is it?</legend><label class="tickbox"><input type="radio" name="what" value="bill" checked><span>One bill</span></label><label class="tickbox"><input type="radio" name="what" value="statement"><span>A statement from my bank or card</span></label></fieldset>
    </div>
    <p id="bill-no-photo" hidden>Photos cannot be kept here just now, so type in what the bill says.</p>
    <div id="bill-paper-one">
      <p class="small">With a photo you can leave the rest empty. Your next daily briefing reads it and fills it in, and then asks you whether it is right.</p>
      <label class="big"><span>Company</span><input type="text" name="name" maxlength="60" list="bill-known" autocomplete="off"></label>
      <div class="two"><label class="big"><span>How much?</span><input type="text" name="amount" inputmode="decimal" placeholder="$" autocomplete="off"></label>
      <label class="big"><span>Pay by</span><input type="date" name="next"></label></div>
      <label class="big"><span>How often does it come?</span><select name="every">${options([['', 'Not sure'], ['once', 'Just this once'], ...OFTEN.filter(o => !['once', 'week'].includes(o[0]))])}</select></label>
    </div>
    <p class="small" id="bill-paper-many" hidden>Your next daily briefing looks for charges that seem to be a bill or a subscription, and asks you about each one. The statement is removed from this page after that.</p>
    <p class="saved" id="bill-paper-says" role="status"></p>
    <div class="sheet-do"><button type="submit" class="kit-btn">Save</button><button type="button" class="plain" data-bill-close>Cancel</button></div>
  </form>
  <div id="bill-ways">
    <ol>
      ${bills.mail ? `<li><h3>Have them email you</h3><p id="bill-way-mail"></p><p><a class="check" id="bill-way-open" target="_blank" rel="noopener" hidden></a></p></li>
      <li><h3>Let your bank tell you</h3><p>This one catches everything, also what you forgot about. In your bank’s app, open Alerts and have it email you about every charge. You do it once for each card. From then on, everything that repeats shows up here.</p></li>` : '<li hidden><p id="bill-way-mail"></p><a id="bill-way-open"></a></li>'}
      <li><h3>Show it to Claude</h3><p>A photo of the bill, or a statement from your bank. One statement often shows all of them.</p><p><button type="button" class="check" data-bill-paper>Add a photo or PDF</button></p></li>
      <li><h3>Type it in once</h3><p>Then this page reminds you each time, and asks for the amount if it changes.</p><p><button type="button" class="check" data-bill-type>Type it in</button></p></li>
    </ol>
    <p class="small">Your briefing never signs in to a company or a bank for you, and never asks for a password.</p>
    <div class="sheet-do"><button type="button" class="plain" data-bill-close>Close</button></div>
  </div>
</dialog>
<script type="application/json" id="bills-data">${JSON.stringify(bills).replace(/</g, '\\u003c')}</script>`;

const pickFrom = (attr, label, list) => `<div class="pick" role="group" aria-label="${label}">${list.map(([id, t], i) => `<button type="button" data-${attr}="${id}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`;
const when = (id, label) => `<div class="event-span"><label><span>${label}</span><input type="date" id="event-${id}" min="1970-01-01" max="2200-12-31"></label><label><span class="hush">${label} at</span><input type="time" id="event-t${id === 'from' ? 0 : 1}"></label></div>`;

export const calendarPage = () => `
<div class="view" id="calendar-page" data-view="calendar" hidden>
  <div class="band"><div class="wrap"><h2 class="vh">Calendar</h2><div class="cal-bar"><div class="cal-move"><button type="button" class="check" id="cal-back" aria-label="Earlier">‹</button><button type="button" class="check" id="cal-now">Today</button><button type="button" class="check" id="cal-next" aria-label="Later">›</button><b id="cal-name" role="status"></b></div>
    ${pickFrom('look', 'How to show it', [['month', 'Month'], ['week', 'Week'], ['list', 'List']])}</div></div></div>
  <div class="wrap body cal-body">
    <div class="cal-state" id="cal-state" role="status"></div>
    <div class="cal-tools"><div class="cal-which" id="cal-which" role="group" aria-label="Which calendars"></div><button type="button" class="kit-btn" id="cal-new"${chose('calendar') ? '' : ' hidden'}>Add an event</button></div>
    <div id="cal-view"></div>
    <p class="small"${chose('calendar') ? '' : ' hidden'}>Do you use the calendar of your iPhone, Mac or Windows computer? <button type="button" class="link-btn open-start" data-at="calendar">Have the same events there</button></p>
  </div>
</div>
<dialog id="event-page" class="sheet" aria-labelledby="event-name"><form id="event-form" novalidate>
  <h2 id="event-name" tabindex="-1"></h2>
  <fieldset id="event-fields">
    <label class="big"><span>Title</span><input type="text" id="event-title" maxlength="300" autocomplete="off"></label>
    <label class="tickbox"><input type="checkbox" id="event-allday"><span>All day</span></label>
    ${when('from', 'Starts')}${when('to', 'Ends')}
    <div id="event-new-only"><label class="big"><span>Calendar</span><select id="event-cal"></select></label>
      <label class="big"><span>Repeats</span><select id="event-repeat"><option value="">Does not repeat</option><option value="day">Every day</option><option value="week">Every week</option><option value="two">Every two weeks</option><option value="month">Every month</option><option value="quarter">Every 3 months</option><option value="half">Every 6 months</option><option value="year">Every year</option></select></label></div>
    <label class="big"><span>Place</span><input type="text" id="event-place" maxlength="1000" autocomplete="off"></label>
    <label class="big"><span>Notes</span><textarea id="event-notes" rows="3" maxlength="8000"></textarea></label>
  </fieldset>
  <div id="event-about"></div>
  <p class="saved" id="event-said" role="status"></p>
  <div class="sheet-do"><button type="submit" class="kit-btn" id="event-save">Save</button><button type="button" class="plain" id="event-close">Cancel</button><button type="button" class="link-btn" id="event-delete">Delete</button></div>
</form></dialog>`;

/** Opening emails in the Gmail tab that is open needs a helper on the Mac: setup/mac/gmail-tab.sh in the kit, at the version in use. page/start.js offers it on a Mac with Chrome only. */
const gmails = mailboxes.filter(a => a.kind === 'google');
const tabLine = gmails.length && /^[0-9a-f]{40}$/.test(commit) ? `bash -c "$(curl -fsSL https://raw.githubusercontent.com/${maker.kit}/${commit}/setup/mac/gmail-tab.sh)" gmail ${maker.kit} ${commit}` : '';
const copyLine = (line, says) => `<button type="button" class="link-btn kit-copy" data-copy="${esc(line)}">${says}</button>`;
const gmailTab = () => (!tabLine ? '' : `    <div data-step-body="gmail" hidden>
      <h3>Emails in the Gmail tab you already have open</h3>
      <p>An email you press here opens a new tab each time. A small helper on your Mac can show it in the Gmail tab that is open already, in the Chrome profile of its account. You can leave this out. Everything works without it.</p>
      <p>You set it up once, on each Mac where you read your briefing in Chrome. It takes about two minutes.</p>
      <ol class="presses">
        <li>Press <b>Command</b> and the <b>space bar</b>, type <b>Terminal</b> and press <b>Return</b>. A window for typing opens.</li>
        <li>${copyLine(tabLine, 'Copy this line')}. Click into the Terminal window, press <b>Command</b> and <b>V</b>, then <b>Return</b>.<code>${esc(tabLine)}</code></li>
        <li>Your Mac asks whether “Briefing Gmail Tab” may control Google Chrome. Press <b>Allow</b>, or <b>OK</b>. When Terminal says “It works”, press an email here and try it.</li>
      </ol>
      <h3>What the helper does</h3>
      <ul class="safety">
        <li>It looks at the addresses and titles of your tabs in Chrome, to find the right one. The permission your Mac asks for would allow more than that.</li>
        <li>It reads no mail, and nothing leaves your Mac.</li>
        <li>If you are writing in that Gmail tab, the tab moves on to the email you press. Gmail normally keeps what you wrote under Drafts.</li>
      </ul>
      <dl>
        <dt>Emails open in small windows of their own</dt><dd>Then Gmail is also installed as an app on your Mac. Put the line in again: at the end it says which switch to press.</dd>
        ${gmails.length > 1 ? '<dt>An account opens in the wrong Chrome profile</dt><dd>Open claude.ai/code, choose “daily-briefing” and write: “Open my emails from this address in their own Chrome profile”, with the address.</dd>' : ''}
        <dt>You do not want it any more</dt><dd>${copyLine('bash ~/Library/Application\\ Support/Daily\\ Briefing\\ Gmail/gmail-tab.sh --remove', 'Copy the line that takes it away')} and put it into Terminal the same way.</dd>
      </dl>
    </div>
`);

export const startPage = () => `
<dialog id="start-page" aria-labelledby="start-page-title">
  ${top('start-page', 'Settings', `<div class="pick" role="group" aria-label="Which part">${[['read', 'How it works'], ['accounts', 'Accounts'], ['reads', 'What it reads'], ['names', 'Names'], ['buckets', 'Buckets'], ['matters', 'What matters'], ['calendar', 'Calendar'], ['gmail', 'Opening emails'], ['help', 'Help']].filter(([id]) => ({ names: reads('texts'), buckets: reads('mail'), calendar: reads('calendar'), gmail: Boolean(tabLine) })[id] ?? true).map(([id, t], i) => `<button type="button" data-step-tab="${id}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`)}
  <div class="wrap task-body start-body">
    <div data-step-body="read">
      <h3>Hello {{NAME}}. This page is written for you.</h3>
      <p>Your own Claude reads what you chose, and puts what matters here.</p>
      <dl>
        <dt>Bottom line</dt><dd>The day in two sentences, at the very top.</dd>
        <dt>Your turn</dt><dd>What is waiting on you, with who said what. Each source is a link to the message itself.</dd>
        <dt>Tasks</dt><dd>Everything still open. Press the box when something is done, or the line to read more about it. When something it reads shows that it is done, it is ticked for you. You can add tasks of your own, and put one off until a day you choose.</dd>
        <dt>Projects</dt><dd>For work that runs over several messages and dates. Your Claude may suggest one, or you start it yourself under Projects. It then keeps an overview of where it stands. You need not use this.</dd>
        ${reads('mail') ? `<dt>Mail</dt><dd>Every message, sorted into buckets that you choose, under “Buckets” here.</dd>` : ''}
        <dt>Filter</dt><dd>Shows only part of it: by where it comes from,${reads('mail') ? ' by bucket,' : ''} or by priority. It is the same on the Briefing${reads('mail') ? ', under Tasks and under Mail' : ' and under Tasks'}, and what you choose holds until you press “Clear the filter”.</dd>
        <dt>Priority</dt><dd>High is what is due today or tomorrow, what says it is urgent, what you ask for under “What matters” here, and what your Claude finds pressing. Low is what can wait.</dd>
        ${chose('calendar') ? '<dt>Calendar</dt><dd>Your whole calendar. Add, move and delete things there, and your phone shows it too.</dd>' : reads('calendar') ? '<dt>Calendar</dt><dd>Your whole calendar. You change it in Outlook.</dd>' : ''}
        <dt>Bills</dt><dd>What you pay, when it is due, and the way to each account page. Off until you turn it on, under “Bills” or under “What it reads” here.</dd>
        <dt>Search</dt><dd>Looks through everything on this page, and through earlier briefings.</dd>
      </dl>
      <p>What you tick and add is the same on your phone and your computer, and your next briefing goes by it.</p>
      <p><b>By itself it only reads.</b> Where it suggests words for a reply, you copy them and send them yourself. It sends nothing and changes nothing.${chose('calendar') ? ' Your calendar changes only when you press Save or Delete in it yourself.' : ''} The page is private: it is in your own Claude account.</p>
    </div>
    <div data-step-body="accounts" hidden>
      <h3>Your accounts</h3>
      <p>Your briefing reads these. You can add another Gmail, Outlook, calendar or Drive at any time, and take one away.</p>
      <p class="kept-here" id="account-here" hidden>This page cannot pass anything on to your briefing yet. See “Help” first, and then add the account.</p>
      <ul id="account-list"></ul>
      <button type="button" class="kit-btn" id="account-new">Add an account</button>
      <p class="small">Taking one away here stops your briefing from reading it. To take it out of Claude as well, <a class="link" href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">open Claude’s connections</a>.</p>
    </div>
    <div data-step-body="reads" hidden>
      <h3>You choose what it reads</h3>
      <p>What is switched off, your briefing does not read.</p>
      <ul class="reads">${SOURCES.map(s => `<li${chose(s.id) ? ' class="on"' : ''}><h4>${s.name} <span>${chose(s.id) ? 'On' : 'Off'}</span></h4><p>${s.reads}</p><p>${s.use}</p><p><b>${s.safe}</b></p>${s.needs ? `<p class="small">${s.needs}</p>` : ''}</li>`).join('')}</ul>
      <ul class="reads"><li id="bills-switch"><h4>Bills and subscriptions <span>Off</span></h4><p>${reads('mail') ? 'Bills and receipts in your email: about a year of them once, and then the new ones.' : 'Only what you type in or photograph yourself.'}</p><p>A page that shows what you pay, when it is due, and the way to each account page.</p><p><b>It pays nothing, cancels nothing and signs in nowhere.</b></p><p><button type="button" class="check" id="bills-turn">Turn it on</button></p><p class="small" id="bills-turn-says" role="status"></p></li></ul>
      <p>Mail, calendars and files you switch on and off under <button type="button" class="link-btn" data-step-to="accounts">Accounts</button>, for each account. For your texts, open claude.ai/code, choose “daily-briefing” and write: “${chose('texts') ? 'Stop reading my texts' : 'Read my texts too'}.” Claude does the rest and says what to press.</p>
      <h3>How it is kept safe</h3>
      <ul class="safety">${SAFETY.map(s => `<li>${s}</li>`).join('')}</ul>
    </div>
    <div data-step-body="names" hidden>
      <h3>Who texts you</h3>
      <p>Names come from the contacts on your Mac. These people are not in them. Type a name here once, and it is used everywhere, in every briefing.</p>
      <ul id="names-list"></ul>
      <p class="small">Do you see many numbers of people you know? Then the contacts of your phone are not on your Mac. Open claude.ai/code, choose “daily-briefing” and write: “My texts show numbers instead of names.”</p>
    </div>
    <div data-step-body="buckets" hidden>
      <h3>Your buckets</h3>
      <p>Each message goes into one of these. Rename them, add your own, and say in plain words what belongs there. What fits nowhere is under “Everything else”.</p>
      <ul id="bucket-list"></ul>
      <button type="button" class="check" id="bucket-new">Add a bucket</button>
      <p class="small">To have the mail that is here now sorted again, open claude.ai/code, choose “daily-briefing” and write: “Sort my mail again.”</p>
    </div>
    <div data-step-body="matters" hidden>
      <h3>What matters to you</h3>
      <p>Both are optional. Your briefing goes by them from the next time on.</p>
      <label class="big"><span>Always tell me about</span><textarea id="wish-always" rows="4" maxlength="1500" placeholder="Anything from the school. Deadlines for the grant. My brother Tom."></textarea></label>
      <label class="big"><span>This can wait or stay out</span><textarea id="wish-never" rows="4" maxlength="1500" placeholder="Sales offers. Social networks."></textarea></label>
    </div>
    <div data-step-body="calendar" hidden>
      <h3>One calendar, on every device</h3>
${chose('calendar') ? `      <p>The calendar on this page is your Google Calendar. What you change here changes there, and the other way round.${chose('outlookcal') ? ' Your Outlook events stand beside it. Those you change in Outlook.' : ''}</p>` : '      <p>The calendar on this page shows your Outlook events, as they were when the briefing was written. You change them in Outlook.</p>'}
      <p><button type="button" class="plain open-calendar">Open the calendar</button></p>
${chose('calendar') ? `      <h3>The same events on your phone and computer</h3>
      <p>Do this once. After that, a change in either place shows up in the other, usually within a few minutes. If it does not, open the Calendar app and give it a moment.</p>
      <dl>
        <dt>On an iPhone or iPad</dt><dd>Open Settings, then Apps, Calendar, Calendar Accounts, Add Account, Google. Sign in with {{EMAIL}} and leave Calendars switched on. On an older phone it is Settings, Calendar, Accounts.</dd>
        <dt>Put new events there too</dt><dd>In Settings, Apps, Calendar, press Default Calendar and choose the one under Google. Then what you add on the phone shows up here.</dd>
        <dt>On a Mac</dt><dd>Open Calendar. In the menu at the top press Calendar, then Add Account, Google. Then in Calendar, Settings, General, choose the Google one as Default Calendar.</dd>
        <dt>On Windows</dt><dd>Open Outlook, press Add account and choose or type {{EMAIL}}. Sign in with Google and press Allow. If Outlook does not offer this, open calendar.google.com in your browser instead.</dd>
        <dt>Events you have only in iCloud</dt><dd>This page cannot see those. You can move them once: on a Mac, pick the calendar, press File, Export. Then open calendar.google.com on the computer, press the gear, Settings, Import &amp; export, and choose that file.</dd>
        <dt>A family calendar in iCloud</dt><dd>That one stays with Apple, and this page cannot show it. A Google calendar that you share with your family does show here.</dd>
      </dl>` : ''}
    </div>
${gmailTab()}    <div data-step-body="help" hidden>
      <h3>If something is not right</h3>
      <p class="kept-here" id="start-here" hidden><b>What you tick, add and choose is kept in this browser only.</b> Your other devices and the briefing cannot see it yet. Open claude.ai/code, choose “daily-briefing” and write: “My page does not keep my choices.”</p>
      <dl>
        <dt>No new briefing</dt><dd>Open claude.ai/code, choose “daily-briefing” and write: “My briefing didn’t come.” Claude finds out why.</dd>
        <dt>Something is wrong here</dt><dd><button type="button" class="link-btn open-talk" data-at="problem">Report a problem</button>, and it gets mended for everyone.</dd>
        <dt>You have an idea</dt><dd><button type="button" class="link-btn open-talk" data-at="idea">Send it to ${esc(them)}</button></dd>
        <dt>This introduction</dt><dd>It is always under “Settings”, at the top of the briefing.</dd>
      </dl>
    </div>
    <p class="saved" id="start-saved" role="status"></p>
    <button type="button" class="big-btn" id="start-next"></button>
  </div>
</dialog>
<dialog id="account-sheet" class="sheet" aria-labelledby="account-name">
  <h2 id="account-name" tabindex="-1"></h2>
  <form id="account-form" novalidate>
    <label class="big" id="account-address-part"><span>Its email address</span><input type="email" id="account-address" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200" placeholder="name@example.com"></label>
    <div id="account-kinds" hidden><p id="account-kind-ask"><b>Where do you open its mail?</b></p><div class="pick" role="group" aria-labelledby="account-kind-ask"><button type="button" data-account-kind="google" aria-pressed="false">In Gmail</button><button type="button" data-account-kind="microsoft" aria-pressed="false">In Outlook</button></div></div>
    <fieldset id="account-ticks" hidden><legend>What may your briefing read there?</legend><div id="account-tick-list"></div><p class="small" id="account-also" role="status" hidden></p><p class="small" id="account-safe"></p></fieldset>
    <label class="big" id="account-label-part" hidden><span>Its name on this page</span><input type="text" id="account-label" maxlength="24" autocomplete="off"></label>
    <div class="sheet-do"><p class="saved" id="account-says" role="alert"></p><button type="submit" class="kit-btn" id="account-next">Next</button><button type="button" class="plain" data-account-close>Cancel</button></div>
  </form>
  <div id="account-press" hidden>
    <p id="account-press-why"></p>
    <h3 id="account-press-one">1. Let Claude in</h3>
    <div id="account-press-first"></div>
    <section id="account-press-second" hidden><h3>2. Let the morning run use it</h3><p id="account-press-two-why"></p><div id="account-press-guide"></div></section>
    <details id="account-no"><summary>I don’t see “Add another account”</summary><p>Then your Claude plan holds one account of each kind, as most business plans do. It works another way. Copy this line, <a class="link" href="https://claude.ai/code" target="_blank" rel="noopener">open Claude</a>, choose “daily-briefing” and paste it:</p><p id="account-words"></p><p><button type="button" class="check" id="account-copy">Copy this</button></p></details>
    <div class="sheet-do"><button type="button" class="kit-btn" id="account-done">I’ve done it</button><button type="button" class="plain" id="account-later">Later</button></div>
  </div>
</dialog>`;

export const talkPage = () => `
<dialog id="talk-page" aria-labelledby="talk-page-title">
  ${top('talk-page', 'Feedback', `<div class="pick" role="group" aria-label="What is it about">${[['problem', 'Something is wrong'], ['idea', 'I have an idea'], ['thanks', 'I like it']].map(([id, t], i) => `<button type="button" data-kind-of="${id}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`)}
  <div class="wrap task-body start-body">
    <label class="big"><span></span><textarea id="talk-text" rows="6" maxlength="4000"></textarea></label>
    <div><p class="small">This is added, so that it can be found faster. Nothing from your mail is in it:</p><pre id="talk-added"></pre></div>
    ${maker.contact ? `<p><a class="kit-btn talk-send" id="talk-private" href="#" target="_blank" rel="noopener">Write it as an email to ${esc(them)}</a></p>
    <p class="small">Only ${esc(them)} reads that. A problem is mended faster if you put it on the public list instead: <a class="talk-send" id="talk-public" href="#" target="_blank" rel="noopener">open it on GitHub</a>. Everyone can read that list, so leave out names and anything private.</p>`
    : `<p><a class="kit-btn talk-send" id="talk-public" href="#" target="_blank" rel="noopener">Continue on GitHub</a></p>
    <p class="small">It opens there, filled in. Press “Create” to send it. <b>Everyone can read that list</b>, so leave out names and anything private.</p>`}
    <p class="saved" id="talk-next" role="status" hidden>It has opened in a new tab. It is sent once you press the button there. Thank you!</p>
  </div>
</dialog>`;

/** At the foot of the page: who makes this, and under it the button to support that. */
export const madeBy = () => (maker.name || maker.support ? `<section class="made-by">${maker.name ? `<p class="small">This briefing is made by</p><p class="signed">${esc(maker.name)}</p>` : '<p>Does this make your mornings easier?</p>'}${maker.support ? `<a class="kit-btn" id="donate" href="${esc(maker.support)}" target="_blank" rel="noopener">Donate</a><p class="small">Only if you want to. A little goes a long way.</p>` : ''}</section>` : '');

export const footerButtons = () => '<p class="foot"><button type="button" class="link-btn open-start" data-at="read">How it works</button><button type="button" class="link-btn open-start" data-at="accounts">Add an account</button><button type="button" class="link-btn open-talk" data-at="problem">Report a problem</button><button type="button" class="link-btn open-talk" data-at="idea">Feedback</button></p>';

/** The calendar as the run knew it: what is shown until the page has the real one. */
function calendarFacts({ sections }, week, me) {
  const events = [];
  for (const e of [...(sections.weekSchedule || []), ...(sections.upcoming || [])]) {
    if (e.start && !events.some(x => x.start === e.start && x.title === e.title)) events.push(e);
  }
  const small = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v && !(Array.isArray(v) && !v.length)));
  return {
    me, google: chose('calendar'), events: events.slice(0, 600).map(e => [String(e.title).replace(/ \(declined\)$/, '').slice(0, 300), e.start, e.end, e.allDay ? 1 : 0, String(e.location || '').slice(0, 300), e.calendarId || me, e.htmlLink || '', e.benResponse || '']),
    calendars: [...new Map(events.map(e => [e.calendarId || me, e]))].map(([id, e]) => (e.lookOnly ? [id, accountOf(id)?.label || e.calendarName || id, 1] : [id, id === me ? 'My calendar' : e.calendarName || id])),
    week: week.map(d => ({ date: d.date, name: d.name, title: d.title, entries: d.entries.map(({ account, ...e }) => small(e)) }))
  };
}

/** What can be read in an account of Google's or Microsoft's, in the words of sources.mjs. */
const whatFor = () => Object.fromEntries([['google', 'Google'], ['microsoft', 'Microsoft']].map(([kind, from]) => [kind, Object.fromEntries(SOURCES.filter(s => s.from === from).map(s => [s.what, { name: s.name, reads: s.reads }]))]));

/** What the page's own code needs, as data. "<" is written so that no mail can end the script. */
export function pageData(briefing, personal, week = [], older = [], levelOf = () => ({})) {
  const { mail = { buckets: [], rows: [] } } = briefing.sections;
  // The newest conversations can be opened here; a page has room for only so many words.
  let room = 1500000;
  const words = p => { const size = JSON.stringify(p || []).length; return p?.length && (room -= size) > 0 ? p : 0; };
  // Which mailbox it was sent to, if there are several, and where it opens if that is not the main one.
  const whose = r => {
    const a = accountOf(r.a);
    if (!a || (mailboxes.length < 2 && a.kind === 'google')) return ['', '', 0];
    return [mailboxes.length > 1 ? (accountOf(r.to) || a).label : '', a.email === personal && a.kind === 'google' ? '' : r.l || gmailThreadUrl(a.email, r.t), a.kind === 'microsoft' ? 1 : 0];
  };
  const pressing = r => { const x = levelOf(r); return [x.level || 'normal', x.why || '']; };
  const data = {
    rows: mail.rows.map(r => [r.k, r.t, r.n, r.e, r.s, r.at, r.w ? 1 : 0, r.b, r.g || r.f || '', words(r.p), ...whose(r), boxCode(r.to || r.a), ...pressing(r)]),
    older, // mail that a story or a task is about and that is not in the list: name, thread, sender, bucket
    calendar: calendarFacts(briefing, week, personal), since: briefing.since || 0, choices: briefing.choices || { buckets: { list: mail.buckets } },
    thread: gmailThreadUrl(personal, 'THREAD'), compose: openAs(personal, 'https://mail.google.com/mail/?view=cm&fs=1').replace(/^https:\/\/accounts\..*$/, 'https://mail.google.com/mail/?view=cm&fs=1'),
    accounts: { ...(briefing.reading || { list: accounts.map((a, i) => ({ ...a, main: !i })), asked: person.asked || [], refused: {}, failed: false }), texts: includes(sources, 'texts'), what: whatFor() },
    version, maker, trouble: lines(), people: (briefing.sections.texters || []).map(({ h, ...p }) => p)
  };
  return `<script type="application/json" id="briefing-data">${JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ')}</script>`;
}
