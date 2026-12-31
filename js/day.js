/* 1日の流れと絵日記。sim.js の上に重なるロジックで、DOM には触らない。
 * 1日 = 時計の300秒。何も起きていない間は、時計が PACES 倍で進む。朝ごはん(お皿を守る)と、やきもち(2匹を同時にかまう)が事件として起きる。 */
(function (root) {
  'use strict';
  const Sim = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.Sim;

  const LENGTH = 300, PACES = [1, 2, 3], PACE = 2;
  const PHASES = [['朝', 0], ['昼', 100], ['夜', 200]];
  const MEAL_AT = 8, MEAL_WAIT = 60, MEAL_GOAL = 0.7;
  const FUR_AT = 120, FUR_LEFT = 45, FUR_N = 7;
  const JEALOUS_AT = 10, JEALOUS_LEFT = 16, JEALOUS_NEED = 4, BOTH_NEED = 2, JEALOUS_MAX = 2;
  const DIARY_MAX = 200;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const phase = t => PHASES.filter(p => t >= p[1]).pop()[0];

  function fresh(n) {
    return { n, t: 0, over: false, served: false, log: [], jealousy: 0, rest: 0, times: 0, jealous: null, dusted: false, clean: null, gift: null, seen: { latte: 0, mocha: 0 } };
  }
  /** 状態に「一日」を付ける。from は保存されていた値で、壊れていても読める分だけ使う。 */
  function attach(s, from, diary) {
    const d = from && typeof from === 'object' ? from : {};
    const num = (v, a, b, def) => (Number.isFinite(v) ? clamp(v, a, b) : def);
    s.day = fresh(Math.floor(num(d.n, 1, 1e6, 1)));
    s.day.t = num(d.t, 0, LENGTH, 0);
    s.pace = PACES.includes(d.pace) ? d.pace : PACE;
    s.day.served = d.served === true;
    s.day.dusted = d.dusted === true;
    s.picky = num(d.picky, 0, 1, 0.4); s.cans = Math.floor(num(d.cans, 0, Sim.CANS + 1, Sim.CANS)); s.churu = Math.floor(num(d.churu, 0, Sim.CHURU + 3, Sim.CHURU));
    if (d.gift && typeof d.gift === 'object') s.day.gift = { churu: Math.floor(num(d.gift.churu, 0, 3, 0)), cans: Math.floor(num(d.gift.cans, 0, 1, 0)) };
    s.day.times = num(d.times, 0, JEALOUS_MAX, 0);
    if (Array.isArray(d.log)) s.day.log = d.log.filter(e => e && typeof e.k === 'string' && Number.isFinite(e.t)).slice(0, 100);
    if (d.tally && typeof d.tally === 'object') for (const id of Sim.IDS) for (const k in s.tally[id]) s.tally[id][k] = num((d.tally[id] || {})[k], 0, 1e6, 0);
    for (const id of Sim.IDS) s.day.seen[id] = s.tally[id].pet;
    s.diary = (Array.isArray(diary) ? diary : []).filter(e => e && Number.isFinite(e.n) && Array.isArray(e.lines)).slice(-DIARY_MAX).map(e => ({
      n: e.n, lines: e.lines.filter(l => typeof l === 'string').slice(0, 8), latte: num(e.latte, 1, 5, 1), mocha: num(e.mocha, 1, 5, 1),
      kind: String(e.kind || ''), says: { latte: String((e.says || {}).latte || ''), mocha: String((e.says || {}).mocha || '') },
    }));
    if (!s.day.log.some(e => e.k === 'meal')) s.day.served = false; // 朝ごはんの途中で閉じたら、出しなおす
    // 日記を書いたところで閉じていたら、また日記から
    s.day.over = d.over === true && s.diary.some(e => e.n === s.day.n);
    if (d.over === true && !s.day.over) s.day.t = LENGTH;
    return s;
  }
  const pack = s => ({ day: { n: s.day.n, t: s.day.t, served: s.day.served, times: s.day.times, dusted: s.day.dusted, picky: s.picky, cans: s.cans, churu: s.churu, gift: s.day.gift, pace: s.pace, over: s.day.over, log: s.day.log, tally: s.tally }, diary: s.diary });

  function log(s, k, extra) { s.day.log.push(Object.assign({ k, t: Math.round(s.day.t) }, extra)); }

  /** 時計の進む速さ。事件の間は、あわてずに済むよう等倍に戻す。 */
  const flowing = s => (s.meal || s.day.jealous || s.day.clean || s.cats.mocha.hold > 0 ? 1 : s.pace);

  /** Sim.tick のあとに呼ぶ。s.events の中身も見て、その日の出来事を書きとめる。 */
  function tick(s, dt, traits, rng) {
    const d = s.day;
    if (d.over) return;
    const flow = flowing(s);
    d.t += dt * flow;
    for (const e of s.events) {
      if (e.type === 'startle' && e.cat === 'latte') log(s, 'startle', { evict: s.events.some(q => q.type === 'say' && q.cat === 'mocha' && q.text.startsWith('あたしの巣')) });
      if (e.type === 'cuddle') log(s, 'cuddle');
      if (e.type === 'punch') log(s, 'punch');
    }
    meal(s, dt);
    dust(s, dt, rng);
    d.rest = Math.max(0, d.rest - dt * flow);
    jealous(s, dt);
    s.late = d.t > 240; s.dark = d.t > 185;
    if (d.t >= LENGTH && !s.meal && !d.jealous && !d.clean) finish(s, rng);
  }

  // ---- 朝ごはん大作戦 ----
  function meal(s, dt) {
    const d = s.day;
    if (!d.served && !s.meal && d.t >= MEAL_AT && d.t < PHASES[1][1]) { d.served = true; Sim.offerMeal(s, MEAL_WAIT); Sim.emit(s, 'meal'); }
    const m = s.meal;
    if (!m) return;
    m.left -= dt;
    if (m.stage === 'offer') {
      if (m.left <= 0) { Sim.endMeal(s); log(s, 'meal', { result: 'missed' }); Sim.emit(s, 'mealend', null, { result: 'missed' }); }
      return;
    }
    // ラテの皿が空になり、モカのねばりか食事も終わったら、おしまい
    const b0 = s.cats.mocha, wet = m.plates.mocha.kind === 'churu';
    if (m.left > 0 && (m.plates.latte.food > 0.01 || (!wet && m.plates.mocha.food > 0.01 && (b0.hold > 0 || b0.gaveUp)))) return;
    const share = m.own.latte / Sim.PLATE, result = share >= 0.95 ? 'perfect' : share >= MEAL_GOAL ? 'ok' : 'stolen';
    Sim.endMeal(s);
    const a = s.cats.latte, b = s.cats.mocha;
    if (result === 'stolen') { Sim.upset(s, 'latte', { latte: { scratch: 1 } }); Sim.add(a, 'mood', -6); Sim.add(b, 'mood', 6); } else { Sim.add(a, 'mood', 8); Sim.add(a, 'bond', 2); }
    log(s, 'meal', { result, share: Math.round(share * 100), wet, gaveUp: b0.gaveUp });
    Sim.emit(s, 'mealend', null, { result, share, wet, gaveUp: b0.gaveUp });
  }

  // ---- 抜け毛のおそうじ: 掃除機をかけると、ラテだけが逃げる ----
  function dust(s, dt, rng) {
    const d = s.day;
    if (!d.dusted && !s.meal && !d.jealous && d.t >= FUR_AT && d.t < 200) {
      d.dusted = true; d.clean = { left: FUR_LEFT, total: FUR_N };
      s.fur = Array.from({ length: FUR_N }, (_, i) => ({ x: 0.14 + 0.68 * (i + rng() * 0.8) / FUR_N, y: 0.12 + 0.75 * rng(), turn: Math.floor(rng() * 360) }));
      Sim.emit(s, 'dust');
    }
    if (!d.clean) return;
    d.clean.left -= dt;
    const done = !s.fur.length;
    if (!done && d.clean.left > 0) return;
    d.clean = null;
    log(s, 'clean', { done });
    Sim.emit(s, 'dustend', null, { done });
  }

  // ---- やきもち: モカばかりなでていると、寂しがりのラテが割り込んでくる ----
  function jealous(s, dt) {
    const d = s.day, a = s.cats.latte, b = s.cats.mocha;
    const da = s.tally.latte.pet - d.seen.latte, db = s.tally.mocha.pet - d.seen.mocha;
    d.seen.latte = s.tally.latte.pet; d.seen.mocha = s.tally.mocha.pet;
    const j = d.jealous;
    if (!j) {
      d.jealousy = clamp(d.jealousy + db - da * 2 - dt * 0.04, 0, JEALOUS_AT);
      const free = !s.meal && !d.clean && !Sim.busy(a) && a.act !== 'sleep' && a.act !== 'grumpy' && a.act !== 'walk' && a.act !== 'scratch';
      if (d.jealousy < JEALOUS_AT || !free || d.rest > 0 || d.times >= JEALOUS_MAX || d.t > LENGTH - 25) return;
      d.jealousy = 0; d.times++;
      d.jealous = { left: JEALOUS_LEFT, latte: 0, mocha: 0 };
      Sim.walk(a, b.x + (a.x < b.x ? -0.17 : 0.17), Math.min(1, b.y + 0.05), 'beg', JEALOUS_LEFT, true);
      Sim.emit(s, 'say', 'latte', { text: 'ぼくもにゃ！' });
      Sim.emit(s, 'jealous', 'latte');
      return;
    }
    j.left -= dt; j.latte += da; j.mocha += db;
    if (a.act === 'beg' || a.act === 'idle') a.left = Math.max(a.left, 1); // 返事をもらうまで待つ
    const happy = j.latte >= JEALOUS_NEED, both = happy && j.mocha >= BOTH_NEED;
    if (!both && j.left > 0) return;
    d.jealous = null; d.rest = 60;
    const result = both ? 'both' : happy ? 'ok' : 'sulk';
    if (happy) { Sim.add(a, 'mood', 8); Sim.add(a, 'bond', 2); } else if (!Sim.busy(a)) {
      Sim.add(a, 'mood', -8); Sim.begin(a, 'grumpy', 8); a.stress = 1;
      Sim.emit(s, 'say', 'latte', { text: 'いいもん…' });
    }
    if (both) { Sim.add(b, 'mood', 6); Sim.add(b, 'bond', 2); }
    log(s, 'jealous', { result });
    Sim.emit(s, 'jealousend', 'latte', { result });
  }

  // ---- 一日のおわり ----
  /** 2匹の満足度(1〜5)。よろこぶことが違うので、両方を5にするには目配りがいる。 */
  function hearts(s) {
    const find = k => s.day.log.filter(e => e.k === k), m = find('meal')[0] || {}, js = find('jealous');
    const L = s.tally.latte, M = s.tally.mocha, a = s.cats.latte, b = s.cats.mocha;
    return {
      latte: 1 + (m.result === 'ok' || m.result === 'perfect') + (L.pet >= 15) + (js.every(e => e.result !== 'sulk') && !L.angry) + (a.mood >= 60),
      mocha: 1 + (M.topped > 0 || M.treat >= 2) + (M.angry === 0) + (b.food >= 50) + (b.mood >= 60),
    };
  }

  function write(s, rng) {
    const one = list => list[Math.floor(rng() * list.length)];
    const L = s.tally.latte, M = s.tally.mocha, find = k => s.day.log.filter(e => e.k === k);
    const lines = [], say = { latte: [], mocha: [] };
    const m = find('meal')[0];
    if (m && m.wet === false && m.result !== 'missed') {
      if (m.gaveUp) {
        lines.push(one(['カリカリを出すと、モカは「チュールは？」という顔。ずいぶんねばったけれど、あきらめて食べた。', 'モカがカリカリの前で「チュール」と鳴きつづけた。根くらべのすえ、しぶしぶ食べていた。']));
        say.mocha.push('カリカリは いつもの あじなの。', 'あしたは チュールだと しんじてるの。');
      } else lines.push('朝ごはんはカリカリ。モカはとうとう、ほとんど手をつけなかった。');
      lines.push(one(['ラテは何も言わず、きれいにたいらげた。', 'ラテはいつもどおり、何でもおいしそうに食べる。']));
      say.latte.push('ぼくは なんでも すきだにゃ！');
    } else if (m) {
      if (m.wet) say.mocha.push('チュールこそ ごはんなの。');
      lines.push((m.wet ? '根負けして、カリカリにチュールをかけた。' : '') + {
        missed: () => one(['朝ごはんを出しそびれた。モカの視線がいたい。', '朝ごはんを忘れていたら、モカがずっとこちらを見ていた。']),
        perfect: () => one(['モカはラテのお皿をねらっていたけれど、ラテは自分の分をちゃんと食べきった。', '大作戦は成功。モカはラテのお皿に、ほとんど近づけなかった。']),
        ok: () => `モカにすこし取られたけれど、ラテは自分の分を${Math.floor(m.share / 10)}割食べられた。`,
        stolen: () => one(['気づくと、モカがラテのお皿に顔をつっこんでいた。', `モカがラテのごはんまで食べた。ラテの分は${Math.max(1, Math.floor(m.share / 10))}割しか残らなかった。`]),
      }[m.result]());
      if (m.result === 'stolen') { say.latte.push('ぼくのごはん、どこにゃ…？'); say.mocha.push('おとなりの ごはんは、もっと おいしいの。'); }
      if (m.result === 'perfect') { say.latte.push('ぜんぶ たべたにゃ！ みてたにゃ？'); say.mocha.push('あと ひとくちだったの。'); }
      if (m.result === 'missed') say.mocha.push('あさごはんの うらみは わすれないの。');
    }
    if (L.can > 10) {
      lines.push('ラテに缶詰をあけた。モカは' + (M.refuse || !m ? 'においだけかいで、' : '') + '見向きもしなかった。');
      say.latte.push('カンヅメ さいこうだにゃ！'); say.mocha.push('カンヅメは ちがうの。チュールなの。');
    }
    const cl = find('clean')[0];
    if (L.vac) {
      lines.push(one(['掃除機をかけると、ラテだけがすごい勢いで逃げていった。モカは一歩も動かない。', '掃除機を出したとたん、ラテがダッシュで消えた。モカは、すぐ横で知らん顔。']) + (L.scratch ? 'そのあと、ラテは爪とぎをバリバリ。' : cl && cl.done ? '部屋はきれいになった。' : ''));
      say.latte.push('あの ゴーゴーいうの、きらいにゃ！'); say.mocha.push('そうじきって こわいものなの？');
    } else if (cl && !cl.done) lines.push('抜け毛のそうじは、明日にすることにした。');
    if (L.scratch && !L.vac) { lines.push('いやなことがあったラテは、爪とぎをバリバリして気を晴らしていた。'); say.latte.push('バリバリすると すっきりするにゃ。'); }
    const st = find('startle');
    if (st.length && !L.vac && (lines.length < 1 || L.soothe > 1 || st.some(e => e.evict) || rng() < 0.4)) {
      const evict = st.some(e => e.evict);
      lines.push(evict ? '大きな音に驚いたラテが、「もかのす」に飛びこんだ。中にいたモカは追い出された。' : one(['ラテは大きな音に驚いて、「もかのす」に隠れた。', '音にびっくりしたラテが、しばらく箱から出てこなかった。']) + (L.soothe > 1 ? 'そっとなでたら、出てきてくれた。' : ''));
      if (evict) say.mocha.push('あたしの すなの。'); else say.latte.push('こわくなかったにゃ。ちょっと はこに いただけにゃ。');
    }
    const js = find('jealous').pop();
    if (js) {
      lines.push({
        both: 'モカをなでていたら、ラテが割りこんできた。両手で2匹ともなでた。しあわせ。',
        ok: 'モカばかりなでていたら、ラテが「ぼくも」とやってきた。たっぷりなでてあげた。',
        sulk: 'モカばかりなでていたら、ラテがすねてしまった。明日はたくさんかまってあげよう。',
      }[js.result]);
      say.latte.push(js.result === 'sulk' ? 'べつに さみしくなんか ないにゃ。' : 'ぼくが いちばんにゃ？');
    }
    if (find('cuddle').length) { lines.push(one(['気がつくと、2匹がくっついて眠っていた。', '夜、ラテがモカのとなりにもぐりこんで、そのまま寝てしまった。', '2匹の寝息が、同じ速さになっていた。'])); say.latte.push('モカは あったかいにゃ。'); say.mocha.push('さむかっただけなの。'); }
    if (M.angry) { lines.push('なですぎて、モカに怒られた。'); say.mocha.push('さわりすぎなの。'); }
    if (L.chase > 15) { lines.push('ラテはねこじゃらしに夢中で、部屋じゅうを走りまわった。'); say.latte.push('あの くさ、つぎは つかまえるにゃ。'); }
    if (M.treat >= 4) { lines.push(`モカはチュールを${M.treat}本もらった。まだほしそうだった。`); say.mocha.push('チュールは べつばらなの。'); }
    if (M.belly) lines.push('モカがめずらしく、おなかを見せてくれた。');
    if (M.shelf && lines.length < 4 && rng() < 0.6) { lines.push(one(['ごはんの棚を開けただけで、2匹が走ってきた。まだ何も出していないのに。', '棚の音がすると、モカはどこにいてもすぐ来る。'])); say.mocha.push('たなの おとは ゆめの なかでも きこえるの。'); }
    if (find('punch').length && lines.length < 3) lines.push(one(['ラテがモカにねこパンチ。モカは知らん顔をしていた。', 'すれちがいざま、ラテがモカをペシッとした。理由はわからない。']));
    if (lines.length < 2) lines.push(one(['とくに何も起きない、いい一日だった。', '2匹とも、のんびり過ごしていた。']));
    say.latte.push(L.pet >= 15 ? 'きょうは いっぱい なでてもらったにゃ。' : 'あしたは もっと あそぶにゃ。');
    say.mocha.push(one(['ごはんは あるだけ たべるのが れいぎなの。', 'うごかないのも しごとなの。', 'きょうの ゆかは ちょうど よかったの。']));
    // その日の出来事に合ったひとことを優先する
    const word = l => (l.length > 1 ? one(l.slice(0, -1)) : l[0]);
    const qz = find('quiz')[0], item = [...find('item'), ...find('quiz')].map(e => e.item).filter(Boolean).join('」と「');
    if (item) lines.splice(3, 0, `ねこクイズに答えて、「${item}」をもらった。`);
    else if (qz && qz.right === 3) lines.push('ねこクイズは3問とも正解。2匹のことが、またすこしわかった。');
    return { lines: lines.slice(0, 4), says: { latte: word(say.latte), mocha: word(say.mocha) } };
  }

  function finish(s, rng) {
    const page = Object.assign({ n: s.day.n }, write(s, rng), hearts(s));
    s.day.over = true;
    s.diary = s.diary.filter(e => e.n !== page.n).concat(page).slice(-DIARY_MAX);
    Sim.emit(s, 'dayend', null, { page });
    return page;
  }

  /** 次の朝へ。よく満足した日は、なつき度も上がる。 */
  function next(s) {
    const page = s.diary.find(e => e.n === s.day.n), gift = s.day.gift || { churu: 0, cans: 0 };
    s.day = fresh(s.day.n + 1);
    s.tally = { latte: Sim.newTally(), mocha: Sim.newTally() };
    s.meal = null; s.bowl = null; s.late = false; s.fur = []; s.cans = Sim.CANS + gift.cans; s.churu = Sim.CHURU + gift.churu; s.dark = false; s.bird = 0; s.birdWait = 20; s.noise = 115 + (s.day.n * 37) % 60;
    for (const id of Sim.IDS) {
      const c = s.cats[id];
      if (page) Sim.add(c, 'bond', Math.max(0, page[id] - 2));
      c.food = clamp(c.food - 25, 25, 50); c.energy = Math.max(c.energy, 85); c.mood = clamp(c.mood, 45, 80);
      c.alone = 0; c.petted = 0; c.treats = 0; c.dish = null; c.hold = 0; c.gaveUp = false; c.stress = 0; c.fooled = 0;
      Sim.begin(c, c.act === 'sleep' ? 'yawn' : 'idle', 2.2);
    }
  }

  const Day = { PACES, flowing, FUR_LEFT, LENGTH, PHASES, MEAL_GOAL, JEALOUS_LEFT, JEALOUS_NEED, BOTH_NEED, attach, pack, tick, phase, hearts, write, next };
  if (typeof module !== 'undefined' && module.exports) module.exports = Day;
  else root.Day = Day;
})(typeof window !== 'undefined' ? window : globalThis);
