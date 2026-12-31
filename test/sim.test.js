const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../js/sim.js');
const { TRAITS } = require('../js/cats.js');

function seeded(seed) { // mulberry32
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function run(s, secs, rng, each) {
  for (let i = 0; i < secs * 10; i++) { Sim.tick(s, 0.1, TRAITS, rng, null); if (each) each(s); }
}

test('長時間動かしてもゲージと位置が範囲内で、不正な状態にならない', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const s = Sim.create(0), rng = seeded(seed);
    run(s, 1800, rng, st => {
      if (rng() < 0.002) Sim.putFood(st, rng(), rng(), TRAITS);
      if (rng() < 0.01) Sim.pet(st, rng() < 0.5 ? 'latte' : 'mocha', 0.5, TRAITS);
      for (const id of Sim.IDS) {
        const c = st.cats[id];
        for (const g of Sim.GAUGES) assert.ok(c[g] >= 0 && c[g] <= 100, `${id}.${g}=${c[g]}`);
        assert.ok(c.x >= 0.09 && c.x <= 0.91 && c.y >= 0 && c.y <= 1, `${id} ${c.x},${c.y}`);
        assert.equal(typeof c.act, 'string');
        if (c.act === 'walk') assert.ok(c.goal);
      }
      st.events.length = 0;
    });
  }
});

test('なつき度は放置しても減らない', () => {
  const s = Sim.create(0); s.cats.latte.bond = 40;
  run(s, 600, seeded(3));
  assert.ok(s.cats.latte.bond >= 40);
});

test('不在の影響は8時間で頭打ち、20を下回らず、もともと低い値は上がらない', () => {
  const a = Sim.create(0), b = Sim.create(0);
  for (const s of [a, b]) { s.cats.latte.food = 100; s.cats.mocha.food = 8; }
  Sim.away(a, 8 * 3600e3); Sim.away(b, 1000 * 3600e3);
  assert.equal(a.cats.latte.food, b.cats.latte.food);
  assert.ok(a.cats.latte.food >= 20 && a.cats.latte.food < 100);
  assert.equal(a.cats.mocha.food, 8);
  Sim.away(a, -5000); Sim.away(a, NaN);
  assert.ok(Number.isFinite(a.cats.latte.food));
});

test('保存して読み戻せる。壊れたデータでも遊べる', () => {
  const s = Sim.create(0); s.cats.mocha.bond = 42; s.album = ['7854']; Sim.putFood(s, 0.5, 0.5, TRAITS);
  const r = Sim.restore(Sim.serialize(s, 1000), 1000);
  assert.equal(r.cats.mocha.bond, 42); assert.deepEqual(r.album, ['7854']); assert.equal(r.bowl.food, Sim.BOWL_MAX);
  for (const bad of ['', '{', 'null', '[]', '{"v":1}', '{"v":1,"cats":{"latte":{"food":"x","x":1e9}},"bowl":{"food":null},"album":["evil"]}', '{"v":1,"cats":3,"bowl":5,"album":5}']) {
    const g = Sim.restore(bad, 0);
    run(g, 5, seeded(1));
    assert.ok(g.cats.latte.food > 0 && g.cats.latte.x <= 0.9);
    assert.ok(!g.album.includes('evil'));
  }
});

test('なですぎると怒る。モカのほうが早く嫌がる', () => {
  const secs = id => { const s = Sim.create(0); let n = 0; while (Sim.pet(s, id, 0.5, TRAITS) !== 'angry') if (++n > 200) assert.fail(); assert.equal(s.cats[id].act, 'grumpy'); return n; };
  assert.ok(secs('mocha') < secs('latte'));
});

test('モカの気分が悪いと、なでられる時間が短くなる', () => {
  const secs = w => { const s = Sim.create(0); s.cats.mocha.whim = w; let n = 0; while (Sim.pet(s, 'mocha', 0.2, TRAITS) !== 'angry') n++; return n; };
  assert.ok(secs(-1) < secs(1));
});

