/** The setup page's answers: what each person is told to do, and what their Claude is told. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { beside, choice, forOwner, inShort, offered, steps } from './steps.mjs';
import { guides } from './guides.mjs';
import { besideText, message, messageBeside, setupPage, startText } from './page.mjs';
import { IDS, SOURCES } from '../template/src/sources.mjs';

const names = Object.fromEntries(SOURCES.map(s => [s.id, s.name]));
const told = a => steps(a, names).map(s => s.title);
const all = a => JSON.stringify(steps(a, names));

const WAY = ['Make a free GitHub account', 'Connect GitHub to Claude', 'Connect Google', 'Open Claude and press send'];
test('one Gmail on a personal plan: four steps, and not a word about anything else', () => {
  const a = { plan: 'personal', google: 1, microsoft: 0, reads: ['mail', 'calendar'] };
  assert.deepEqual(told(a), WAY);
  assert.doesNotMatch(all(a), /Microsoft|Outlook|texts|Mac\b|business|other|Drive/i);
  assert.deepEqual(told({ ...a, fresh: true }), ['Get Claude', ...WAY]);
});

test('several Google accounts and texts on a business plan', () => {
  const a = { plan: 'business', google: 3, microsoft: 0, reads: ['mail', 'calendar', 'texts'], mail: ['a@x.example', 'b@x.example', 'c@x.example'] };
  assert.deepEqual(told(a), ['Have two things switched on', ...WAY, 'Connect your other two accounts', 'Switch on your texts']);
  assert.match(all(a), /A business plan holds one Google account, so your others come later/);
  assert.match(all(a), /Your other calendars are part of it/);
  assert.match(forOwner(a, names), /add GitHub, Gmail and Google Calendar\./);
  assert.match(choice(a, names), /Google accounts: 3, the one I use most first: a@x\.example, b@x\.example, c@x\.example/);
  assert.doesNotMatch(JSON.stringify(guides(a, names).connect), /Add another account/);
  assert.equal(inShort(a, names), 'Business Claude plan · 3 Google accounts · Gmail, Google Calendar and Text messages');
});

test('several on a personal plan are connected in Claude itself', () => {
  const a = { plan: 'personal', google: 2, microsoft: 1, reads: ['mail', 'calendar', 'outlook'] };
  assert.deepEqual(told(a), [WAY[0], WAY[1], 'Connect Google and Microsoft', WAY[3], 'Share your other calendar']);
  assert.match(JSON.stringify(guides(a, names).connect), /press \*\*Gmail\*\*, then \*\*Add another account/);
});

test('what is missing is said, and the time zone comes along', () => {
  const a = { computer: 'mac', plan: 'personal', google: 3, microsoft: 0, reads: ['mail'], mail: ['a@x.example', 'b@x.example'], zone: 'America/New_York' };
  assert.match(choice(a, names), /first: a@x\.example, b@x\.example\. 1 not written down yet$/m);
  assert.match(choice(a, names), /^- My time zone: America\/New_York$/m);
  assert.doesNotMatch(choice({ ...a, mail: [], zone: '' }, names), /written down|time zone/);
});

test('Windows: the same steps, no texts, and the keys of that computer', () => {
  const a = { computer: 'windows', plan: 'personal', google: 2, microsoft: 1, reads: ['mail', 'calendar', 'outlook'] }, mac = { ...a, computer: 'mac' };
  assert.deepEqual(told(a), told(mac));
  assert.ok(!offered(a).includes('texts') && offered(mac).includes('texts'));
  assert.deepEqual(offered({ computer: 'windows', google: 0, microsoft: 0 }), []);
  assert.doesNotMatch(all(a) + JSON.stringify(Object.entries(guides(a, names)).filter(([name]) => !['texts', 'contacts'].includes(name))), /\bMac\b|Command|Terminal|Return/);
  assert.match(JSON.stringify(guides(a, names).start), /The Enter key/); assert.match(JSON.stringify(guides(mac, names).start), /The Return key/);
  assert.match(choice(a, names), /^- My computer: Windows$/m); assert.match(choice(mac, names), /^- My computer: Mac$/m);
  assert.ok(inShort(a, names).startsWith('Windows · Personal') && startText().includes('"My computer" says what I sit at'));
});

test('no AI training: a step of their own with a personal plan, and never a claim that it is done', () => {
  const a = { computer: 'mac', plan: 'personal', google: 1, microsoft: 0, reads: ['mail'], noTraining: true, zone: 'America/New_York' }, title = 'Keep your chats out of AI training';
  assert.deepEqual(told(a), [WAY[0], WAY[1], WAY[2], title, WAY[3]]);
  assert.deepEqual(told({ ...a, fresh: true })[0], 'Get Claude');
  const step = steps(a, names).find(s => s.title === title);
  assert.deepEqual(step.links, [['Open the privacy settings', 'https://claude.ai/settings/data-privacy-controls']]);
  assert.match(choice(a, names), /^- Training: Anthropic may not train its AI on my chats\. I switch that off myself/m);
  assert.match(choice(a, names), /^- My time zone: America\/New_York$/m);
  for (const b of [{ ...a, noTraining: false }, { ...a, noTraining: undefined }, { ...a, plan: 'business' }]) { assert.ok(!told(b).includes(title)); assert.doesNotMatch(choice(b, names), /Training/); }
  const pressed = guides(a, names).training.flatMap(s => s.body).filter(b => b.t === 'switch');
  assert.deepEqual(pressed.map(b => [!!b.on, !!b.off]), [[true, true], [false, false]], 'the picture shows it going off');
  assert.match(startText(), /\*\*Training\.\*\*[\s\S]*never say that it is off/);
});

test('with the Claude app: two steps, and the pages come up beside the chat', () => {
  const a = { way: 'app', computer: 'mac', plan: 'personal', google: 1, microsoft: 0, reads: ['mail', 'calendar'] }, TWO = ['Get the Claude app', 'Open the app and press send'];
  assert.deepEqual(told(a), TWO);
  assert.deepEqual(told({ ...a, fresh: true }), ['Get Claude', ...TWO]);
  assert.deepEqual(told({ ...a, plan: 'business' }), ['Have two things switched on', ...TWO]);
  assert.deepEqual(told({ ...a, way: 'browser' }), WAY);
  assert.deepEqual(beside(a), ['your Claude account', 'a free GitHub account', 'Google']);
  assert.deepEqual(beside({ ...a, microsoft: 1, noTraining: true, reads: ['outlook', 'texts'] }).slice(2), ['Microsoft', 'the switch about AI training', 'your text messages']);
  assert.match(all(a), /platform=mac/); assert.match(all({ ...a, computer: 'windows' }), /platform=win/);
  assert.doesNotMatch(JSON.stringify(['app', 'beside'].map(g => guides({ ...a, computer: 'windows' }, names)[g])), /\bMac\b|Command|macOS|Return|Applications/);
});

test('the Claude beside someone gets the whole message for the other one, and may not do what only a person may', () => {
  const text = besideText(), first = 'What I have chosen on the setup page', handed = text.split('```text\n')[1].split('\n```')[0];
  assert.doesNotMatch(text + messageBeside(), /\{\{(?!CHOICE)/);
  // Filled in as it is told to, it is the usual message, with one more line.
  const a = { way: 'app', computer: 'mac', plan: 'personal', google: 1, microsoft: 0, reads: ['mail'] };
  const from = messageBeside().match(/https:\S+/)[0].replace('START-BESIDE.md', 'START.md');
  const usual = message().replace('{{CHOICE}}', choice(a, names));
  assert.equal(handed.replace('START_ADDRESS', from).replace('MY_CHOICES', choice(a, names)).replace(/\n- Beside me:.*/, ''), usual);
  assert.match(startText(), /begins with "Beside me"/);
  assert.ok(text.includes(first) && messageBeside().includes('{{CHOICE}}'));
  for (const press of ['Authorize', 'Install', 'Allow', 'Accept', 'Add key']) assert.ok(text.split('**Only I:**')[1].split('**Never')[0].includes(`**${press}**`), press);
  // What install.sh can ask for is what the text explains.
  const asks = fs.readFileSync(new URL('./mac/install.sh', import.meta.url), 'utf8');
  for (const next of ['tools', 'key', 'delete key', 'permission', 'internet']) assert.ok(text.includes(`\`NEXT: ${next}\``) && new RegExp(`wait_for_return .*"?${next}"?|next=${next}\\b`).test(asks), next);
});

