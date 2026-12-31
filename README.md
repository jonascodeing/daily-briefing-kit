# Daily briefing kit

Sets up a private daily briefing for someone, in their own Claude account: one page, written
each morning from what they choose to have read: Gmail, Google Calendar, Google Drive, Outlook email and calendar,
OneDrive, the text messages on their Mac, or only some of them, from one account or several. This repository holds the kit only. No
person's mail, name or key belongs here, and it must be public, because every copy fetches
its updates from here without signing in.

## Giving it to someone

Send them the setup page. It asks two questions, shows their own steps in moving pictures
(`setup/steps.mjs`, `setup/guides.mjs`) and opens Claude with `setup/MESSAGE.md`, which holds the answers. Claude does
the rest and tests it. The task is `setup/HANDOVER.md`. `npm run page` builds `setup/START.md`, which that message points to,
and the page as `dist/setup-page.html`; that one is published as a Claude artifact.

There are two ways. The page takes the second one and offers the first below the steps, because nobody has gone through it for real yet. Once a few people have,
make it the first on a computer: `A.way` in `setup/page.html`.

- **With the Claude app** (`way: 'app'`). The page opens the app with `setup/MESSAGE-BESIDE.md`, through a `claude://code/new?q=` link, and copies the
  message too, because a page like this may not open an app in every browser. That Claude runs on the person's own computer and follows `setup/BESIDE.md` (built as
  `setup/START-BESIDE.md`): it opens each page in the app's own browser, beside the chat, and presses what leads on. Signing in, giving access and every
  password stay with the person. Then it opens claude.ai/code there with the same `MESSAGE.md` as below, and helps with what that one asks for. The work itself stays in the cloud: a
  usual computer has neither git nor Node, and the morning run is there anyway. On a Mac it also runs `install.sh` for the texts, with `BRIEFING_BY=claude`.
- **In the browser.** The person goes through the pages with moving pictures and opens claude.ai/code with `MESSAGE.md`. Also for a phone.

`npm run page -- --trial BRANCH` makes `dist/setup-page-trial.html`, which leads to the instructions on a pushed branch: to try the setup before it is on `main`.
Nothing here can play the app itself, so try a change to `BESIDE.md` once on a real Mac or Windows computer.

## Changing it

- `template/`: the scripts, prompts and page every copy gets. `{{NAME}}`, `{{EMAIL}}` and the
  other blanks are filled in by `setup/new-person.mjs`.
- `setup/files/`: what a copy gets once, when it is set up, and no update replaces: the
  updater, the lock (`guard.mjs`, `settings.json`) that stops Claude from reading what was not
  chosen and from sending or changing anything, a `CLAUDE.md` and a README.
- `template/prompts/help.md`: what a person's Claude does when they say the briefing did not
  come, or want something changed. `template/src/check.mjs` tells it what is not in order.
- `setup/project.json`: where this kit lives, and what the page says about its maker: `maker` (a
  name), `support` (a link for donations) and `contact` (an address for private feedback). An empty
  one is not mentioned. Copies look for updates at `repository`.
- `setup/practice.mjs`: a whole briefing from invented mail. The tests use it, and every copy
  does before it accepts an update.

- `setup/scan.mjs`: looks for bugs. It plays whole mornings with invented mail (`setup/invented.mjs`),
  busy, empty and broken ones, opens the pages as a phone and a computer and presses the buttons.
  `setup/try-calendar.mjs` and `setup/try-tasks.mjs` use the calendar and the tasks as a person would.

```bash
npm install
npm test
npm run scan
```

## What it reads

`template/src/sources.mjs` lists the seven sources with what is read, what for, what keeps it safe and what
it needs. The setup page, the setup itself and the page's Settings all show these words, so they must stay
true: whoever changes what is read changes them in the same step.

- **Off until chosen.** `new-person.mjs` makes no copy without `sources`, and the setup asks with nothing marked.
- **Kept in three places:** the lock (`setup/files/guard.mjs`) refuses the tools, `save-connector-results.mjs`
  passes over results that were not chosen, and `chosen.mjs` drops what is remembered from a source that was switched off.
- **An update never switches anything on.** A new source starts as off for everyone, and only its owner turns it on.
- **AI training.** Whether Anthropic may train on someone's chats is a switch in their own Claude settings, on a personal plan. No page and
  no Claude can press it or see it. So the setup page only asks, on from the start, and gives them a step for it (`untrained` in
  `setup/steps.mjs`). Nothing here may ever say that it is off. The sources are linked there: look at them again if Anthropic changes it.
- **Texts** come from `setup/mac/`: `install.sh` sets up a small app on the person's Mac, `texts.py` sends the last
  two days once an hour, scrambled, to the branch `texts` of their own private repository. An update of the kit does not reach
  the Mac: a new version there needs the line from "Text messages" in `prompts/help.md` once more.
- **Names of texters** (`template/src/names.mjs`): from Contacts on the Mac first, then from an email that is signed with the same
  number, then what someone types at "Who is this?" on the page (`choices/names`), which counts before the others. A name read out
  of the texts themselves is only a guess, shown with a question mark: nothing may be ticked off because of it. When the Mac finds
  hardly any names, `install.sh` opens `setup/mac/contacts.html`, which `npm run page` builds from `setup/guides.mjs`.