test('大きな音ではラテがよく隠れ、モカはほとんど動じない', () => {
  const rng = seeded(5), n = { latte: 0, mocha: 0 };
  for (let i = 0; i < 500; i++) for (const id of Sim.startle(Sim.create(0), TRAITS, 1, rng)) n[id]++;
  assert.ok(n.latte > 400 && n.mocha < 100, JSON.stringify(n));
});

test('ラテは一緒に食べているモカを追い払い、モカはまた戻ってくる', () => {
  const s = Sim.create(0), rng = seeded(2); s.cats.latte.food = 40; s.cats.mocha.food = 40;
  Sim.putFood(s, 0.5, 0.5, TRAITS); s.bowl.kind = 'churu';
  let yielded = false, back = false;
  run(s, 60, rng, st => {
    if (st.events.some(e => e.text === 'ぼくのにゃ！')) yielded = true;
    else if (yielded && st.cats.mocha.act === 'eat') back = true;
    st.events.length = 0;
  });
  assert.ok(yielded, '追い払う'); assert.ok(back, '戻る');
});

test('驚いたラテは箱まで走って隠れ、しばらくすると出てくる', () => {
  const s = Sim.create(0), rng = seeded(4); s.noise = 9999;
  Sim.startle(s, TRAITS, 5, rng, 'latte');
  let hid = false, out = false;
  run(s, 40, rng, () => { const c = s.cats.latte; if (c.act === 'hide') { hid = true; assert.equal(c.x, Sim.BOX.x); } else if (hid) out = true; });
  assert.ok(hid && out);
});

test('性格の違い: モカはごはんを要求し、ラテは寂しがり、モカはあまり歩かない', () => {
  const s = Sim.create(0);
  for (const id of Sim.IDS) { s.cats[id].food = 40; s.cats[id].alone = 120; }
  const l = Sim.weights(s, 'latte', TRAITS), m = Sim.weights(s, 'mocha', TRAITS);
  assert.ok(m.demand > l.demand * 3); assert.ok(l.lonely > m.lonely * 3); assert.ok(l.stroll > m.stroll * 3); assert.ok(l.punch > m.punch);
});

test('空腹のモカは寝ていてもごはんに飛び起きる', () => {
  const s = Sim.create(0); Object.assign(s.cats.mocha, { act: 'sleep', left: 40, energy: 10, food: 40 });
  Sim.putFood(s, 0.5, 0.5, TRAITS);
  assert.equal(s.cats.mocha.goal.then, 'eat');
});

test('おやつの効果は続けると減る。ラテにあげるとモカが駆け寄る', () => {
  const s = Sim.create(0);
  const a = Sim.treat(s, 'latte', TRAITS), b = Sim.treat(s, 'latte', TRAITS);
  assert.ok(b < a);
  assert.equal(s.cats.mocha.goal.then, 'demand');
});

test('なつき度と寄り添い寝でアルバムが開く', () => {
  const s = Sim.create(0); s.cats.mocha.bond = 100; s.cats.latte.bond = 100;
  Object.assign(s.cats.mocha, { act: 'sleep', left: 100, energy: 10, x: 0.6, y: 0.5 });
  Object.assign(s.cats.latte, { act: 'walk', left: 15, goal: { x: 0.42, y: 0.5, then: 'sleep', thenLeft: 20, run: true } });
  run(s, 10, () => 0.5);
  assert.equal(s.album.length, Sim.ALBUM.length);
});

test('ねこじゃらしの近くでは、2匹ともおもちゃのほうを向く', () => {
  const s = Sim.create(0), rng = seeded(6); s.noise = 9999;
  s.cats.latte.x = 0.45; s.cats.mocha.x = 0.6;
  for (let i = 0; i < 60; i++) Sim.tick(s, 0.05, TRAITS, rng, { wand: { x: 0.5, y: 0.5 } });
  assert.deepEqual([s.cats.latte.act, s.cats.latte.dir, s.cats.mocha.act, s.cats.mocha.dir], ['chase', 1, 'chase', -1]);
});

