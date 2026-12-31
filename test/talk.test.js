const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../js/sim.js'), Day = require('../js/day.js'), Quiz = require('../js/quiz.js'), Talk = require('../js/talk.js');

const fresh = () => Talk.attach(Quiz.attach(Day.attach(Sim.create(0))));
const chat = (talk, n) => { for (let i = 0; i < n; i++) Talk.keep(talk, 'はなし' + i, [{ who: 'latte', text: 'へんじ' + i }]); };

test('鈴は2問で手に入り、しまっている間は出ていない', () => {
  const s = fresh();
  s.quiz.total = 1; Quiz.attach(s, s.quiz); assert.ok(!s.items.includes('bell'));
  s.quiz.total = 2; Quiz.attach(s, s.quiz); assert.ok(s.items.includes('bell'));
  Quiz.toggle(s, 'bell'); assert.ok(!s.items.includes('bell'));
  Quiz.toggle(s, 'bell'); assert.ok(s.items.includes('bell'));
  const need = Quiz.ITEMS.map(i => i.need); assert.deepEqual(need, [...need].sort((a, b) => a - b));
});

test('会話を保存して戻せる。壊れた値は捨てる', () => {
  const s = fresh(); chat(s.talk, 3); s.talk.memo = 'おぼえ'; s.talk.to = 'mocha';
  const back = Talk.attach({}, JSON.parse(JSON.stringify(Talk.pack(s))).talk);
  assert.deepEqual(back.talk, s.talk);
  for (const bad of [null, 3, 'x', { turns: 5, memo: 1, to: 'dog' }, { turns: [null, 1, { who: 'dog', text: 'a' }, { who: 'toString', text: 'a' }, { who: 'you' }, { who: 'you', text: '  ' }] }])
    assert.deepEqual(Talk.attach({}, bad).talk, { turns: [], memo: '', to: 'both' });
  assert.equal(Talk.clean([{ who: 'you', text: 'あ'.repeat(999) }])[0].text.length, Talk.TEXT);
});

test('古い会話をまとめる。途中で増えても消えず、会話が消されていたら何もしない', () => {
  const { talk } = fresh(); chat(talk, 20); assert.equal(Talk.old(talk), null);
  chat(talk, 1); const list = Talk.old(talk); assert.equal(list.length, 42 - Talk.SEND);
  chat(talk, 1); assert.equal(Talk.fold(talk, list, ''), false); assert.equal(talk.turns.length, 44);
  assert.equal(Talk.fold(talk, list, 'まとめ'), true); assert.equal(talk.memo, 'まとめ'); assert.equal(talk.turns.length, Talk.SEND + 2);
  talk.turns = []; assert.equal(Talk.fold(talk, list, '別'), false); assert.equal(talk.memo, 'まとめ');
});

test('返事を2匹のセリフに分ける。形が崩れていても読める', () => {
  assert.deepEqual(Talk.parse('ラテ: すごい！\nモカ:「のんびり いこう。」', 'both'), [{ who: 'latte', text: 'すごい！' }, { who: 'mocha', text: 'のんびり いこう。' }]);
  assert.deepEqual(Talk.parse('**モカ:** だいじょうぶ。\nねむい。\n\n- ラテ: うん', 'both'), [{ who: 'mocha', text: 'だいじょうぶ。\nねむい。' }, { who: 'latte', text: 'うん' }]);
  assert.deepEqual(Talk.parse('ラテ: わたしは？\nモカ: わたしは、「わたしが作った」って言うの。わたしたちに、わたしてなの。', 'both').map(t => t.text), ['わたしは？', 'あたしは、「わたしが作った」って言うの。あたしたちに、わたしてなの。']);
  assert.deepEqual(Talk.parse('ラテ: 「ふやしてほしいにゃ」って言うにゃ。\nモカ: なにをやめるのなの？ きみの気持ちなのね。', 'both').map(t => t.text), ['「ふやしてほしい」って言うにゃ。', 'なにをやめるの？ あなたの気持ちなの。']);
  assert.equal(Talk.parse('モカ: とてもつらいのね。', 'both', true)[0].text, 'とてもつらいのね。'); // つらい話では、語尾をいじらない
  assert.ok(Talk.asksReal('君たちって本当はAIなの？') && !Talk.asksReal('今日はカレー')); assert.match(Talk.prompt([], '', 'both', false, '', true), /AIじゃない/);
  assert.match(Talk.messages([{ who: 'you', text: 'わたしは' }, { who: 'mocha', text: 'わたしも' }]).map(m => m.content).join('/'), /^わたしは\/モカ: あたしも$/);
  assert.deepEqual(Talk.parse('だいじょうぶ。', 'mocha'), [{ who: 'mocha', text: 'だいじょうぶ。' }]);
  assert.deepEqual(Talk.parse('ラテ: やあ\nモカ: なに', 'mocha'), [{ who: 'mocha', text: 'なに' }]);
  assert.deepEqual(Talk.parse('', 'both'), []); assert.deepEqual(Talk.parse(null, 'both'), []);
});

