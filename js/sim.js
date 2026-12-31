/* ゲームのロジック。DOM には触らないので Node からもテストできる。
 * 座標: x = 0(左)..1(右), y = 0(奥)..1(手前)。時間の単位は秒。 */
(function (root) {
  'use strict';

  const IDS = ['latte', 'mocha'];
  const GAUGES = ['food', 'mood', 'energy', 'bond'];
  const DECAY = { food: 100 / 1500, mood: 100 / 2400, energy: 100 / 1500 }; // 毎秒
  const AWAY_CAP_H = 8, AWAY_FLOOR = 20;
  const AWAY_DROP = { food: 9, mood: 6 }; // 毎時
  const BOWL_MAX = 60;
  const PLATE = 40; // 朝ごはんの1皿
  const X0 = 0.1, X1 = 0.9;
  const TOY = { x: 0.4, y: 0.75 }, CUSHION = { x: 0.24, y: 0.5 }; // クイズで手に入るアイテムの置き場所
  const POST = { x: 0.66, y: 0.03 }; // 段ボールの爪とぎ
  const SHELF = { x: 0.052, y: 0 }; // ごはんの棚
  const CANS = 1, CHURU = 6; // 1日にあげられる缶詰とチュールの数
  const BOX = { x: 0.88, y: 0.02 }; // 段ボール箱の場所。怖がりな猫の隠れ家
  const ALBUM = [ // 開放条件。together は寄り添って寝たとき
    { id: '8168', together: true, title: 'ふたりいっしょ' },
    { id: '7854', cat: 'mocha', bond: 15, title: 'ポットの上のモカ' },
    { id: '8633', cat: 'latte', bond: 15, title: '見上げるラテ' },
    { id: '6732', cat: 'latte', bond: 25, title: 'おすわりラテ' },
    { id: '5468', cat: 'mocha', bond: 25, title: '「もかのす」であくび' },
    { id: '8180', cat: 'mocha', bond: 35, title: 'ソファのモカ' },
    { id: '7840', cat: 'latte', bond: 35, title: 'まんまるラテ' },
    { id: '6580', cat: 'latte', bond: 45, title: 'ふたりでちょうだい' },
    { id: '8634', cat: 'mocha', bond: 45, title: 'スツールでお昼寝' },
    { id: '8625', cat: 'mocha', bond: 60, title: 'どアップのモカ' },
    { id: '8604', cat: 'latte', bond: 60, title: 'ご不満なラテ' },
    { id: '6120', cat: 'mocha', bond: 70, title: 'まるとまる' },
    { id: '4999', cat: 'latte', bond: 75, title: 'のびのびラテ' },
    { id: '8166', cat: 'mocha', bond: 85, title: 'へそ天のモカ' },
    { id: '6734', cat: 'latte', bond: 90, title: 'おそろいポーズ' },
  ];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const other = id => (id === 'latte' ? 'mocha' : 'latte');

  function newCat(x) {
    return { food: 70, mood: 65, energy: 80, bond: 5, x, y: 0.5, dir: 1,
      act: 'idle', left: 3, goal: null, alone: 0, petted: 0, treats: 0,
      whim: 0, whimLeft: 30, say: 0, dish: null,
      hold: 0, holdMax: 1, gaveUp: false, stress: 0, fooled: 0, runs: 0 };
  }
  /** その日にあったことの集計。絵日記と満足度に使う。 */
  const newTally = () => ({ pet: 0, treat: 0, ate: 0, stole: 0, angry: 0, startle: 0, soothe: 0, belly: 0, punch: 0, chase: 0,
    refuse: 0, gaveUp: 0, topped: 0, can: 0, vac: 0, scratch: 0, shelf: 0 });
  function create(now) {
    return { v: 1, saved: now || 0, cats: { latte: newCat(0.3), mocha: newCat(0.68) },
      tally: { latte: newTally(), mocha: newTally() }, meal: null, late: false,
      aspect: 16 / 9, picky: 0.4, cans: CANS, churu: CHURU, fur: [], shelf: 0,
      items: [], toy: { x: TOY.x, y: TOY.y }, bird: 0, birdWait: 20, dark: false,
      bowl: null, album: [], noise: 90, events: [] };
  }

  function emit(s, type, cat, extra) { s.events.push(Object.assign({ type, cat }, extra)); }
  function add(c, key, v) { c[key] = clamp(c[key] + v, 0, 100); }
  function note(s, id, key, v) { s.tally[id][key] += v === undefined ? 1 : v; }
  /** 猫がいま向かっている(食べている)皿。朝ごはんのときは自分の皿がある。 */
  const dishOf = (s, c) => (c.dish ? s.meal && s.meal.plates && s.meal.plates[c.dish] : s.bowl);
  const eating = s => !!(s.meal && s.meal.stage === 'eat');
  function begin(c, act, left) { c.act = act; c.left = left; c.goal = null; }
  function walk(c, x, y, then, thenLeft, run) {
    c.act = 'walk'; c.left = 20;
    c.goal = { x: clamp(x, X0, X1), y: clamp(y, 0, 1), then, thenLeft, run: !!run };
  }
  /** 画面の高さを1とした長さを、この奥行きでの x の幅に直す。猫の大きさは画面の高さで決まるため。 */
  const span = (s, v, y) => v * (0.86 + 0.2 * y) / s.aspect;
  /** 皿の中心から猫までの距離。2匹で1つの皿を囲むときは、少し離れて頭を並べる。 */
  const gap = (s, y, shared) => span(s, shared ? 0.24 : 0.195, y);
  function goEat(s, id, d, run) {
    const c = s.cats[id], o = s.cats[other(id)], shared = o.act === 'eat' && dishOf(s, o) === d;
    walk(c, d.x + (id === 'latte' ? -1 : 1) * gap(s, d.y, shared), d.y, 'eat', 14, run);
  }
  /** いやなことがあった。爪とぎ好きの猫は、あとで爪をといで気を晴らす。 */
  function upset(s, id, traits) { if (traits[id].scratch) s.cats[id].stress = 1; }
  function toPost(s, c) {
    const o = s.cats[other(c === s.cats.latte ? 'latte' : 'mocha')];
    // 爪とぎの前に居座っている相手には、どいてもらう
    if (Math.abs(o.x - POST.x) < 0.17 && ['idle', 'relax'].includes(o.act)) {
      emit(s, 'say', c === s.cats.latte ? 'latte' : 'mocha', { text: c === s.cats.latte ? 'どいてにゃ！' : 'どいてほしいの！' });
      walk(o, 0.4, 0.8, 'relax', 10);
    }
    walk(c, POST.x - span(s, 0.2, POST.y), POST.y, 'scratch', 7, true);
  }
  const has = (s, id) => s.items.includes(id);
  /** クッションの上にいるか。 */
  const onCushion = (s, c) => has(s, 'cushion') && c.act !== 'walk' && Math.abs(c.x - CUSHION.x) < 0.03 && Math.abs(c.y - CUSHION.y) < 0.1;
  const inBox = c => c.act === 'hide' || c.act === 'box';
  const fleeing = c => c.act === 'walk' && c.goal.then === 'hide';
  const busy = c => inBox(c) || fleeing(c) || c.act === 'eat';
  function leaveBox(c) { walk(c, BOX.x - 0.24, 0.45, 'idle', 3); }
  /** 満腹とみなす値。食いしん坊は最後まで食べたがる。 */
  const full = t => (t.foodie > 0.5 ? 99 : 88);

  function unlock(s, id) {
    if (s.album.includes(id)) return;
    s.album.push(id);
    emit(s, 'album', null, { id });
  }
  function checkAlbum(s) {
    for (const a of ALBUM) if (a.cat && s.cats[a.cat].bond >= a.bond) unlock(s, a.id);
  }

  /** 各行動の重み。テストしやすいよう選択と分けてある。 */
  function weights(s, id, traits) {
    const c = s.cats[id], t = traits[id], o = s.cats[other(id)], ot = traits[other(id)];
    const w = { idle: 2, stroll: 3 * t.active, relax: 1 + 4 * (1 - t.active), sleep: 0, play: 0,
      belly: 0, lonely: 0, punch: 0, toy: 0, eat: 0, demand: 0, box: inBox(o) || fleeing(o) ? 0 : 1.6 * t.box, grumpy: 0 };
    if (s.late) w.sleep = 4; // 夜ふけは眠くなる
    if (c.energy < 45) w.sleep = (s.late ? 4 : 0) + (45 - c.energy) * 0.4;
    if (c.energy < 12) w.sleep += 60;
    if (o.act === 'sleep' && c.energy < 75) w.sleep += 4 * t.lonely; // くっつきに行く
    if (s.bowl && c.food < full(t) && !c.hold && !(t.gourmet && s.bowl.kind === 'can')) {
      w.eat = (100 - c.food) * 0.5 + 30 * t.foodie;
      if (o.act === 'eat' && ot.dominant > t.dominant) w.eat *= 0.3; // 強い相手の食事中は様子見
    }
    if (!s.bowl && c.food < 85) w.demand = (85 - c.food) * 0.25 * t.foodie;
    if (c.energy > 35 && o.act !== 'sleep' && !busy(o)) {
      w.play = 1.5 * t.active;
      w.punch = 2 * t.dominant;
    }
    if (has(s, 'mouse') && c.energy > 35 && !s.late && o.act !== 'toy') w.toy = 2.2 * t.active;
    if (c.mood > 55) w.belly = Math.max(0, (c.bond / 100) * 4 * t.cuddly * (1 + c.whim));
    if (c.alone > 40) w.lonely = Math.min(12, (c.alone - 40) / 8) * t.lonely;
    if (c.mood < 25 || c.food < 12) w.grumpy = 6;
    if (c.whim < -0.5) w.grumpy += 1.5;
    return w;
  }
  function pick(w, rng) {
    let r = rng() * Object.values(w).reduce((a, b) => a + b, 0);
    for (const k in w) if ((r -= w[k]) < 0) return k;
    return 'idle';
  }

  /** 朝ごはんの間の動き。食いしん坊は自分の皿を空にすると、相手の皿をねらう。 */
  function toPlate(s, id, traits) {
    const c = s.cats[id], P = s.meal.plates, oid = other(id), o = s.cats[oid];
    const mine = P[id].food > 0.01;
    // グルメな猫がねらうのはチュールのかかった皿だけ。何でも食べる猫は、相手が手をつけないカリカリを片づける
    const wants = P[oid].food > 0.01 && (traits[id].gourmet ? P[oid].kind === 'churu' : P[oid].kind === 'dry' && o.act !== 'eat');
    const target = mine ? id : wants ? oid : null;
    if (!target) return false;
    if (!mine && !traits[id].gourmet) emit(s, 'say', id, { text: 'いらないなら ぼくが たべるにゃ' });
    else if (!mine) emit(s, 'steal', id, { text: ['そっちも おいしそう', 'じー…', 'ひとくちだけ'][Math.floor(P[oid].food) % 3] });
    goEat(s, id, P[target], mine);
    c.dish = target;
    if (!mine) c.goal.pace = 0.13; // そろりと、でも足早に
    return true;
  }

  function decide(s, id, traits, rng) {
    const c = s.cats[id], t = traits[id], o = s.cats[other(id)];
    if (c.stress && t.scratch && !eating(s)) return toPost(s, c);
    if (inBox(c)) return leaveBox(c);
    c.dish = null;
    if (c.hold > 0) return walk(c, 0.5, 1, 'demand', 14, true); // おいしいのが出てくるまでねばる
    if (eating(s) && toPlate(s, id, traits)) return;
    const k = pick(weights(s, id, traits), rng);
    const side = c.x < o.x ? -1 : 1;
    const long = 1 + (1 - t.active); // 動かない猫ほど長居する
    switch (k) {
      case 'stroll': {
        const reach = 0.2 + 0.6 * t.active;
        let to = clamp(c.x + (rng() * 2 - 1) * reach, 0.1, 0.9);
        if (Math.abs(to - POST.x) < 0.12) to = POST.x + (to < POST.x ? -0.17 : 0.17); // 爪とぎの真ん前はあける
        return walk(c, to, rng(), 'idle', 3 + rng() * 4);
      }
      case 'toy': c.runs = 3; return walk(c, s.toy.x + (c.x < s.toy.x ? -1 : 1) * gap(s, s.toy.y, false), s.toy.y, 'toy', 1.1, true);
      case 'relax':
        if (has(s, 'cushion') && Math.abs(o.x - CUSHION.x) > 0.2 && !onCushion(s, c) && rng() < 0.3 + 0.6 * (1 - t.active))
          return walk(c, CUSHION.x, CUSHION.y, 'relax', (14 + rng() * 14) * long);
        return begin(c, 'relax', (12 + rng() * 12) * long);
      case 'belly': note(s, id, 'belly'); return begin(c, 'belly', 9 + rng() * 6);
      case 'grumpy': emit(s, 'say', id, { text: c.food < 12 ? (id === 'latte' ? 'おなかすいたにゃ…' : 'おなか ぺこぺこなの…') : 'むすっ' });
        return begin(c, 'grumpy', 8);
      case 'box': return walk(c, BOX.x, BOX.y, 'box', 10 + rng() * 8);
      case 'eat': return goEat(s, id, s.bowl, true);
      case 'demand': return walk(c, clamp(c.x, 0.3, 0.7), 1, 'demand', 14, true);
      case 'sleep':
        if (o.act === 'sleep') return walk(c, o.x + (o.x > 0.5 ? -0.27 : 0.27), o.y, 'sleep', 45);
        return begin(c, 'sleep', 45 + rng() * 20);
      case 'lonely': return walk(c, 0.4 + rng() * 0.2, 1, 'beg', 12, true);
      case 'play': return walk(c, o.x + side * 0.17, o.y, 'play', 8, true);
      case 'punch': return walk(c, o.x + side * 0.16, o.y, 'punch', 1.6, true);
      default: return begin(c, 'idle', (4 + rng() * 5) * long);
    }
  }

  function arrive(s, id, traits) {
    const c = s.cats[id], o = s.cats[other(id)], g = c.goal;
    begin(c, g.then, g.thenLeft);
    c.say = 0;
    if (g.then === 'eat') {
      const d = dishOf(s, c);
      if (!d || d.food <= 0.01) return begin(c, 'idle', eating(s) ? 0.6 : 3);
      c.dir = d.x > c.x ? 1 : -1;
      if (traits[id].gourmet && d.kind === 'can') { // 缶詰は食べない
        emit(s, 'nocan', id, { text: 'カンヅメは… いらないの' });
        return begin(c, 'sniff', 2);
      }
      if (traits[id].gourmet && d.kind === 'dry' && !c.gaveUp && c.food >= 15) { // いつものカリカリ。まずはねばってみる
        c.hold = c.holdMax = 8 + 14 * s.picky;
        note(s, id, 'refuse');
        emit(s, 'refuse', id, { text: 'くんくん… チュールは どこなの？' });
        return begin(c, 'sniff', 2);
      }
    }
    if (g.then === 'toy') c.dir = s.toy.x > c.x ? 1 : -1;
    if (g.then === 'watch') { c.dir = id === 'latte' ? 1 : -1; emit(s, 'watch', id, { text: 'カカカッ…' }); }
    if (g.then === 'box' && inBox(o)) return leaveBox(c);
    if (g.then === 'play' || g.then === 'punch') {
      if (o.act === 'sleep' || busy(o) || Math.abs(o.x - c.x) > 0.3) return begin(c, 'idle', 3);
      c.dir = o.x > c.x ? 1 : -1;
      if (g.then === 'play') {
        begin(o, 'play', g.thenLeft); o.dir = -c.dir;
        emit(s, 'say', id, { text: id === 'latte' ? 'あそぼうにゃ！' : 'あそぶの！' });
      } else { note(s, id, 'punch'); emit(s, 'punch', id); yieldTo(s, id, 'ペシッ！', '…もう'); }
    }
    if (g.then === 'sleep' && o.act === 'sleep' && Math.abs(c.x - o.x) < 0.32) {
      add(c, 'mood', 6); add(o, 'mood', 6);
      unlock(s, '8168');
      emit(s, 'cuddle', id);
    }
  }
  /** id が相手を追い払う。相手は場所を譲る。 */
  function yieldTo(s, id, text, reply) {
    const c = s.cats[id], oid = other(id), o = s.cats[oid];
    emit(s, 'say', id, { text });
    emit(s, 'say', oid, { text: reply });
    add(o, 'mood', -2);
    const away = o.x > c.x ? 0.2 : -0.2;
    const x = o.x + away;
    walk(o, x < X0 || x > X1 ? c.x - away : x, o.y, 'idle', 3, true);
  }

  /** 大きな音や急な動き。怖がりな猫ほど隠れる。懐くと少し平気になる。 */
  function startle(s, traits, power, rng, only) {
    const hid = [];
    for (const id of only ? [only] : IDS) {
      const c = s.cats[id];
      if (c.act === 'hide' || fleeing(c)) continue;
      if (rng() < power * traits[id].timid * (1 - c.bond / 250)) {
        if (traits[id].timid > 0.5) {
          walk(c, BOX.x, BOX.y, 'hide', 6 + rng() * 5, true); // 箱へ駆け込む
          const oid = other(id), o = s.cats[oid];
          if (inBox(o)) { leaveBox(o); emit(s, 'say', oid, { text: 'あたしの巣なの…' }); }
        }
        else begin(c, 'idle', 3);
        add(c, 'mood', -3);
        upset(s, id, traits);
        note(s, id, 'startle');
        emit(s, 'startle', id, { text: 'ビクッ！' });
        hid.push(id);
      }
    }
    return hid;
  }

  function tick(s, dt, traits, rng, input) {
    const wand = input && input.wand, vac = input && input.vac;
    if (vac) vacuum(s, vac, dt, traits, rng);
    if (!s.meal) s.noise -= dt; // 朝ごはんの間はチャイムを鳴らさない
    if (s.noise <= 0) {
      s.noise = 120 + rng() * 150;
      emit(s, 'noise', null, { text: 'ピンポーン♪' });
      startle(s, traits, 1, rng);
    }
    s.shelf = Math.max(0, s.shelf - dt);
    if (has(s, 'bird')) birds(s, dt, traits, rng); else s.bird = 0;
    for (const id of IDS) {
      const c = s.cats[id], t = traits[id], oid = other(id), o = s.cats[oid];
      const asleep = c.act === 'sleep';
      c.alone += dt;
      c.petted = Math.max(0, c.petted - dt * 0.6);
      c.treats = Math.max(0, c.treats - dt / 40);
      if ((c.whimLeft -= dt) <= 0) { // 気分の波
        c.whim = (rng() * 2 - 1) * t.moody;
        c.whimLeft = 40 + rng() * 60;
      }
      if (c.hold > 0) holdOut(s, id, dt);
      add(c, 'food', -DECAY.food * dt * (asleep ? 0.5 : 1) * (1 + t.foodie * 0.5));
      add(c, 'mood', -DECAY.mood * dt * (c.alone > 60 ? 1 + 2 * t.lonely : 1));
      add(c, 'energy', asleep ? dt * 0.9 : -DECAY.energy * dt);

      // ねこじゃらし。動きたがらない猫は、近くに来たときだけ反応する
      const reach = 0.2 + t.active * 0.9;
      const wants = wand && !eating(s) && !busy(c) && !asleep && c.act !== 'grumpy' && c.energy > 10 &&
        c.act !== 'demand' && !(c.goal && c.goal.then === 'eat') && Math.abs(wand.x - c.x) < reach;
      if (wants) {
        if (c.act !== 'chase') { emit(s, 'say', id, { text: '！' }); begin(c, 'chase', 1); }
        const off = id === 'latte' ? -0.13 : 0.13; // 重ならないように
        const near = moveTo(c, clamp(wand.x + off, X0, X1), clamp(wand.y, 0, 1), 0.34 * t.speed * dt);
        if (Math.abs(wand.x - c.x) < 0.25) c.dir = wand.x > c.x ? 1 : -1; // 近くではおもちゃを見る
        c.alone = 0;
        note(s, id, 'chase', dt);
        add(c, 'energy', -dt * 0.35);
        add(c, 'mood', dt * (near ? 1.2 : 0.5) * (0.5 + t.active));
        add(c, 'bond', dt * 0.08);
        continue;
      }
      if (c.act === 'chase') begin(c, 'idle', 2);
      if (onCushion(s, c) && (asleep || c.act === 'relax')) { add(c, 'energy', dt * 0.4); add(c, 'mood', dt * 0.15); }
      if (c.act === 'toy') {
        add(c, 'mood', dt * 1.2); add(c, 'energy', -dt * 0.3); c.alone = Math.max(0, c.alone - dt * 2);
        if (c.left - dt <= 0 && --c.runs > 0) { // はじいたねずみを追いかける
          s.toy.x = clamp(s.toy.x + (s.toy.x < 0.35 ? 1 : s.toy.x > 0.6 ? -1 : c.dir) * (0.12 + rng() * 0.14), 0.18, 0.74); s.toy.y = clamp(s.toy.y + rng() * 0.5 - 0.25, 0.3, 0.8);
          emit(s, 'toy', id);
          walk(c, s.toy.x + (c.x < s.toy.x ? -1 : 1) * gap(s, s.toy.y, false), s.toy.y, 'toy', 1.1, true);
          continue;
        }
      }
      if (c.act === 'watch') { add(c, 'mood', dt * 0.8); if (!s.bird) c.left = 0; }

      if (c.act === 'walk') {
        const g = c.goal;
        // 食べ物へ向かうときだけは、食いしん坊も本気で走る
        const sp = g.then === 'eat' || g.then === 'wait' ? Math.max(t.speed, 1.5 * t.foodie) : fleeing(c) ? t.speed * 1.5 : t.speed;
        if (moveTo(c, g.x, g.y, (g.pace ? g.pace / sp : g.run ? 0.24 : 0.07) * sp * dt)) arrive(s, id, traits);
        else if ((c.left -= dt) <= 0) begin(c, 'idle', 2);
        continue;
      }
      if (c.act === 'eat') {
        const d = dishOf(s, c);
        if (!d || d.food <= 0.01) { begin(c, 'idle', c.dish ? 0.6 : 2); continue; }
        // 皿のちょうどよい所へ寄る。2匹になったら場所を分け合う
        const shared = o.act === 'eat' && o.dish === c.dish, at = d.x + (c.x < d.x ? -1 : 1) * gap(s, d.y, shared);
        c.x += clamp(at - c.x, -dt * 0.12, dt * 0.12);
        // 強い猫は、弱い猫が自分の皿に来てもしばらくすると追い払う(食いしん坊はすぐ戻ってくる)
        if (shared && c.dish !== oid && t.dominant > traits[oid].dominant && o.left < 11) {
          yieldTo(s, id, 'ぼくのにゃ！', 'あたしのごはんなの…！');
          o.dish = null;
        }
        // 自分の皿があるときは、食いしん坊は早食い、そうでない猫はゆっくり味わう
        const bite = Math.min(dt * (c.dish ? (t.foodie > 0.5 ? (d.kind === 'churu' ? 4 : 2) : 1) : 3), d.food);
        d.food -= bite;
        note(s, id, 'ate', bite);
        if (d.kind === 'can') note(s, id, 'can', bite);
        if (c.dish && c.dish !== id) note(s, id, 'stole', bite);
        if (c.dish === id) s.meal.own[id] += bite;
        add(c, 'food', bite); add(c, 'mood', bite * (d.kind === 'churu' ? 0.12 + 0.2 * t.foodie : d.kind === 'can' ? 0.3 : t.gourmet ? 0.04 : 0.12));
        if (s.bowl && s.bowl.food <= 0.01) s.bowl = null;
        if (!c.dish && c.food >= full(t)) c.left = 0;
      }
      if (c.act === 'demand' || c.act === 'beg') { // しつこく訴える
        if ((c.say -= dt) <= 0) {
          c.say = c.act === 'demand' ? 2.2 : 4;
          const lines = c.hold > 0 ? ['チュール！', 'チュールは？', 'カリカリだけ…？', 'おいしいの かけて'] : c.act === 'demand' ? ['ごはん！', 'ごーはーんー！', 'まだ？', 'おいしいのちょうだい'] : ['かまって〜', 'ねえねえ', 'さみしいよ'];
          emit(s, 'meow', id, { text: lines[Math.floor(rng() * lines.length)] });
        }
        if (c.act === 'beg' && c.alone < 2) c.left = Math.min(c.left, 4);
      }
      if (c.act === 'scratch') {
        if (c.stress) { c.stress = 0; note(s, id, 'scratch'); emit(s, 'scratch', id); }
        c.dir = 1;
        add(c, 'mood', dt * 1.2);
      }
      if (c.act === 'play') { add(c, 'mood', dt * 0.8); add(c, 'energy', -dt * 0.3); }
      if (asleep && c.energy >= 99) c.left = 0;
      if ((c.left -= dt) <= 0) {
        if (asleep) begin(c, 'yawn', 2.2); // 起きたらあくび
        else if (c.act === 'wait') { // 棚の前で待ったのに、何も出てこなかった
          c.fooled++;
          emit(s, 'say', id, { text: t.foodie > 0.5 ? '…うそつきなの' : 'ないにゃ…' });
          begin(c, 'idle', 2);
        }
        else decide(s, id, traits, rng);
      }
    }
    separate(s, dt);
    checkAlbum(s);
  }
  /** 昼のあいだ、ときどき小鳥がえさ台に来る。手のあいている猫は窓に集まる。 */
  function birds(s, dt, traits, rng) {
    if (s.bird > 0) { s.bird = Math.max(0, s.bird - dt); return; }
    if (s.dark || s.meal || (s.birdWait -= dt) > 0) return;
    s.birdWait = 45 + rng() * 40; s.bird = 16;
    emit(s, 'bird');
    for (const id of IDS) {
      const c = s.cats[id];
      if (!['idle', 'relax', 'belly'].includes(c.act) || c.hold > 0 || c.stress || rng() > 0.35 + 0.65 * traits[id].active) continue;
      walk(c, id === 'latte' ? 0.56 : 0.73, 0.05, 'watch', 14, id === 'latte');
      emit(s, 'say', id, { text: id === 'latte' ? 'とりさんだにゃ！' : '…とりなの？' });
    }
  }

  /** 目の前にカリカリがあるのに、ねばって要求している。あげずにいると、そのうちあきらめる。 */
  function holdOut(s, id, dt) {
    const c = s.cats[id], o = s.cats[other(id)], d = s.meal && s.meal.plates ? s.meal.plates[id] : s.bowl;
    if (!d || d.food <= 0.01) { c.hold = 0; emit(s, 'say', id, { text: id === 'latte' ? 'あっ… ないにゃ' : 'あっ… ないの' }); return; }
    if (d.kind !== 'dry') { c.hold = 0; return; }
    if (o.act === 'eat' && dishOf(s, o) === d && s.meal) c.hold = Math.min(c.hold, 2); // 自分の分を食べられそうになると折れる
    if ((c.hold -= dt) > 0) return;
    c.hold = 0; c.gaveUp = true;
    s.picky = clamp(s.picky - 0.15, 0, 1);
    add(c, 'mood', -6);
    note(s, id, 'gaveUp');
    emit(s, 'giveup', id, { text: '…しかたないの' });
    if (inBox(c) || c.act === 'grumpy') return;
    c.dish = s.meal ? id : null;
    goEat(s, id, d, false);
  }

  /** 掃除機。怖がりな猫は一目散に逃げ、そうでない猫は気にしない。床の抜け毛を吸い取る。 */
  function vacuum(s, vac, dt, traits, rng) {
    for (const id of IDS) {
      const c = s.cats[id];
      if (traits[id].timid > 0.5) {
        if (c.act === 'hide') { c.left = Math.max(c.left, 3); continue; }
        if (fleeing(c)) continue;
        walk(c, BOX.x, BOX.y, 'hide', 6, true);
        c.dish = null;
        add(c, 'mood', -4); upset(s, id, traits); note(s, id, 'vac');
        const oid = other(id);
        if (inBox(s.cats[oid])) { leaveBox(s.cats[oid]); emit(s, 'say', oid, { text: 'あたしの巣なの…' }); }
        emit(s, 'vacflee', id, { text: 'ぎゃー！！' });
      } else if (Math.abs(vac.x - c.x) * s.aspect < 0.16 && (c.numb = (c.numb || 0) - dt) <= 0) {
        c.numb = 5;
        emit(s, 'say', id, { text: ['どかないの', 'うるさいの', 'ここが いいの'][Math.floor(rng() * 3)] });
      }
    }
    const n = s.fur.length;
    s.fur = s.fur.filter(f => Math.hypot((f.x - vac.x) * s.aspect, (f.y - vac.y) * 0.17) > 0.06);
    if (s.fur.length < n) emit(s, 'suck');
  }
  function moveTo(c, x, y, step) {
    const dx = x - c.x, dy = (y - c.y) * 0.35, d = Math.hypot(dx, dy);
    if (Math.abs(dx) > 0.005) c.dir = dx > 0 ? 1 : -1;
    if (d <= step || d < 0.002) { c.x = x; c.y = y; return true; }
    c.x += dx / d * step; c.y += dy / d * step / 0.35;
    return false;
  }
  /** 止まっている2匹が完全に重ならないよう、少しずつ離す。 */
  function separate(s, dt) {
    const a = s.cats.latte, b = s.cats.mocha;
    if (a.act === 'walk' || b.act === 'walk' || inBox(a) || inBox(b)) return;
    const gap = b.x - a.x;
    if (Math.abs(gap) >= 0.15) return;
    const push = (gap >= 0 ? 1 : -1) * dt * 0.08;
    a.x = clamp(a.x - push, X0, X1); b.x = clamp(b.x + push, X0, X1);
  }

  // ---- 朝ごはん(1匹に1皿) ----
  function offerMeal(s, left) { s.meal = { stage: 'offer', left, plates: null, own: { latte: 0, mocha: 0 } }; s.bowl = null; }
  function serveMeal(s, x, y, traits, kind) {
    const cx = clamp(x, 0.45, 0.55), cy = clamp(y, 0.1, 0.9);
    s.meal.stage = 'eat'; s.meal.left = 90;
    const off = s.aspect < 1.25 ? 0.13 : 0.19; // 縦長の画面では皿を寄せて、2匹とも画面に収める
    s.meal.plates = { latte: { x: cx - off, y: cy, food: PLATE, kind }, mocha: { x: cx + off, y: cy, food: PLATE, kind: 'dry' } };
    for (const id of IDS) {
      const c = s.cats[id];
      c.gaveUp = false; c.hold = 0; c.fooled = 0;
      if (c.act === 'hide' || fleeing(c)) continue; // 落ち着いたら自分から来る
      toPlate(s, id, traits);
    }
  }
  function endMeal(s) {
    s.meal = null;
    for (const id of IDS) {
      const c = s.cats[id];
      if (c.dish && (c.act === 'eat' || c.act === 'walk')) begin(c, 'idle', 2);
      c.dish = null;
    }
  }

  /** 根負けして、カリカリにチュールをかける。おいしい思いをすると、次からもっとねばるようになる。 */
  function topUp(s, traits) {
    const c = s.cats.mocha;
    s.picky = clamp(s.picky + 0.2, 0, 1);
    note(s, 'mocha', 'topped');
    c.hold = 0;
    emit(s, 'say', 'mocha', { text: 'これなの！' });
    if (s.meal) {
      for (const id of IDS) if (s.meal.plates[id].kind === 'dry') s.meal.plates[id].kind = 'churu';
      toPlate(s, 'mocha', traits);
    } else { s.bowl.kind = 'churu'; c.dish = null; goEat(s, 'mocha', s.bowl, true); }
  }
  /** kind: 'dry' = カリカリ、'can' = 缶詰(朝ごはんではラテの皿だけ)。置けたら true。 */
  /** 棚を開ける。何も出していなくても、音だけで寄ってくる。何度も空振りすると、だまされなくなる。 */
  function openShelf(s, traits) {
    if (s.shelf > 0) return false;
    s.shelf = 7;
    emit(s, 'shelf');
    for (const id of IDS) {
      const c = s.cats[id], t = traits[id];
      if (c.act === 'hide' || fleeing(c) || (c.act === 'eat' && c.dish !== other(id)) || c.act === 'grumpy') continue;
      if (c.act === 'sleep' && c.energy < 30 && t.foodie < 0.5) continue;
      if (c.fooled >= 3) { emit(s, 'say', id, { text: id === 'latte' ? 'もう だまされないにゃ' : 'もう だまされないの' }); continue; }
      note(s, id, 'shelf');
      c.dish = null;
      emit(s, 'say', id, { text: t.foodie > 0.5 ? 'ごはんなの！？' : 'なんだにゃ？' });
      walk(c, id === 'mocha' ? 0.17 : 0.17 + span(s, 0.26, 0.3), id === 'mocha' ? 0.35 : 0.2, 'wait', 5, true);
    }
    return true;
  }

  function putFood(s, x, y, traits, kind) {
    kind = kind === 'can' ? 'can' : 'dry';
    if (kind === 'can' && s.cans <= 0) return false;
    if (s.meal) {
      if (s.meal.plates) return false;
      if (kind === 'can') s.cans--;
      serveMeal(s, x, y, traits, kind);
      return true;
    }
    if (s.bowl && s.bowl.food > BOWL_MAX * 0.5) return false;
    if (kind === 'can') s.cans--;
    s.bowl = { x: clamp(x, 0.25, 0.75), y: clamp(y, 0, 1), food: BOWL_MAX, kind };
    for (const id of IDS) { s.cats[id].gaveUp = false; s.cats[id].hold = 0; s.cats[id].fooled = 0; }
    for (const id of IDS) {
      const c = s.cats[id], t = traits[id];
      if (c.act === 'hide' || fleeing(c) || c.food >= full(t)) continue;
      if (c.act === 'sleep' && c.energy < 30 && t.foodie < 0.5) continue; // 食いしん坊は起きる
      c.dish = null;
      goEat(s, id, s.bowl, true);
    }
    return true;
  }

  /** なでる・ブラシ。amount はなでた時間(秒)。 */
  function pet(s, id, amount, traits, brush) {
    const c = s.cats[id], t = traits[id];
    c.alone = 0;
    if (c.act === 'grumpy' || c.act === 'eat' || fleeing(c)) return 'ignore';
    if (c.act === 'hide') { c.left -= amount * 1.5; add(c, 'bond', amount * 0.2); note(s, id, 'soothe', amount); return 'soothe'; }
    c.petted += amount * (brush ? 1.3 : 1);
    // ごはんがかかっているときの食いしん坊は、気が短い
    const hurry = eating(s) && t.foodie > 0.5 ? 0.5 : 1;
    if (c.petted > t.patience * (1 + c.whim * 0.7) * hurry) {
      c.petted = 0;
      upset(s, id, traits);
      note(s, id, 'angry');
      add(c, 'mood', -8);
      emit(s, 'say', id, { text: (c.whim < 0 ? '今そういう気分じゃない' : 'もういい') + (id === 'latte' ? 'にゃ！' : 'の！') });
      begin(c, 'grumpy', 7);
      return 'angry';
    }
    note(s, id, 'pet', amount);
    if (c.act === 'walk' || c.act === 'chase') begin(c, 'idle', eating(s) ? 1.5 : 3);
    if (c.act !== 'sleep') c.left = Math.max(c.left, 2);
    add(c, 'mood', amount * (brush ? 2.6 : 2) * (0.6 + t.cuddly * 0.6));
    add(c, 'bond', amount * (brush ? 0.55 : 0.45));
    if (c.act === 'idle' && c.petted > 4 && c.bond > 12 && c.mood > 50 && !eating(s)) { note(s, id, 'belly'); begin(c, 'belly', 8); }
    return 'purr';
  }

  /** チュール。どちらも大好き。残りがなければ 0。 */
  function treat(s, id, traits) {
    if (s.churu <= 0) return 0;
    const c = s.cats[id], t = traits[id], oid = other(id), o = s.cats[oid];
    c.alone = 0;
    if (c.act === 'sleep' && t.foodie < 0.5) { emit(s, 'say', id, { text: 'zzz…' }); return 0; }
    const gain = 3 / (1 + c.treats * 1.5);
    c.treats += 1;
    note(s, id, 'treat');
    s.churu--;
    if (c.hold > 0 && (s.meal ? s.meal.plates : s.bowl)) { add(c, 'mood', 8); add(c, 'bond', gain); topUp(s, traits); return gain; }
    if (eating(s) && c.dish !== id) { // 横取りに行く途中なら、おやつで足を止める。続けると効き目が落ちる
      c.dish = null;
      begin(c, 'idle', 7 / (1 + 0.3 * (c.treats - 1)));
    }
    add(c, 'food', 4); add(c, 'mood', 5 / c.treats * (1 + t.foodie)); add(c, 'bond', gain);
    if (inBox(c)) leaveBox(c);
    if (['grumpy', 'sleep', 'demand', 'sniff'].includes(c.act)) begin(c, 'idle', 3);
    emit(s, 'say', id, { text: t.foodie > 0.5 ? 'もっとなの！' : gain > 1 ? 'おいしいにゃ！' : 'もぐもぐ' });
    // 自分だけもらえないと、食いしん坊は駆け寄って要求する
    if (traits[oid].foodie > 0.5 && !eating(s) && !busy(o) && o.treats < 1) {
      emit(s, 'say', oid, { text: 'あたしのは どこなの！？' });
      walk(o, c.x + (o.x > c.x ? 0.17 : -0.17), c.y, 'demand', 10, true);
      o.goal.run = true;
    }
    return gain;
  }

  function away(s, ms) {
    const h = clamp((Number(ms) || 0) / 3600e3, 0, AWAY_CAP_H);
    for (const id of IDS) {
      const c = s.cats[id];
      for (const k in AWAY_DROP) c[k] = Math.max(Math.min(c[k], AWAY_FLOOR), c[k] - AWAY_DROP[k] * h);
      add(c, 'energy', h * 30);
      if (h > 0.25) c.alone = 90;
    }
    return h;
  }

  function serialize(s, now) {
    const cats = {};
    for (const id of IDS) {
      const c = s.cats[id];
      cats[id] = { x: c.x, y: c.y };
      for (const g of GAUGES) cats[id][g] = c[g];
    }
    return JSON.stringify({ v: 1, saved: now, cats, bowl: s.bowl, album: s.album });
  }
  /** 壊れた保存データでも、読める値だけ使って必ず有効な状態を返す。 */
  function restore(text, now) {
    const s = create(now);
    let d;
    try { d = JSON.parse(text); } catch (e) { return s; }
    if (!d || typeof d !== 'object' || d.v !== 1) return s;
    const num = (v, a, b, def) => (Number.isFinite(v) ? clamp(v, a, b) : def);
    for (const id of IDS) {
      const from = (d.cats && d.cats[id]) || {}, c = s.cats[id];
      for (const g of GAUGES) c[g] = num(from[g], 0, 100, c[g]);
      c.x = num(from.x, X0, X1, c.x); c.y = num(from.y, 0, 1, c.y);
    }
    if (d.bowl && Number.isFinite(d.bowl.food) && d.bowl.food > 0)
      s.bowl = { x: num(d.bowl.x, 0.25, 0.75, 0.5), y: num(d.bowl.y, 0, 1, 0.5), food: Math.min(d.bowl.food, BOWL_MAX), kind: ['can', 'churu'].includes(d.bowl.kind) ? d.bowl.kind : 'dry' };
    if (Array.isArray(d.album)) s.album = ALBUM.map(a => a.id).filter(i => d.album.includes(i));
    if (Number.isFinite(d.saved)) away(s, now - d.saved);
    return s;
  }

  const Sim = { TOY, CUSHION, BOX, POST, SHELF, openShelf, CANS, CHURU, upset, IDS, GAUGES, ALBUM, BOWL_MAX, PLATE, newTally, emit, add, begin, walk, busy, offerMeal, endMeal, create, tick, weights, pick, decide, startle, putFood, pet, treat, away, serialize, restore, other };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