test('起きるとあくびをする。ラテが逃げ込むと、箱にいたモカは出ていく', () => {
  const s = Sim.create(0), rng = seeded(9); s.noise = 9999;
  Object.assign(s.cats.mocha, { act: 'sleep', left: 0.1, energy: 99 });
  Sim.tick(s, 0.2, TRAITS, rng, null);
  assert.equal(s.cats.mocha.act, 'yawn');
  Object.assign(s.cats.mocha, { act: 'box', left: 50, x: Sim.BOX.x, y: Sim.BOX.y });
  Sim.startle(s, TRAITS, 5, rng, 'latte');
  assert.equal(s.cats.mocha.act, 'walk');
});

// ---- 一日と絵日記 ----
const Day = require('../js/day.js');
function newDay(seed) { const s = Day.attach(Sim.create(0)); s.pace = 1; return { s, rng: seeded(seed) }; }
function step(s, rng, secs, each) {
  for (let i = 0; i < secs * 20; i++) { Sim.tick(s, 0.05, TRAITS, rng, null); Day.tick(s, 0.05, TRAITS, rng); if (each) each(s); s.events.length = 0; }
}
const serve = s => { if (s.meal && s.meal.stage === 'offer') Sim.putFood(s, 0.5, 0.5, TRAITS); };
const mealLog = s => s.day.log.find(e => e.k === 'meal');

test('朝ごはん(カリカリ): モカはねばるが、あげずにいるとあきらめて食べる。ラテの皿は取らない', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const { s, rng } = newDay(seed), acts = []; const p = s.picky;
    step(s, rng, 95, st => { serve(st); const c = st.cats.mocha; if (st.meal && acts.at(-1) !== c.act) acts.push(c.act); });
    const m = mealLog(s);
    assert.equal(m.wet, false); assert.equal(m.gaveUp, true); assert.equal(s.tally.mocha.stole, 0);
    assert.ok(acts.indexOf('sniff') >= 0 && acts.indexOf('demand', acts.indexOf('sniff')) > 0 && acts.lastIndexOf('eat') > acts.indexOf('sniff'), acts.join());
    assert.ok(s.tally.mocha.ate > 5 && s.picky < p);
  }
  const c = newDay(1); step(c.s, c.rng, 95);
  assert.equal(mealLog(c.s).result, 'missed');
});

test('朝ごはん(チュールがけ): モカは飛びつき、ラテの皿もねらう。チュールで引きとめれば守れる', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const play = guard => {
      const { s, rng } = newDay(seed); let wait = 0;
      step(s, rng, 95, st => {
        serve(st); const c = st.cats.mocha;
        if (c.act === 'demand' && c.hold > 0) Sim.treat(st, 'mocha', TRAITS);
        wait = guard && c.dish === 'latte' && c.act !== 'idle' ? wait + 0.05 : 0;
        if (wait > 1) { wait = 0; Sim.treat(st, 'mocha', TRAITS); }
      });
      return s;
    };
    const a = play(false), b = play(true);
    assert.equal(mealLog(a).wet, true); assert.ok(a.tally.mocha.stole > 5); assert.ok(a.picky > 0.4);
    assert.notEqual(mealLog(b).result, 'stolen'); assert.ok(mealLog(b).share > mealLog(a).share);
  }
});

test('缶詰はラテだけが食べる。チュールも缶詰も1日の数に限りがある', () => {
  const { s, rng } = newDay(3); s.day.served = true; s.noise = 9999; s.cats.latte.food = s.cats.mocha.food = 40;
  assert.ok(Sim.putFood(s, 0.5, 0.5, TRAITS, 'can'));
  step(s, rng, 40);
  assert.ok(s.tally.latte.can > 20); assert.equal(s.tally.mocha.can, 0);
  s.bowl = null; assert.equal(Sim.putFood(s, 0.5, 0.5, TRAITS, 'can'), false);
  for (let i = 0; i < Sim.CHURU; i++) assert.ok(Sim.treat(s, 'latte', TRAITS) > 0);
  assert.equal(Sim.treat(s, 'latte', TRAITS), 0);
});