`setup/sources.test.mjs` plays a whole morning with every sensible combination, and `setup/mac.test.mjs`
the Mac's part with invented messages. That one runs without a Mac, so try a change there on a real one too.

## Emails in the Gmail tab that is open

A link to an email goes straight to its thread in the mailbox, to answer there, and opens a new tab each time. The page cannot
help that: Gmail cuts the tie to any page that opens it (its header `Cross-Origin-Opener-Policy`, since January 2026).
On a Mac with Chrome a small app can: `setup/mac/gmail-tab.js`, installed by `setup/mac/gmail-tab.sh` with nothing to download from
Apple. It asks Chrome through Apple's scripting which tabs there are, in every profile, shows the email in the Gmail tab of
the same account and closes the new one. Where an account is not signed in, one sign-in page takes every further email.
Where Gmail is installed as an app, Chrome (since 139) moves the email into a window of that app, which nothing outside can
bring to the front: then the new window stays and the one from the email before is closed. It works best with that turned
off, in the settings Chrome has for that app: "Opening supported links", "Open in Chrome browser". An account that is signed in
to two profiles can be told to open in its own one every time: `gmail-tab.sh --own <address>`. An update keeps that.
macOS asks once whether it may control Chrome.

Nobody gets it by itself: no step of the setup and no update installs it, and an update of the kit does not reach one that is in use. The page offers it,
on a Mac with Chrome only: Settings, "Opening emails", with one line for Terminal that names the version in use, and once in a line at the foot of the
page, when someone comes back from an email (`src/page/start.js`). `prompts/help.md` has the rest. `setup/gmail-tab.test.mjs` tries it with an invented Chrome, so try a change on a real Mac too.

## Several accounts, and Microsoft

`accounts` in `person.json` holds the accounts besides `email`; `setup/new-person.mjs` says in its head what one looks like.

- **Connected in Claude** (`through: connection`), possible on Pro and Max. `save-connector-results.mjs` finds out whose each result is:
  by the account named in the call, by the connection's name, or by who the mail is from and to.
- **A helper** (`through: helper`), for plans that connect one account. `template/src/helper/script.js` is a Google Apps Script the person
  puts into that account. It sends two weeks of mail, answers included, once an hour, encrypted with the memory's key, to a
  branch `account-…` of their private repository; `src/mailboxes.mjs` reads it. `src/helper/page.mjs` makes the private page with the steps.
  An update of the kit does not reach a script that is in use, so keep what it sends readable.
- **Microsoft** (`kind: microsoft`), one account, through the connector Microsoft 365. Its answers are not documented, so
  `src/microsoft.mjs` accepts many forms, and a run writes them down by hand if it meets another.

One conversation that reached two mailboxes is one conversation, and an answer from any of them counts. Calendars of other accounts are
shared with the main one, so that the page can change them; those from Outlook or a helper can only be looked at.
`setup/accounts.test.mjs` and `setup/helper.test.mjs` try all this with invented mail. The helper has stand-ins for Google there, so
try a change to it in a real account too.

## Buckets and choices

A person sorts their mail into buckets on the page, and says there what matters to them. The page
keeps that in its own store (`choices/buckets`, `moves`, `wishes`, `page`), which only they and
their Claude can open. Each story, task and plan carries the short names of the mail it is about (`data-in`,
from `mailFinder`), and the page looks up which bucket that mail is in now. Each run reads it with `db_list`, sorts what is new (`src/buckets.mjs`,
`src/sort-mail.mjs`) and remembers who always goes where. Nothing is moved in the mailbox.

One filter serves the Briefing, Tasks and Mail (`filterBar`, `src/page/filter.js`): where something comes from
(`data-via`), the bucket within email, and how pressing it is (`data-level`). One choice holds on all three.
`src/priority.mjs` decides that level for stories, tasks and mail alike, and orders the tasks within a day by it. The run's
judgement counts first (`priority` of a story, `matters_most` and `can_wait` for mail), then plain rules, which say
why on the page. It also finds the day in "please answer by Friday".

In the same step the run writes one line for each conversation that is new or has a new message
(`src/synopsis.mjs`). The page shows it while the conversation is closed. Stories have a `synopsis` for the
same purpose.

## Ticks, tasks, projects and files

What someone ticks, adds, puts off or groups is one list of entries for each kind, in the same store
(`choices/log-done`, `log-own`, `log-later`, `log-projects` and so on). An entry has an id, a time and a value,
and the later one counts. `src/page/sync.js` keeps the browser's own copy (`makeShelf`) and the store the same,
so two devices never overwrite each other and nothing is lost without a connection. `src/ticks.mjs` reads the
lists in a run, `src/own.mjs` takes the person's tasks over, `src/projects.mjs` looks after projects, and
`src/done.mjs` keeps what is finished. The words "TICKED IT" in what the run reads mean that it may not
be asked for again. Photos and PDFs go to the page's own files (`src/page/files.js`, `assets`), and the page
throws them away when a run says that nobody needs them. `setup/tasks.test.mjs` has the hard cases: two devices at
once, a clock that is wrong, a store that is full.