test('a trial page leads to the branch, the usual one to main', () => {
  const led = page => [...new Set(page.split('id="data">')[1].split('</script>')[0].match(/daily-briefing-kit\/[^\s"]+\/setup\/START[A-Z-]*\.md/g))];
  assert.deepEqual(led(setupPage()).map(x => x.split('/')[1]), ['main', 'main']);
  assert.deepEqual(led(setupPage('claude/some-branch')).map(x => x.split('/setup/')[0]), Array(2).fill('daily-briefing-kit/claude/some-branch'));
});

/** What guide.js can draw, and a place for the pointer where something is to be pressed. */
const drawn = scenes => { for (const s of scenes) {
  assert.ok(s.say && s.body.length && (s.say.split('**').length % 2), s.say);
  assert.doesNotMatch(JSON.stringify(s), /undefined|null/);
  assert.ok(s.body.filter(b => b.hit || b.type).length <= 1, s.say);
  for (const b of s.body) assert.ok(['h', 'p', 'field', 'btn', 'row', 'pick', 'tick', 'switch', 'code', 'keys'].includes(b.t) && b.x);
} };

test('any answers give steps that fit, in order, and a message that says the same', () => {
  let n = 0;
  for (const computer of ['mac', 'windows']) for (const plan of ['personal', 'business']) for (const google of [0, 1, 2, 9]) for (const microsoft of [0, 1]) for (const noTraining of [true, false]) for (const way of ['app', 'browser']) {
    const can = offered({ computer, google, microsoft });
    assert.equal(can.includes('mail'), google > 0); assert.equal(can.includes('outlook'), microsoft > 0); assert.equal(can.includes('texts'), computer === 'mac');
    for (let bits = 1; bits < 2 ** can.length; bits++) {
      const a = { way, computer, plan, google, microsoft, noTraining, reads: can.filter((_, i) => bits & 2 ** i) }, list = steps(a, names);
      assert.equal(list.filter(s => s.open).length, 1);
      assert.ok(list.findIndex(s => s.open) < (list.findIndex(s => s.later) + 1 || 99));
      assert.doesNotMatch(JSON.stringify(list), /undefined|null|\b(?:no|one) accounts|  /);
      const pictures = guides(a, names);
      for (const s of list) if (s.guide) drawn(pictures[s.guide]);
      const says = choice(a, names);
      for (const id of IDS) assert.equal(says.includes(`(${id})`), a.reads.includes(id));
      n++;
    }
  }
  assert.ok(n > 500);
});

test('the message fits in a link, and the instructions know its first line', () => {
  const a = { computer: 'mac', plan: 'personal', noTraining: true, google: 9, microsoft: 1, reads: IDS, mail: Array.from({ length: 9 }, (_, i) => `someone.with.a.long.name${i}@company.example`) }, first = 'What I have chosen on the setup page';
  const text = message().replace('{{CHOICE}}', choice(a, names));
  assert.doesNotMatch(text, /\{\{/);
  assert.ok(`https://claude.ai/code?prompt=${encodeURIComponent(text)}`.length < 6000);
  assert.ok(messageBeside().replace('{{CHOICE}}', choice(a, names)).length < 5000, 'the app cuts a message off at about 14,000 letters, and Windows a whole link sooner');
  assert.ok(choice(a, names).startsWith(first) && startText().includes(first));
  const page = fs.readFileSync(new URL('./page.html', import.meta.url), 'utf8');
  assert.ok(page.includes('{{STEPS}}') && page.includes('{{DATA}}'));
});