test('掃除機: ラテだけが箱へ逃げ、モカは動かない。抜け毛は吸い取れて、ラテはあとで爪をとぐ', () => {
  const { s, rng } = newDay(4); s.day.served = true; s.day.dusted = true; s.noise = 9999;
  Object.assign(s.cats.mocha, { act: 'relax', left: 99, x: 0.5, y: 0.5 }); s.fur = [{ x: 0.5, y: 0.5 }, { x: 0.2, y: 0.9 }];
  const vac = secs => { for (let i = 0; i < secs * 20; i++) { Sim.tick(s, 0.05, TRAITS, rng, { vac: { x: 0.5, y: 0.5 } }); Day.tick(s, 0.05, TRAITS, rng); s.events.length = 0; } };
  vac(4);
  assert.equal(s.cats.latte.act, 'hide'); assert.equal(s.cats.mocha.act, 'relax'); assert.equal(s.fur.length, 1);
  vac(20); assert.equal(s.cats.latte.act, 'hide', '鳴っている間は出てこない');
  let scratched = false; step(s, rng, 20, st => { if (st.cats.latte.act === 'scratch') scratched = true; });
  assert.ok(scratched); assert.equal(s.cats.latte.stress, 0); assert.equal(s.tally.mocha.scratch, 0);
});

test('棚を開けると寄ってくる(モカは寝ていても)。空振りが続くとだまされない', () => {
  const { s, rng } = newDay(6); s.day.served = true; s.noise = 9999;
  Object.assign(s.cats.mocha, { act: 'sleep', left: 99, energy: 20 });
  Sim.openShelf(s, TRAITS);
  for (const id of Sim.IDS) assert.equal(s.cats[id].goal.then, 'wait');
  assert.equal(Sim.openShelf(s, TRAITS), false);
  step(s, rng, 12); s.cats.mocha.fooled = 3; Sim.begin(s.cats.mocha, 'idle', 9);
  s.shelf = 0; Sim.openShelf(s, TRAITS); assert.equal(s.cats.mocha.act, 'idle');
});

test('やきもち: モカばかりなでるとラテが来る。両方なでると円満、放っておくとすねる', () => {
  const result = act => {
    const { s, rng } = newDay(5); s.day.served = true; s.noise = 9999;
    Object.assign(s.cats.mocha, { act: 'relax', left: 200 }); Object.assign(s.cats.latte, { act: 'idle', left: 200 });
    let came = false;
    step(s, rng, 45, () => {
      if (!s.day.jealous && !came) Sim.pet(s, 'mocha', 0.03, TRAITS);
      if (s.day.jealous) { came = true; act(s); }
    });
    assert.ok(came);
    return s.day.log.find(e => e.k === 'jealous').result;
  };
  assert.equal(result(s => Sim.pet(s, s.day.jealous.latte < 4 ? 'latte' : 'mocha', 0.075, TRAITS)), 'both');
  assert.equal(result(s => { if (s.day.jealous.latte < 4) Sim.pet(s, 'latte', 0.075, TRAITS); }), 'ok');
  assert.equal(result(() => {}), 'sulk');
});

test('一日が終わると日記が1ページ増え、次の日に進める。満足度は1〜5', () => {
  const { s, rng } = newDay(8);
  for (let n = 1; n <= 4; n++) {
    step(s, rng, 400, st => { serve(st); if (st.day.over) st.events.length = 0; });
    assert.ok(s.day.over); assert.equal(s.diary.length, n);
    const p = s.diary[n - 1];
    assert.equal(p.n, n); assert.ok(p.lines.length >= 2 && p.lines.length <= 4);
    for (const id of Sim.IDS) { assert.ok(p[id] >= 1 && p[id] <= 5); assert.ok(p.says[id]); }
    Day.next(s);
    assert.equal(s.day.n, n + 1); assert.equal(s.tally.latte.pet, 0); assert.ok(!s.day.over && !s.late);
  }
});