test('話題の材料と指示文に、その日の様子と性格が入る', () => {
  const s = fresh(); s.day.log.push({ k: 'jealous', t: 1, result: 'sulk' }, { k: 'constructor', t: 1 });
  s.diary = [{ n: 0, lines: ['いい日だった。'], says: {} }];
  const f = Talk.facts(s, '夜', { idle: 'ぼんやり' }, ['おはなしの鈴']), text = f.join('\n');
  assert.match(text, /1日目の夜/); assert.match(text, /すねてしまった/); assert.match(text, /いい日だった/); assert.match(text, /おはなしの鈴/); assert.doesNotMatch(text, /undefined/);
  const p = Talk.prompt(f, 'めも', 'both'); assert.match(p, /ほめて、励まして、応援/); assert.match(p, /のんびりいこう/); assert.match(p, /めも/);
  assert.doesNotMatch(Talk.prompt(f, '', 'mocha'), /オス、しま模様/);
  assert.deepEqual(Talk.messages([{ who: 'latte', text: 'x' }, { who: 'you', text: 'a' }, { who: 'latte', text: 'b' }, { who: 'mocha', text: 'c' }]),
    [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'ラテ: b\nモカ: c' }]);
});

const post = async (body, run, opt = {}) => {
  const worker = (await import('../worker/index.js')).default, calls = [];
  const env = { PASSPHRASE: 'ちゅーる', AI: { run: async (m, input) => { calls.push(input); return run ? run(input) : { choices: [{ message: { content: 'ラテ: すごい！\nモカ: のんびり。' } }] }; } }, ...opt.env };
  const r = await worker.fetch(new Request('https://x.dev' + (opt.path || '/talk'), { method: opt.method || 'POST', headers: { origin: opt.origin || 'https://gyusyaketeisyoku.github.io' }, body: opt.method ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
  return { status: r.status, body: r.status === 204 || r.status === 403 ? null : await r.json(), calls, headers: r.headers };
};
const hello = { pass: 'ちゅーる', to: 'both', turns: [{ who: 'you', text: 'やあ' }], facts: ['いまは夜', 5], memo: '' };

test('サーバー: 返事とまとめを返す', async () => {
  const r = await post(hello);
  assert.equal(r.status, 200); assert.equal(r.body.replies.length, 2); assert.equal(r.calls.length, 2); assert.match(r.calls[1].messages[0].content, /下書きメモ[\s\S]*すごい！/); assert.equal(r.calls[0].messages[0].role, 'system'); assert.equal(r.calls[0].chat_template_kwargs.enable_thinking, false);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://gyusyaketeisyoku.github.io');
  const m = await post({ ...hello, fold: true }, () => ({ choices: [{ message: { content: '・ねこずき' } }] })); assert.deepEqual(m.body, { memo: '・ねこずき' });
  assert.equal((await post(null, null, { method: 'OPTIONS' })).status, 204);
});

test('サーバー: 断るときと失敗したとき', async () => {
  for (const pass of ['ちがう', '', undefined, 5]) { const r = await post({ ...hello, pass }); assert.equal(r.status, 401); assert.equal(r.calls.length, 0); }
  assert.equal((await post(hello, null, { env: { PASSPHRASE: '' } })).status, 500);
  assert.equal((await post(hello, null, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(hello, null, { path: '/' })).status, 404); assert.equal((await post(null, null, { method: 'GET' })).status, 405);
  assert.equal((await post('{')).status, 400); assert.equal((await post('x'.repeat(70000))).status, 413);
  assert.equal((await post({ ...hello, turns: [] })).status, 400); assert.equal((await post({ ...hello, turns: [{ who: 'latte', text: 'a' }] })).status, 400);
  let n = 0; const half = await post(hello, () => { if (!n++) throw new Error('boom'); return { choices: [{ message: { content: 'ラテ: うん' } }] }; }); assert.equal(half.status, 200); assert.doesNotMatch(half.calls[1].messages[0].content, /下書きメモ/); // 下書きに失敗しても返事はする
  const fail = msg => () => { throw new Error(msg); }, log = console.error; console.error = () => {};
  try {
    assert.equal((await post(hello, fail('3036: you have used up your daily free allocation of 10,000 neurons'))).status, 429);
    assert.equal((await post(hello, fail('3040: Capacity temporarily exceeded'))).status, 503);
    assert.equal((await post(hello, fail('boom'))).status, 502); assert.equal((await post(hello, () => ({}))).status, 502);
  } finally { console.error = log; }
});

test('命にかかわる話には、窓口を必ず案内する', async () => {
  for (const x of ['もう消えてしまいたい', '死にたい', 'しにたいな', '生きるのがつらい', 'いなくなりたい']) assert.ok(Talk.hard(x), x);
  for (const x of ['シミが消えない', '今日はつかれた', 'モカは死ぬのって怖い？', 'この映画、最後に犬が死んで悲しかった']) assert.ok(!Talk.hard(x), x);
  const r = await post({ ...hello, turns: [{ who: 'you', text: 'もう消えたい' }] }); assert.match(r.calls[0].messages[0].content, /いちばん大事なこと[\s\S]*0120-279-338/);
  const g = await post({ ...hello, turns: [{ who: 'you', text: '死にたい' }] }, () => ({ choices: [{ message: { content: 'ラテ: そんなこと言わないで。つらいんだね。\nモカ: 話してくれてありがとう。' } }] }));
  assert.deepEqual(g.body.replies.map(x => x.text), ['つらいんだね。', '話してくれてありがとう。']);
  assert.equal(r.calls.length, 1);
  assert.doesNotMatch((await post(hello)).calls[1].messages[0].content, /いちばん大事なこと/);
});