The line at the foot of the page, `maker` with the button for `support` under it (`madeBy()`), is always there
if one of the two is filled in. The page never asks for money in any other way.

## Bills and subscriptions

Off for everyone until they switch it on, on the page (`choices/bills`). The first daily run after that searches about a year of
mail for bills and receipts, once (`BILLS LOOK BACK`); after that only new mail counts, and an update reads none. `src/bill-mail.mjs` says what
one email shows: an amount, a day, a trial, a payment that failed. `src/bills.mjs` puts them together, writes what the run has to
name (`/tmp/bills.md`), refuses an amount or a day that stands in no email, and keeps the memory. `src/billers.mjs` has the account pages of
well-known companies, each opened once before it went in; for others the page offers the company's own address, or asks for it.

Nothing is guessed: what no email shows (how often, who pays, whether it ended) is asked on the page (`src/page/bills.js`), and what
the person says there wins from then on (`log-bills`). A day that is only reckoned says "around". A paper bill or a bank statement is a photo or a
PDF among the page's files, read by the next daily run with `read_asset`. The page pays nothing, cancels nothing and signs in nowhere: it
opens the company's page. `setup/bills.test.mjs` has the hard cases.

## The calendar

The calendar page (`src/page/cal-live.js`, `src/page/calendar.js`) reads and changes the person's Google
Calendar itself, through the connector that the page declares (`mcp`, next to `db`), and only when they
press for it. The runs stay locked to reading. There is no connector for Apple Calendar: the Google
account is added to the iPhone or Mac instead, as the page's Settings explain. `setup/practice-calendar.mjs`
is an invented calendar for the scan and for demos, and `setup/try-calendar.mjs` uses it as a person would.

## When someone wants something changed

Most of it they change on their page. For the rest, such as the time zone, their name or their texts, they say it at
claude.ai/code, and their Claude follows "Change a detail" in `template/prompts/help.md`. `setup/change.mjs` says what would be
different (`look`) and puts it on `main` of their own repository (`save`). They press nothing on GitHub: what they say in that
conversation is the yes. What goes there is made from their details and this kit and never taken from the session's folder, so nothing else can come along with it.
The scheduled runs never change what was chosen, but for one thing.

**Accounts** are added, changed and taken away on the page (Settings, Accounts; `template/src/page/accounts.js`). The page shows the
presses that only the person can do, in claude.ai's connections, and keeps what they want as `choices/accounts`. The next daily run reads that
before anything else and has the same `change.mjs save` put it on `main` (`template/src/accounts-asked.mjs`); an update only takes over what
is to be read no longer. The lock refuses every session that tries to write to `choices/accounts`. If `main` does not take it, nothing changes, the page
says so and it is tried again. `setup/asked.test.mjs` has the hard cases.

A copy from before this has a stricter `CLAUDE.md`, which an update may not
overrule: there it takes the button on GitHub once more. `setup/change.test.mjs` has the hard cases.

## When something goes wrong

1. A script that crashes notes where and what kind of error, never what it was reading
   (`src/trouble.mjs`). The page and the run's last message then offer **Report it**.
2. That opens a new issue here, filled in. The person sees all of it and sends it themselves.
3. The scheduled task "Briefing bugs" reads issues, runs the scan, mends what it finds and prepares
   a pull request (`.claude/skills/find-and-fix/SKILL.md`). Merging it sends the mended version to
   everyone, with their next briefing.

## Sending an improvement out

Every copy runs its `update.mjs` before each briefing and takes the commit named in
`setup/release.json` on `main`. A change reaches nobody until that file changes. Ask Claude to
"send it to me first" and, a day later, to "send it to everyone": the steps are in
`.claude/skills/send-to-everyone/SKILL.md`.

```bash
node setup/release.mjs --first "What changed, in plain words."
node setup/release.mjs --everyone
node setup/release.mjs --undo "Why. The version before comes back."
```

If an update fails its practice run or this repository cannot be reached, a copy keeps the
version it has. If one fails in a real run, that copy goes back by itself.

Copies in use depend on `setup/release.json` (`version`, `commit`, `changes`, `files`, `trial`),
on `node setup/new-person.mjs` with `--for` and `--change`, on `setup/change.mjs`, on `src/run-kind.mjs` with the two
prompts it leads to, on `sources` and `accounts` in `person.json`, `setup/mac/` at the version it was installed from, on `prompts/help.md`, what `src/helper/script.js` sends and reads in `person.json`, `src/check.mjs`, `src/buckets.mjs` with `--start` and `src/save-memory.mjs`, on
the result line of `update.mjs`, and on the documents in each page's store, `log-` ones included. Keep those working, and keep this repository's name and address.

Whoever can merge here decides what runs in everyone's briefing. Protect the account.

## Who owns it

Free to use, and not to copy or sell: `LICENSE.md`.