test('一日の途中で保存しても続きから遊べる。壊れた値や昔の保存データでも遊べる', () => {
  const { s, rng } = newDay(2); step(s, rng, 150, serve); s.tally.latte.pet = 7;
  const d = JSON.parse(JSON.stringify(Day.pack(s))), r = Day.attach(Sim.create(0), d.day, d.diary);
  assert.ok(Math.abs(r.day.t - 150) < 1); assert.equal(r.tally.latte.pet, 7); assert.ok(mealLog(r)); assert.ok(r.day.served);
  const m = newDay(2); step(m.s, m.rng, 12, serve); assert.ok(m.s.meal); // 朝ごはんの途中
  assert.equal(Day.attach(Sim.create(0), Day.pack(m.s).day).day.served, false);
  for (const [day, diary] of [[undefined, undefined], [5, 'x'], [{ n: 'a', t: -4, log: [null, 3, { k: 1 }], tally: { latte: 3 } }, [null, {}, { n: 1, lines: [3, 'a'] }]], [{ over: true, n: 3 }, []]]) {
    const q = Day.attach(Sim.create(0), day, diary);
    step(q, seeded(1), 20);
    assert.ok(q.day.n >= 1 && Number.isFinite(q.day.t)); assert.ok(q.diary.every(e => e.lines.every(l => typeof l === 'string')));
  }
});

const Quiz = require('../js/quiz.js');
const quizDay = seed => { const d = newDay(seed); Quiz.attach(d.s); return d; };
const solve = (s, rng, wrong) => { const t = Quiz.start(s, rng), out = []; while (t.at < Quiz.PER_DAY) { const q = t.list[t.at]; out.push(Quiz.answer(s, wrong ? (q.right + 1) % q.a.length : q.right)); } return out; };

test('クイズ: 問題の形が正しく、idも選択肢も重ならない', () => {
  const all = [...Quiz.BANK.general, ...Quiz.BANK.family];
  assert.equal(new Set(all.map(q => q.id)).size, all.length);
  for (const q of all) { assert.ok(q.q && q.why && q.a.length >= 2, q.id); assert.equal(new Set(q.a).size, q.a.length, q.id); }
});

test('クイズ: 1日3問で重複なし。全問正解の翌朝にチュールと缶詰が届き、累計でアイテムがもらえる', () => {
  const { s, rng } = quizDay(1);
  const t = Quiz.start(s, rng);
  assert.equal(new Set(t.list.map(q => q.id)).size, 3); assert.equal(Quiz.start(s, rng), t);
  const out = solve(s, rng);
  assert.equal(out[1].got.id, 'bell'); assert.equal(out[2].got.id, 'mouse'); assert.deepEqual(s.items, ['bell', 'mouse']);
  assert.match(Day.write(s, rng).lines.join(''), /「おはなしの鈴」と「ねずみのおもちゃ」をもらった/); assert.equal(Quiz.isOpen(s), false); assert.equal(Quiz.answer(s, 0), null);
  Day.next(s);
  assert.equal(s.churu, Sim.CHURU + 3); assert.equal(s.cans, Sim.CANS + 1); assert.ok(Quiz.isOpen(s));
  solve(s, rng, true); assert.equal(s.quiz.total, 3);
  Day.next(s); assert.equal(s.churu, Sim.CHURU);
  Quiz.toggle(s, 'mouse'); assert.deepEqual(s.items, ['bell']); Quiz.toggle(s, 'trophy'); assert.deepEqual(s.quiz.away, ['mouse']);
});

test('クイズ: 30日で全アイテムがそろい、問題もひととおり出る。まちがえた問題はまた出る', () => {
  const { s, rng } = quizDay(5); const seen = new Set(); let first = null, again = false;
  for (let d = 0; d < 30; d++) {
    const t = Quiz.start(s, rng); t.list.forEach(q => { seen.add(q.id); if (q.id === first) again = true; });
    if (d === 0) { first = t.list[0].id; Quiz.answer(s, (t.list[0].right + 1) % t.list[0].a.length); }
    solve(s, rng); Day.next(s);
  }
  assert.equal(s.items.length, Quiz.ITEMS.length); assert.ok(seen.size > 35, String(seen.size)); assert.ok(again);
});

test('クイズ: 途中で閉じても同じ続きから。壊れたデータでも動く', () => {
  const { s, rng } = quizDay(2); Quiz.start(s, rng); Quiz.answer(s, s.quiz.today.list[0].right);
  const back = Quiz.attach(Day.attach(Sim.create(0)), JSON.parse(JSON.stringify(Quiz.pack(s))).quiz);
  assert.equal(back.quiz.today.at, 1); assert.equal(back.quiz.total, 1); assert.deepEqual(back.quiz.today.list.map(q => q.id), s.quiz.today.list.map(q => q.id));
  for (const bad of [null, 5, 'x', { total: 'a', seen: 3, away: 1, today: { n: 1, list: [1, 2, 3] } }, { total: -4, today: { n: 1, at: 9, list: [] } }]) {
    const b = Quiz.attach(Day.attach(Sim.create(0)), bad); assert.equal(b.quiz.total, 0); assert.equal(Quiz.start(b, rng).list.length, 3);
  }
});

test('アイテム: ラテはねずみで遊び、モカはクッションでくつろぎ、小鳥が来ると窓に集まる', () => {
  const { s, rng } = quizDay(8); s.quiz.total = 30; Quiz.attach(s, s.quiz); s.day.served = true; s.day.dusted = true;
  const did = { toy: 0, cushion: 0, watch: 0 };
  for (let d = 0; d < 3; d++) {
    s.day.t = 60; s.day.served = s.day.dusted = true;
    step(s, rng, 200, st => {
      if (st.cats.latte.act === 'toy') did.toy++; if (st.cats.latte.act === 'watch') did.watch++;
      const m = st.cats.mocha; if (m.act === 'relax' && Math.abs(m.x - Sim.CUSHION.x) < 0.03) did.cushion++;
      assert.ok(!(st.dark && st.birdWait > 0 && st.bird > 16));
    });
    if (s.day.over) Day.next(s);
  }
  assert.ok(did.toy > 40 && did.cushion > 200 && did.watch > 40, JSON.stringify(did));
});

test('時間の速さ: 静かな間だけ速く進み、事件の間は等倍。どの速さでも事件はひととおり起きる', () => {
  const secs = {};
  for (const pace of Day.PACES) {
    let total = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { s, rng } = newDay(seed); s.pace = pace;
      while (!s.day.over && total < 1e4) {
        const t = s.day.t, calm = Day.flowing(s);
        Sim.tick(s, 0.05, TRAITS, rng, { vac: s.day.clean && s.fur.length ? s.fur[0] : null }); Day.tick(s, 0.05, TRAITS, rng); serve(s); s.events.length = 0; total += 0.05;
        if (s.meal) assert.equal(Day.flowing(s), 1);
        assert.ok(s.day.t - t <= 0.05 * pace + 1e-9 && calm <= pace);
      }
      assert.equal(mealLog(s).wet, false); assert.ok(s.day.log.some(e => e.k === 'clean'), 'そうじ');
    }
    secs[pace] = Math.round(total / 6);
  }
  console.log('1日の秒数', secs);
  assert.ok(secs[1] >= 295 && secs[2] < 200 && secs[3] < secs[2]);
  assert.equal(Day.attach(Sim.create(0), { pace: 3 }).pace, 3); assert.equal(Day.attach(Sim.create(0), { pace: 99 }).pace, 2);
});
