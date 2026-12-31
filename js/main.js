/* 描画と操作。ゲームの判断はすべて sim.js 側にある。 */
(function () {
  'use strict';
  const KEY = 'latte-mocha-save';
  const $ = s => document.querySelector(s);
  const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.append(e); return e; };
  const stage = $('#stage'), actors = $('#actors'), fx = $('#fx'), cursor = $('#cursor');
  const rng = Math.random;

  const ICON = {
    hand: '<svg viewBox="0 0 48 48"><path d="M14 44C8 36 5 30 6 27c2-3 6 0 8 3V11c0-5 6-5 6 0V7c0-5 6-5 6 0v4c0-5 6-4 6 0v5c0-4 6-4 6 1v14c0 6-3 9-4 13Z" fill="#ffd9bd" stroke="#46291c" stroke-width="2.5" stroke-linejoin="round"/><path d="M20 11v12M26 11v12M32 16v8" stroke="#46291c" stroke-width="2"/></svg>',
    food: '<svg viewBox="0 0 48 48"><path d="M11 23C14 10 34 10 37 23Z" fill="#9b5b2c"/><g fill="#c98546"><circle cx="18" cy="19" r="3"/><circle cx="26" cy="16" r="3"/><circle cx="31" cy="21" r="3"/></g><path d="M5 23H43L38 39H10Z" fill="#a92f3b" stroke="#46291c" stroke-width="2.5" stroke-linejoin="round"/><path d="M19 31h10" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/></svg>',
    can: '<svg viewBox="0 0 48 48"><path d="M6 18V36Q24 48 42 36V18Z" fill="#e0b04a" stroke="#46291c" stroke-width="2.5"/><path d="M6 23Q24 35 42 23V32Q24 44 6 32Z" fill="#fffaf0"/><path d="M17 33q6-5 12 0-6 5-12 0l-4-3v6Z" fill="#d9705a"/><ellipse cx="24" cy="18" rx="18" ry="8" fill="#c9705a" stroke="#46291c" stroke-width="2.5"/><path d="M8 14Q18 2 34 5" fill="none" stroke="#b9b9b9" stroke-width="5" stroke-linecap="round"/></svg>',
    vac: '<svg viewBox="0 0 48 48"><path d="M40 4 20 36" stroke="#6f7a84" stroke-width="5" stroke-linecap="round"/><path d="M34 6h10" stroke="#46291c" stroke-width="5" stroke-linecap="round"/><rect x="21" y="14" width="13" height="20" rx="6" transform="rotate(32 27 24)" fill="#4b80a8" stroke="#46291c" stroke-width="2.5"/><path d="M6 44q0-9 9-9h12q5 0 5 9Z" fill="#a92f3b" stroke="#46291c" stroke-width="2.5" stroke-linejoin="round"/></svg>',
    wand: '<svg viewBox="0 0 48 48"><path d="M44 45 18 16" stroke="#8a5a33" stroke-width="4" stroke-linecap="round"/><path d="M20 19C6 20 0 8 6 3c8-4 18 3 14 16Z" fill="#7fa65a" stroke="#46291c" stroke-width="2"/><path d="M8 5l9 11M5 10l10 6M13 4l5 10" stroke="#d5e3a8" stroke-width="2"/></svg>',
    treat: '<svg viewBox="0 0 48 48"><g transform="rotate(-35 24 24)"><rect x="4" y="16" width="32" height="16" rx="3" fill="#e58a9a" stroke="#46291c" stroke-width="2.5"/><path d="M36 18l8 3v6l-8 3Z" fill="#fffaf0" stroke="#46291c" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 24q5-6 10 0-5 6-10 0l-3-3v6Z" fill="#fffaf0"/></g></svg>',
    brush: '<svg viewBox="0 0 48 48"><path d="M28 24 43 40" stroke="#8a5a33" stroke-width="7" stroke-linecap="round"/><path d="M8 26 26 8" stroke="#c9b38d" stroke-width="12" stroke-dasharray="2 2"/><rect x="5" y="14" width="30" height="13" rx="6" transform="rotate(-45 20 20)" fill="#b98352" stroke="#46291c" stroke-width="2.5"/></svg>',
  };
  const TOOLS = [['hand', 'なでる'], ['food', 'カリカリ'], ['can', '缶詰'], ['wand', 'ねこじゃらし'], ['treat', 'チュール'], ['brush', 'ブラシ'], ['vac', '掃除機']];
  const LABEL = { food: 'おなか', mood: 'ごきげん', energy: 'げんき', bond: 'なつき' };
  const DOING = { idle: 'ぼんやり', walk: 'いどう中', eat: 'もぐもぐ', relax: 'くつろぎ中', sleep: 'おやすみ中', play: 'じゃれあい', belly: 'へそ天', box: '箱のなか', yawn: 'ふわぁ…', grumpy: 'ふきげん', hide: 'かくれてる', beg: 'かまってほしい', demand: 'ごはん要求中', chase: 'むちゅう', punch: 'ねこパンチ', sniff: 'くんくん…', scratch: '爪とぎ中', toy: 'ねずみとあそび中', watch: '小鳥を見てる', wait: 'わくわく' };

  // ---- 保存 ----
  let saveOk = true;
  function read() { try { return localStorage.getItem(KEY); } catch (e) { saveOk = false; return null; } }
  function save() { if (saveOk) try { localStorage.setItem(KEY, JSON.stringify(Object.assign(JSON.parse(Sim.serialize(state, Date.now())), Day.pack(state), Quiz.pack(state), Talk.pack(state)))); } catch (e) { saveOk = false; } }
  function load(text) {
    let d = null;
    try { d = JSON.parse(text); } catch (e) { /* 壊れていたら最初から */ }
    return Talk.attach(Quiz.attach(Day.attach(Sim.restore(text, Date.now()), d && d.day, d && d.diary), d && d.quiz), d && d.talk);
  }
  const saved = read();
  let state = saved ? load(saved) : Talk.attach(Quiz.attach(Day.attach(Sim.create(Date.now()))));

  // ---- 部品 ----
  const CARTON_BACK = '<svg viewBox="0 0 200 100" preserveAspectRatio="none" width="100%" height="100%"><path d="M14 10H186V60H14Z" fill="#7d5630"/></svg>';
  const CARTON_FRONT = '<svg viewBox="0 0 200 110" preserveAspectRatio="none" width="100%" height="100%"><path d="M10 14 0 38 8 42 16 24ZM190 14l10 24-8 4-8-18Z" fill="#a87a48"/><path d="M12 14H188L182 108H18Z" fill="#c4955c"/><path d="M12 14H188L187 30H13Z" fill="#b38350"/><path d="M92 14h16v94H92Z" fill="#dcb988" opacity=".7"/></svg>';
  const STOOL = '<svg viewBox="0 0 220 140" preserveAspectRatio="none" width="100%" height="100%"><path d="M24 50V134M196 50V134" stroke="#6b4527" stroke-width="13" stroke-linecap="round"/><path d="M2 32V78Q110 122 218 78V32Z" fill="#a5787a"/><ellipse cx="110" cy="32" rx="108" ry="30" fill="#c39a99"/></svg>';
  const BOWL_W = 0.15; // 皿の幅(画面の高さに対して)
  const views = {};
  for (const id of Sim.IDS) {
    const root = el('div', 'cat', actors);
    root.dataset.cat = id;
    const shadow = el('div', 'shadow', root), stool = el('div', 'carton', root), canvas = el('canvas', 'sprite', root);
    stool.innerHTML = STOOL;
    views[id] = { root, stool, shadow, canvas, cat: new CatView(canvas, id, CATS[id], src), blink: 2, sink: 0, face: 1, look: [0, 0], glance: 0, zzz: 0, heart: 0, box: null, x: state.cats[id].x, y: state.cats[id].y };
  }
  const boxBack = el('div', 'carton', actors), boxFront = el('div', 'carton', actors);
  boxBack.innerHTML = CARTON_BACK; boxFront.innerHTML = CARTON_FRONT + `<img class="label" src="${src('box-label')}" alt="もかのす">`;
  // 画像は js/assets.js に埋め込まれている(file:// で開いても WebGL で使えるように)
  function asset(path) { return (window.ASSETS && window.ASSETS[path]) || path; }
  function src(n) { return asset(`assets/cats/${n}.webp`); }
  const lump = (x, y, c) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="3.6" fill="${c}" stroke="#6b3d18" stroke-width=".8"/>`;
  const HEAP = '<g class="dry"><ellipse cx="50" cy="17" rx="38" ry="9" fill="#8a5124"/>' + [[20, 15], [30, 11], [41, 8], [52, 6], [63, 9], [73, 12], [81, 16], [25, 19], [36, 15], [47, 12], [58, 13], [69, 17], [31, 21], [43, 19], [55, 19], [64, 22], [49, 23]].map(([x, y], i) => lump(x, y, i % 3 ? '#b9793c' : '#a2652c')).join('') +
    '<path class="churu" d="M20 14q7-7 14-1t14-5 15 3 15 4" stroke="#f3c9a0" stroke-width="6" stroke-linecap="round" fill="none"/></g><g class="can"><path d="M12 18Q16 4 34 5 48-3 64 5 84 4 88 18 50 32 12 18Z" fill="#c9705a"/><path d="M24 12q10-6 20-2M52 7q12-3 22 5M34 18q14 5 30-1" stroke="#e8a08a" stroke-width="3" stroke-linecap="round" fill="none"/></g>';
  const BOWL = (a, b) => '<svg viewBox="0 0 100 50"><ellipse cx="50" cy="43" rx="50" ry="9" fill="rgba(30,15,8,.35)"/><path d="M4 18H96L84 46H16Z" fill="' + a + '"/><ellipse cx="50" cy="18" rx="46" ry="11" fill="' + b + '"/><g class="kibble">' + HEAP + '</g><path d="M42 33h16" stroke="#fffaf0" stroke-width="6" stroke-linecap="round"/></svg>';
  // みんなの皿と、朝ごはんのときのそれぞれの皿(ラテ = 青、モカ = 赤)
  const DISH = { bowl: BOWL('#a92f3b', '#7d1f2a'), latte: BOWL('#4b80a8', '#335c7c'), mocha: BOWL('#a92f3b', '#7d1f2a') };
  const dishes = {};
  for (const k in DISH) { dishes[k] = el('div', 'bowl', actors); dishes[k].innerHTML = DISH[k]; }

  // 爪とぎ・ごはんの棚・掃除機・抜け毛
  const POST = '<svg viewBox="0 0 80 200" width="100%" height="100%"><path d="M30 6 70 0V190L30 198Z" fill="#a87a48"/><path d="M8 12 34 6V198L8 194Z" fill="#cfa76f"/>' + Array.from({ length: 22 }, (_, i) => `<path d="M8 ${20 + i * 8}q6-5 13 0t13-1" stroke="#9c7440" stroke-width="1.6" fill="none"/>`).join('') + '<path d="M12 60v36M18 54v46M24 62v34" stroke="#f0dcb4" stroke-width="2" stroke-linecap="round"/></svg>';
  const shelfSvg = open => `<svg viewBox="0 0 150 330" width="100%" height="100%"><rect x="4" y="4" width="142" height="318" rx="6" fill="#8a5a33" stroke="#5a3720" stroke-width="4"/><path d="M12 322v8M138 322v8" stroke="#5a3720" stroke-width="10"/>` +
    '<rect x="14" y="14" width="122" height="146" fill="#4a2c18"/><rect x="14" y="152" width="122" height="8" fill="#a9713f"/>' +
    '<path d="M24 74h38v78H24Z" fill="#d08132"/><path d="M24 74q19-12 38 0v14H24Z" fill="#a8602a"/><text x="43" y="118" font-size="13" font-weight="700" text-anchor="middle" fill="#fffaf0" font-family="sans-serif">カリ</text><text x="43" y="133" font-size="13" font-weight="700" text-anchor="middle" fill="#fffaf0" font-family="sans-serif">カリ</text>' +
    [[72, 126], [102, 126], [87, 100]].map(([x, y]) => `<rect x="${x}" y="${y}" width="28" height="26" rx="4" fill="#e0b04a" stroke="#8a6a20" stroke-width="1.5"/><path d="M${x + 7} ${y + 13}q6-5 12 0-6 5-12 0l-4-3v6Z" fill="#a92f3b"/>`).join('') +
    (open ? '<path d="M14 14-22 30V176L14 160Z" fill="#b98352" stroke="#5a3720" stroke-width="3"/>' : '<rect x="14" y="14" width="122" height="146" fill="#b98352" stroke="#5a3720" stroke-width="3"/><circle cx="124" cy="90" r="5" fill="#e0b04a"/><path d="M58 74q17-14 34 0-17 14-34 0l-10-8v16Z" fill="#8a5a33"/>') +
    (open ? [108, 116, 124].map((x, i) => `<path d="M${x} ${66 + i * 3}v32" stroke="${i % 2 ? '#f3a9b5' : '#d9546a'}" stroke-width="6" stroke-linecap="round"/>`).join('') + '<path d="M102 88h28v10h-28Z" fill="#fffaf0"/>' : '') +
    '<rect x="14" y="172" width="122" height="138" fill="#b98352" stroke="#5a3720" stroke-width="3"/><path d="M75 172V310" stroke="#5a3720" stroke-width="3"/><circle cx="66" cy="240" r="4" fill="#e0b04a"/><circle cx="84" cy="240" r="4" fill="#e0b04a"/></svg>';
  const VAC = '<svg viewBox="0 0 160 240" width="100%" height="100%"><path d="M52 206 126 8" stroke="#6f7a84" stroke-width="11" stroke-linecap="round"/><path d="M108 8h38" stroke="#46291c" stroke-width="12" stroke-linecap="round"/><rect x="66" y="78" width="44" height="82" rx="20" transform="rotate(20 88 118)" fill="#4b80a8" stroke="#46291c" stroke-width="4"/><circle cx="84" cy="128" r="9" fill="#fffaf0"/><path d="M4 234q0-30 30-30h42q26 0 26 30Z" fill="#a92f3b" stroke="#46291c" stroke-width="4"/><path d="M14 230h78" stroke="#46291c" stroke-width="6"/></svg>';
  const TUFT = '<svg viewBox="0 0 60 34" width="100%" height="100%"><path d="M6 24C0 12 16 4 24 10 30 0 50 4 50 14 62 18 54 32 42 29 30 36 12 34 6 24Z" fill="#ead9b8"/><path d="M12 22q8-12 18-6t18 2M18 27q10-6 24-2M22 12q8 2 10 8" stroke="#c9ad7c" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
  const post = el('div', 'carton', actors), shelf = el('button', 'shelf', stage), vac = el('div', 'carton', actors), tufts = [], cushion = el('div', 'carton', actors), toyMouse = el('div', 'carton', actors);
  const CUSHION = '<svg viewBox="0 0 300 100" width="100%" height="100%"><path d="M12 58Q4 30 60 22 150 6 240 22 296 30 288 58 290 86 236 90 150 100 64 90 10 86 12 58Z" fill="#7f9bb8" stroke="#4d6480" stroke-width="4"/><path d="M40 52Q60 34 150 32T260 52Q240 72 150 74T40 52Z" fill="#dfe8ef"/><path d="M70 82q-4-4-10-8M150 88v-9M230 82q4-4 10-8" stroke="#4d6480" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
  const MOUSE = '<svg viewBox="0 0 110 60" width="100%" height="100%"><path d="M22 44Q4 50 6 32T-2 14" transform="translate(6 0)" stroke="#d98a94" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M20 50Q16 18 52 14 84 14 104 42 104 52 92 52H26Z" fill="#9aa3ab" stroke="#5c656d" stroke-width="3"/><circle cx="66" cy="16" r="11" fill="#9aa3ab" stroke="#5c656d" stroke-width="3"/><circle cx="66" cy="16" r="5" fill="#eab3b9"/><circle cx="86" cy="33" r="3.5" fill="#1d120b"/><circle cx="104" cy="44" r="4" fill="#d98a94"/></svg>';
  cushion.innerHTML = CUSHION; toyMouse.innerHTML = MOUSE;
  post.innerHTML = POST; vac.innerHTML = VAC;
  shelf.type = 'button'; shelf.setAttribute('aria-label', 'ごはんの棚を開ける'); shelf.title = 'ごはんの棚';
  actors.before(shelf);
  let shelfOpen = null;
  function drawShelf() { const o = state.shelf > 0; if (o !== shelfOpen) { shelfOpen = o; shelf.innerHTML = shelfSvg(o); } }
  shelf.onclick = () => { if (tool !== 'vac') Sim.openShelf(state, TRAITS); };

  const cards = {};
  for (const id of Sim.IDS) {
    const c = CATS[id], card = el('section', 'card', $('#hud'));
    card.title = c.note;
    card.innerHTML = `<img src="${src(id + '-face')}" alt="${c.name}の顔"><div><h1>${c.name} ${c.sex}<small></small></h1>` +
      Sim.GAUGES.map(g => `<div class="row ${g}"><span>${LABEL[g]}</span><div class="bar"><i></i></div></div>`).join('') + '</div>';
    cards[id] = { doing: card.querySelector('small'), rows: Sim.GAUGES.map(g => card.querySelector('.' + g)) };
  }

  // ---- 道具 ----
  let tool = 'hand';
  TOOLS.forEach(([id, name], i) => {
    const b = el('button', '', $('#tools'));
    b.type = 'button'; b.dataset.tool = id; b.title = `${name}(${i + 1}キー)`;
    b.innerHTML = ICON[id] + name + (id === 'can' || id === 'treat' ? '<span class="left"></span>' : '');
    b.onclick = () => setTool(id);
  });
  function setTool(id, quiet) {
    // ごはんを取りに行くと、棚を開ける音がする
    if (!quiet && (id === 'food' || id === 'can') && tool !== id && !(state.meal && state.meal.stage === 'eat')) Sim.openShelf(state, TRAITS);
    tool = id;
    document.querySelectorAll('#tools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === id));
    cursor.innerHTML = ICON[id];
  }
  addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = TOOLS[+e.key - 1];
    if (t) setTool(t[0]);
  });

  // ---- 座標 ----
  // スマホの縦画面では、部屋は画面の一部だけを使う。left, top はその位置
  let W = 1, H = 1, left = 0, top = 0;
  const resize = () => { const r = stage.getBoundingClientRect(); W = r.width; H = r.height; left = r.left; top = r.top; placeBox(); };
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(stage);
  const TAP = matchMedia('(pointer: coarse)').matches ? 'タップ' : 'クリック';
  const floorY = y => H * (0.68 + 0.17 * y);
  const depth = y => 0.86 + 0.2 * y;
  const toWorld = (px, py) => ({ x: px / W, y: Math.min(1, Math.max(0, (py / H - 0.68) / 0.17)) });

  // ---- ポインター ----
  const mouse = { x: 0, y: 0, in: false, moved: 0, last: 0, touch: false };
  /** 部屋の中の位置。指で隠れないよう、ねこじゃらしの穂先は指のすこし上にする。 */
  const spot = e => ({ x: e.clientX - left, y: e.clientY - top - (e.pointerType === 'touch' && tool === 'wand' ? 46 : 0), touch: e.pointerType === 'touch' });
  let startleWait = 0;
  stage.addEventListener('pointermove', e => {
    const now = performance.now(), p = spot(e), d = Math.hypot(p.x - mouse.x, p.y - mouse.y);
    const speed = mouse.in ? d / Math.max(8, now - mouse.last) / Math.max(600, H) * 1000 : 0; // 画面の高さ/秒
    Object.assign(mouse, p, { in: true, last: now });
    mouse.moved += d;
    // ラテのそばで急に動かすと驚く
    if (speed > 6 && now > startleWait) {
      startleWait = now + 6000;
      for (const id of Sim.IDS) if (Math.abs(p.x / W - state.cats[id].x) < 0.18 && state.cats[id].act !== 'chase') Sim.startle(state, TRAITS, 0.6, rng, id);
    }
  });
  for (const k of ['pointerleave', 'pointercancel']) stage.addEventListener(k, () => { mouse.in = false; });
  stage.addEventListener('pointerup', e => { if (e.pointerType === 'touch') mouse.in = false; }); // 指をはなしたら終わり
  stage.addEventListener('pointerdown', e => {
    if (!e.isPrimary) return;
    if (audio && soundOn && audio.state !== 'running') audio.resume(); // 電話などで止まった音を戻す
    Object.assign(mouse, spot(e), { in: true, last: performance.now() });
    const w = toWorld(mouse.x, mouse.y);
    if (shelf.contains(e.target) || (e.target.closest('#i-bell') && !hit())) return;
    if (tool === 'food' && !Sim.putFood(state, w.x, w.y, TRAITS, 'dry')) toast(state.meal ? 'いまは朝ごはんの最中です' : 'まだごはんが残っています');
    if (tool === 'can' && !Sim.putFood(state, w.x, w.y, TRAITS, 'can')) toast(state.cans <= 0 ? '缶詰がなくなりました。また明日' : state.meal ? 'いまは朝ごはんの最中です' : 'まだごはんが残っています');
    if (tool === 'treat') {
      const id = hit();
      if (state.churu <= 0) toast('チュールがなくなりました。また明日');
      else if (id) { if (Sim.treat(state, id, TRAITS) > 0) hearts(id, 3); } else toast('チュールは猫を' + TAP + 'してあげます');
    }
  });
  addEventListener('gesturestart', e => e.preventDefault()); // 2本指での拡大を止める(iPhone)
  function hit() {
    const order = [...Sim.IDS].sort((a, b) => state.cats[b].y - state.cats[a].y);
    return order.find(id => {
      const b = views[id].box;
      return b && mouse.x > b.l && mouse.x < b.r && mouse.y > b.t && mouse.y < b.b;
    });
  }

  // ---- 音(Web Audio で合成) ----
  let audio = null, purr = null, soundOn = false;
  $('#btn-sound').onclick = () => {
    soundOn = !soundOn;
    if (soundOn && !audio) initAudio();
    if (audio) soundOn ? audio.resume() : audio.suspend();
    $('#btn-sound').textContent = soundOn ? '音 オン' : '音 オフ';
    $('#btn-sound').setAttribute('aria-pressed', soundOn);
  };
  function initAudio() {
    audio = new AudioContext();
    const buf = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1;
    const n = audio.createBufferSource(), f = audio.createBiquadFilter(), am = audio.createGain(), lfo = audio.createOscillator(), depthG = audio.createGain();
    n.buffer = buf; n.loop = true; f.type = 'lowpass'; f.frequency.value = 190; am.gain.value = 0.5; lfo.frequency.value = 25; depthG.gain.value = 0.5;
    purr = audio.createGain(); purr.gain.value = 0;
    lfo.connect(depthG).connect(am.gain); n.connect(f).connect(am).connect(purr).connect(audio.destination);
    n.start(); lfo.start();
  }
  function tone(type, points, len, vol, q) { // points: [時刻, 周波数]
    if (!soundOn) return;
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain(), f = audio.createBiquadFilter();
    o.type = type; f.type = q ? 'bandpass' : 'lowpass'; f.Q.value = q || 0.7; f.frequency.value = q ? 1500 : 6000;
    points.forEach(([at, hz], i) => i ? o.frequency.linearRampToValueAtTime(hz, t + at) : o.frequency.setValueAtTime(hz, t));
    if (q) { f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(2200, t + len * 0.4); f.frequency.linearRampToValueAtTime(800, t + len); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.setValueAtTime(vol, t + len * 0.6); g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(f).connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
  }
  function noise(len, freq, vol) { // ざらっとした短い音(カリカリ、バリバリ)
    if (!soundOn) return;
    const t = audio.currentTime, n = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    if (!noise.buf) { noise.buf = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate); const d = noise.buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1; }
    n.buffer = noise.buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    n.connect(f).connect(g).connect(audio.destination); n.start(t, rng() * 0.2, len);
  }
  let motor = null;
  function runMotor(on) {
    if (!audio) return;
    if (!motor) {
      const o = audio.createOscillator(), o2 = audio.createOscillator(), f = audio.createBiquadFilter(); motor = audio.createGain(); motor.gain.value = 0;
      o.type = 'sawtooth'; o.frequency.value = 118; o2.type = 'sawtooth'; o2.frequency.value = 239; f.type = 'lowpass'; f.frequency.value = 900;
      o.connect(f); o2.connect(f); f.connect(motor).connect(audio.destination); o.start(); o2.start();
    }
    motor.gain.setTargetAtTime(on ? 0.07 : 0, audio.currentTime, 0.12);
  }
  const meow = id => { const v = CATS[id].voice * (0.95 + rng() * 0.1); tone('sawtooth', [[0, v], [0.2, v * 1.35], [0.6, v * 0.85]], 0.6, 0.25, 2); };

  // ---- 演出 ----
  function bubble(id, text, shot) {
    const b = views[id].box; if (!b) return;
    const v = views[id];
    if (v.bubble) v.bubble.remove();
    const e = v.bubble = el('div', 'bubble' + (shot ? ' shot' : ''), fx);
    if (shot) e.style.backgroundImage = `url(${src(id + '-close')})`; else e.textContent = text;
    const half = e.offsetWidth / 2 + 8;
    e.style.left = Math.min(W - half, Math.max(half, (b.l + b.r) / 2)) + 'px'; e.style.top = Math.max(top > 0 ? 44 : H < 500 ? 80 : 150, b.t) + 'px';
    e.onanimationend = () => e.remove();
  }
  function puff(id, text, cls) {
    const b = views[id].box; if (!b) return;
    const e = el('div', 'puff ' + (cls || ''), fx);
    e.textContent = text; e.style.left = b.l + (b.r - b.l) * (0.25 + rng() * 0.5) + 'px'; e.style.top = b.t + 20 + 'px';
    e.style.setProperty('--dx', (rng() * 60 - 30) + 'px');
    e.onanimationend = () => e.remove();
  }
  /** 小さな文字や粒を、(x, y) からはじけさせる。 */
  function spark(x, y, cls, text, dx, dy) {
    const e = el('div', cls, fx);
    e.textContent = text || ''; e.style.left = x + 'px'; e.style.top = y + 'px';
    e.style.setProperty('--dx', dx + 'px'); e.style.setProperty('--dy', dy + 'px');
    e.onanimationend = () => e.remove();
  }
  /** 食べている・爪をといでいる様子を、音と文字と粒で見せる。 */
  function action(id, dt) {
    const c = state.cats[id], v = views[id];
    if (c.act === 'eat') {
      const d = c.dish ? state.meal && state.meal.plates && state.meal.plates[c.dish] : state.bowl;
      if (!d) return;
      const x = d.x * W, y = floorY(d.y) - H * 0.05;
      if ((v.crumb = (v.crumb || 0) - dt) <= 0) { v.crumb = 0.16; spark(x + (rng() - 0.5) * H * 0.07, y, 'crumb ' + d.kind, '', (rng() - 0.5) * H * 0.13, -H * (0.02 + rng() * 0.05)); }
      if ((v.crunch = (v.crunch === undefined ? 0.3 : v.crunch) - dt) <= 0) {
        v.crunch = d.kind === 'can' ? 0.75 : 1;
        spark(x + (id === 'latte' ? -1 : 1) * H * 0.13, y - H * 0.21, 'onoma', d.kind === 'can' ? 'はぐはぐ' : d.kind === 'churu' && rng() < 0.5 ? 'うまうま' : 'カリカリ', 0, -H * 0.05);
        noise(0.07, d.kind === 'can' ? 600 : 2600, 0.5); setTimeout(noise, 170, 0.06, d.kind === 'can' ? 500 : 3100, 0.4);
      }
    } else if (c.act === 'scratch') {
      if ((v.crunch = (v.crunch || 0) - dt) <= 0) {
        v.crunch = 0.55;
        const x = Sim.POST.x * W, y = floorY(Sim.POST.y);
        spark(x + H * 0.02, y - H * (0.3 + rng() * 0.04), 'onoma', 'バリバリ', H * 0.03, -H * 0.05);
        for (let i = 0; i < 3; i++) spark(x - H * 0.03, y - H * 0.2, 'crumb scrap', '', -H * rng() * 0.08, H * 0.03);
        noise(0.25, 1500, 0.6);
      }
    } else v.crunch = 0.3;
  }
  const hearts = (id, n) => { for (let i = 0; i < n; i++) setTimeout(puff, i * 160, id, '♥'); };
  let toastTimer;
  function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200); }

  let cuddled = false;
  const chime = (a, b) => { tone('triangle', [[0, a]], 0.35, 0.18); setTimeout(() => tone('triangle', [[0, b]], 0.5, 0.18), 180); };
  function handle(ev) {
    switch (ev.type) {
      case 'meal': chime(660, 880); break;
      case 'nocan': bubble(ev.cat, ev.text); want('nocan', 0.7, 6); break;
      case 'refuse': bubble(ev.cat, ev.text); want('refuse', 0.7, 6); break;
      case 'giveup': bubble(ev.cat, ev.text); want('giveup', 3.5, 5); if (!state.meal) toast('モカがあきらめて、カリカリを食べます'); break;
      case 'shelf': noise(0.3, 700, 0.5); want('shelf', 1.8, 4); break;
      case 'vacflee': bubble(ev.cat, ev.text); want('vac', 0.35, 8); break;
      case 'suck': noise(0.15, 900, 0.5); break;
      case 'scratch': want('scratch', 1.2, 6); break;
      case 'dust': chime(600, 700); break;
      case 'dustend':
        toast(ev.done ? 'ぴかぴかになりました！' : '抜け毛がすこし残ってしまいました');
        if (ev.done) { chime(784, 1047); hearts('mocha', 3); }
        break;
      case 'steal': bubble(ev.cat, ev.text); want('steal', 2.6, 7); break;
      case 'mealend': {
        const r = ev.result, parts = Math.floor(ev.share * 10);
        if (ev.wet === false) { toast(ev.gaveUp ? '根くらべに勝ちました。モカもカリカリを食べました' : 'モカはカリカリを食べませんでした…'); chime(784, 1047); break; }
        toast(r === 'missed' ? 'モカがあきれています…' : r === 'perfect' ? 'お皿を守りきった！ ラテは全部食べました' : r === 'ok' ? `お皿を守れた！ ラテは${parts}割食べました` : 'モカに食べられてしまった…');
        if (r === 'ok' || r === 'perfect') { hearts('latte', 4); chime(784, 1047); }
        break;
      }
      case 'jealous': chime(700, 600); want('jealous', 3, 8); break;
      case 'jealousend':
        toast(ev.result === 'both' ? '両手に猫！ 2匹ともごきげんです' : ev.result === 'ok' ? 'ラテのごきげんが直りました' : 'ラテがすねてしまいました…');
        if (ev.result !== 'sulk') { hearts('latte', 4); chime(784, 1047); }
        if (ev.result === 'both') hearts('mocha', 4);
        break;
      case 'bird': [0, 160, 320].forEach(d => setTimeout(() => tone('sine', [[0, 2600], [0.06, 3400], [0.1, 2900]], 0.12, 0.08), d)); break;
      case 'watch': bubble(ev.cat, ev.text); want('watch', 1.5, 6); break;
      case 'toy': noise(0.05, 2000, 0.2); want('toy', 0.3, 4); break;
      case 'punch': want('punch', 0.15, 5); break;
      case 'dayend': endDay(ev.page); break;
      case 'say': bubble(ev.cat, ev.text); break;
      case 'meow': bubble(ev.cat, ev.text); meow(ev.cat); break;
      case 'startle': bubble(ev.cat, ev.text); if (ev.cat === 'latte') want('startle', 2.4, 5); break;
      case 'noise': toast(ev.text); tone('sine', [[0, 660]], 0.5, 0.2); setTimeout(() => tone('sine', [[0, 520]], 0.7, 0.2), 450); break;
      case 'cuddle': want('cuddle', 1.2, 9); hearts('latte', 3); hearts('mocha', 3); if (!cuddled) { cuddled = true; toast('ラテとモカがくっついて寝ています'); } break;
      case 'album': toast('アルバムに写真が増えました: ' + Sim.ALBUM.find(a => a.id === ev.id).title); drawAlbum(); break;
    }
  }

  // ---- アルバム ----
  function drawAlbum() {
    $('#album-count').textContent = `${state.album.length}/${Sim.ALBUM.length}`;
    const box = $('#photos'); box.textContent = '';
    for (const a of Sim.ALBUM) {
      const got = state.album.includes(a.id), b = el('button', '', box);
      b.type = 'button'; b.disabled = !got;
      if (got) { const i = el('img', '', b); i.src = asset(`assets/album/${a.id}.webp`); i.alt = ''; } else el('span', 'locked', b).textContent = '？';
      b.append(got ? a.title : a.together ? '2匹がくっついて寝ると…' : `${CATS[a.cat].name}のなつき ${a.bond}`);
      b.onclick = () => { $('#photo img').src = asset(`assets/album/${a.id}.webp`); $('#photo img').alt = a.title; $('#photo p').textContent = a.title; $('#photo').showModal(); };
    }
  }
  $('#btn-album').onclick = () => { drawAlbum(); $('#album').showModal(); };
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  $('#btn-reset').onclick = () => {
    if (!confirm('なつき度とアルバム、絵日記、2匹との会話を消して、はじめからやりなおしますか？')) return;
    state = Talk.attach(Quiz.attach(Day.attach(Sim.create(Date.now())))); dropShots(0); best = null; save(); drawAlbum(); $('#album').close();
  };

  // ---- 絵日記の写真(事件が起きた瞬間の画面を写す) ----
  const SHOT = 'latte-mocha-shot-';
  let best = null, wish = null, room = null, usual = false;
  /** wait 秒後に1枚撮る。もっと良い場面が撮れていれば何もしない。前の日と同じ種類は控えめにする。 */
  function want(kind, wait, score) {
    const last = state.diary[state.diary.length - 1];
    score += rng() * 3 - (last && last.kind === kind ? 5 : 0);
    if ((best && best.score >= score) || (wish && wish.score >= score)) return;
    wish = { kind, score, wait };
  }
  const svgImage = text => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(text); return i; };
  const still = (text, w, h) => svgImage(text.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" `).replace(/ width="100%" height="100%"/, '').replace('<svg ', `<svg width="${w}" height="${h}" `));
  const STILL = { back: still(CARTON_BACK, 400, 200), front: still(CARTON_FRONT, 400, 220), stool: still(STOOL, 440, 280) };
  const HIDE = { dry: ['can', 'churu'], churu: ['can'], can: ['dry'] };
  for (const k in DISH) for (const f in HIDE) STILL[k + f] = still(HIDE[f].reduce((t, c) => t.replace(`class="${c}"`, 'display="none"'), DISH[k]), 240, 120);
  Object.assign(STILL, { post: still(POST, 160, 400), shelf: still(shelfSvg(false), 300, 660), open: still(shelfSvg(true), 300, 660), vac: still(VAC, 320, 480), tuft: still(TUFT, 120, 68), cushion: still(CUSHION, 450, 150), mouse: still(MOUSE, 220, 120) });
  /** 部屋の絵を画像にする。CSS で変わる空の色は、いまの値を書き込んでおく。 */
  function paintRoom(done) {
    const from = $('#room'), to = from.cloneNode(true), a = from.querySelectorAll('stop,#sun,#stars,#dark'), b = to.querySelectorAll('stop,#sun,#stars,#dark');
    a.forEach((e, i) => { const c = getComputedStyle(e); for (const p of ['stop-color', 'fill', 'opacity']) b[i].style.setProperty(p, c.getPropertyValue(p)); });
    to.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); to.setAttribute('width', W); to.setAttribute('height', H);
    const i = svgImage(new XMLSerializer().serializeToString(to));
    i.decode().then(() => done(i), () => done(null));
  }
  function shoot(back) {
    const w = 640, h = 400, cw = Math.min(W, H * 1.3), ch = cw * h / w, k = w / cw, a = state.cats.latte, b = state.cats.mocha;
    const left = Math.min(W - cw, Math.max(0, (a.x + b.x) / 2 * W - cw / 2)), top = Math.min(H - ch, H * 0.95 - ch);
    const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = w; cv.height = h;
    g.setTransform(k, 0, 0, k, -left * k, -top * k);
    g.fillStyle = '#e9dfcf'; g.fillRect(left, top, cw, ch);
    if (back) g.drawImage(back, 0, 0, W, H);
    const bk = depth(Sim.BOX.y), bw = H * 0.36 * bk, bx = Sim.BOX.x * W, by = floorY(Sim.BOX.y) + H * 0.012, label = boxFront.querySelector('img');
    const at = e => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight];
    g.drawImage(STILL[state.shelf > 0 ? 'open' : 'shelf'], ...at(shelf));
    const list = [[9, () => g.drawImage(STILL.post, ...at(post))], [10, () => g.drawImage(STILL.back, bx - bw * 0.48, by - bw * 0.56, bw * 0.96, bw * 0.3)],
      [12, () => { g.drawImage(STILL.front, bx - bw / 2, by - bw * 0.53, bw, bw * 0.55); g.drawImage(label, bx - bw * 0.38, by - bw * 0.32, bw * 0.76, bw * 0.76 * label.naturalHeight / label.naturalWidth); }]];
    for (const id of Sim.IDS) {
      const v = views[id], c = state.cats[id], s = depth(c.y), px = e => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight];
      list.push([+v.root.style.zIndex, () => {
        g.save(); g.translate(c.x * W, floorY(c.y)); g.scale(s, s);
        if (v.shadow.style.display !== 'none') { const [x, y, sw, sh] = px(v.shadow); g.fillStyle = 'rgba(30,15,8,.28)'; g.beginPath(); g.ellipse(x + sw / 2, y + sh / 2, sw * 0.42, sh * 0.4, 0, 0, 7); g.fill(); }
        if (v.stool.style.display !== 'none') g.drawImage(STILL.stool, ...px(v.stool));
        g.drawImage(v.canvas, ...px(v.canvas));
        g.restore();
      }]);
    }
    for (const [k2, d] of plates()) {
      const s = depth(d.y), dw = H * BOWL_W * s;
      list.push([Math.round(d.y * 1000) + 22, () => g.drawImage(STILL[k2 + d.kind], d.x * W - dw / 2, floorY(d.y) + H * 0.012 - dw / 2, dw, dw / 2)]);
    }
    for (const f of state.fur) { const fw = H * 0.05 * depth(f.y); list.push([14, () => g.drawImage(STILL.tuft, f.x * W - fw / 2, floorY(f.y) - fw * 0.28, fw, fw * 0.56)]); }
    if (cushion.style.display !== 'none') list.push([13, () => g.drawImage(STILL.cushion, ...at(cushion))]);
    if (toyMouse.style.display !== 'none') list.push([+toyMouse.style.zIndex, () => g.drawImage(STILL.mouse, ...at(toyMouse))]);
    if (vac.style.display !== 'none') list.push([+vac.style.zIndex, () => g.drawImage(STILL.vac, ...at(vac))]);
    list.sort((p, q) => p[0] - q[0]).forEach(p => p[1]());
    return cv.toDataURL('image/jpeg', 0.75);
  }
  /** 描いた直後(同じフレームの中)に呼ぶ。WebGL の絵はフレームをまたぐと消えるため。 */
  function camera(dt) {
    if (!usual && state.day.t > 140 && !state.day.over) { usual = true; want('usual', 0, 0); }
    if (room) {
      try { best = { kind: room.kind, score: room.score, url: shoot(room.image) }; } catch (e) { /* 写せなくても日記は書ける */ }
      room = null;
    } else if (wish && (wish.wait -= dt) <= 0) {
      const w = wish; wish = null;
      paintRoom(image => { room = { kind: w.kind, score: w.score, image }; });
    }
  }
  function shotKeys() { const r = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(SHOT)) r.push(k); } return r.sort((a, b) => a.slice(SHOT.length) - b.slice(SHOT.length)); }
  function dropShots(keep) { try { const k = shotKeys(); k.slice(0, Math.max(0, k.length - keep)).forEach(x => localStorage.removeItem(x)); } catch (e) { /* 保存できない環境 */ } }
  const recent = {}; // 保存できない環境でも、今回の分は見られるように
  function keepShot(n, url) {
    recent[n] = url;
    dropShots(39);
    try { localStorage.setItem(SHOT + n, url); } catch (e) { dropShots(10); try { localStorage.setItem(SHOT + n, url); } catch (e2) { /* あきらめる */ } }
  }
  function shotOf(n) { if (recent[n]) return recent[n]; try { return localStorage.getItem(SHOT + n); } catch (e) { return null; } }

  // ---- 絵日記 ----
  let leaf = 0;
  function endDay(page) {
    if (best) { page.kind = best.kind; keepShot(page.n, best.url); }
    best = wish = room = null; usual = false;
    save();
    openDiary();
  }
  function openDiary() { leaf = state.diary.length - 1; drawLeaf(); if (!$('#diary').open) $('#diary').showModal(); }
  function drawLeaf() {
    const p = state.diary[leaf], q = s => $('#diary ' + s), last = leaf === state.diary.length - 1;
    q('.page').classList.toggle('blank', !p);
    q('.hanamaru').style.display = p && p.latte === 5 && p.mocha === 5 ? '' : 'none';
    q('.date').textContent = p ? `${p.n}日目` : '';
    const pic = q('.picture'), url = p && shotOf(p.n); pic.textContent = '';
    if (url) { const i = el('img', '', pic); i.src = url; i.alt = 'この日の絵'; }
    else if (p) for (const id of Sim.IDS) { const i = el('img', 'face', pic); i.src = src(id + '-face'); i.alt = CATS[id].name; }
    const lines = q('.lines'); lines.textContent = '';
    for (const t of p ? p.lines : ['まだ何も書かれていません。一日がおわると、その日の出来事が絵日記になります。']) el('p', '', lines).textContent = t;
    const voices = q('.voices'); voices.textContent = '';
    if (p) for (const id of Sim.IDS) {
      const v = el('div', 'voice', voices), i = el('img', '', v), d = el('div', '', v);
      i.src = src(id + '-face'); i.alt = CATS[id].name;
      const h = el('div', 'full', d); h.textContent = '♥'.repeat(p[id]) + '♡'.repeat(5 - p[id]); h.setAttribute('aria-label', `${CATS[id].name}の満足度 5のうち${p[id]}`);
      el('div', '', d).textContent = `「${p.says[id]}」`;
    }
    $('#day-prev').disabled = leaf <= 0; $('#day-later').disabled = last || !p;
    $('#day-next').textContent = state.day.over ? 'つぎの日へ' : 'とじる';
  }
  $('#btn-diary').onclick = openDiary;
  $('#day-prev').onclick = () => { leaf--; drawLeaf(); };
  $('#day-later').onclick = () => { leaf++; drawLeaf(); };
  $('#day-next').onclick = () => $('#diary').close();
  $('#diary').addEventListener('close', () => { // Esc で閉じても次の日へ進む
    if (!state.day.over) return;
    const gift = state.day.gift;
    Day.next(state); save(); daylight();
    toast(`${state.day.n}日目の朝です。` + (gift && gift.churu ? `クイズのごほうび: チュール+${gift.churu}${gift.cans ? '、缶詰+1' : ''}` : 'おはよう！'));
  });

  // ---- ねこクイズ ----
  const MARK = { mouse: MOUSE, cushion: CUSHION, rug: '<svg viewBox="0 0 100 60"><ellipse cx="50" cy="30" rx="46" ry="22" fill="#e3a9b2"/><ellipse cx="50" cy="30" rx="38" ry="16" fill="#efc6cb" stroke="#fffaf0" stroke-width="3"/><circle cx="36" cy="28" r="5" fill="#d9808f"/><circle cx="62" cy="33" r="5" fill="#fff3f3"/></svg>' };
  const cut = (id, box) => `<svg viewBox="${box}">${$('#i-' + id).innerHTML.replace(/ id="bird" display="none"/, '')}</svg>`;
  MARK.bird = cut('bird', '20 118 110 106'); MARK.curtain = cut('curtain', '-60 -40 420 300'); MARK.trophy = cut('trophy', '-10 -16 80 96'); MARK.bell = cut('bell', '-6 -6 74 84');
  const CHEER = { yes: [['latte', 'すごいにゃ！ ぼくの こと、よく しってるにゃ！'], ['latte', 'せいかいだにゃ！ なでて いいにゃ！'], ['mocha', 'すごいの。ごはん ふえるの？'], ['mocha', 'せいかいなの。チュール かくほなの。']],
    no: [['latte', 'だいじょうぶにゃ。つぎ がんばるにゃ！'], ['mocha', 'んー… もっと べんきょうなの。']] };
  let asked = null; // 答えたあとの結果。つぎへ進むと消える
  function drawQuiz() {
    const t = state.quiz.today, playing = asked || Quiz.isOpen(state), total = state.quiz.total;
    $('#quiz-rank').textContent = `${Quiz.rank(total)}・せいかい ${total}`;
    $('#quiz-play').hidden = !playing; $('#quiz-home').hidden = !!playing;
    if (!playing) return drawItems();
    const at = asked ? t.at - 1 : t.at, q = t.list[at], pic = $('#quiz-pic');
    $('#quiz-no').textContent = `今日の${at + 1}問め / ${Quiz.PER_DAY}`;
    $('#quiz-q').textContent = q.q;
    pic.hidden = !q.pic;
    if (q.pic && !asked) {
      const [name, x, y, w] = q.pic, g = pic.getContext('2d'), i = new Image();
      g.fillStyle = '#6f7a84'; g.fillRect(0, 0, 300, 300);
      i.onload = () => g.drawImage(i, x, y, w, w, 0, 0, 300, 300); i.src = src(name);
    }
    const box = $('#quiz-a'); box.textContent = '';
    q.a.forEach((text, i) => {
      const b = el('button', asked ? (i === asked.right ? 'yes' : i === asked.pick ? 'no' : 'rest') : '', box);
      b.type = 'button'; b.disabled = !!asked;
      el('i', '', b).textContent = asked && i === asked.right ? '○' : asked && i === asked.pick ? '×' : i + 1; b.append(text);
      b.onclick = () => reply(i);
    });
    const why = $('#quiz-why'), next = $('#quiz-next'); next.style.visibility = asked ? '' : 'hidden';
    why.querySelector('b').textContent = asked ? (asked.ok ? 'せいかい！' : 'ざんねん！') : ''; why.classList.toggle('miss', !!asked && !asked.ok);
    why.querySelector('p').textContent = asked ? q.why : '';
    why.querySelectorAll('.voice').forEach(v => v.remove());
    for (const [who, line] of asked ? [asked.voice] : at === 0 ? [['latte', 'ぼくの クイズも でるにゃ！'], ['mocha', 'ぜんもん せいかいなら カンヅメも つくの。あたしは チュールが いいの。']] : [['latte', 'どれにゃ、どれにゃ？'], ['mocha', 'これは かんたんなの。']]) {
      const v = el('div', 'voice', why), face = el('img', '', v); face.src = src(who + '-face'); face.alt = CATS[who].name; el('div', '', v).textContent = `「${line}」`;
    }
    if (asked) { next.textContent = asked.done ? 'けっかを見る' : 'つぎへ'; next.focus(); } else $('#quiz-q').focus();
  }
  function reply(i) {
    if (asked) return;
    const r = Quiz.answer(state, i); if (!r) return;
    const c = CHEER[r.ok ? 'yes' : 'no'];
    asked = Object.assign(r, { pick: i, voice: c[Math.floor(rng() * c.length)] });
    if (r.got) fresh.push(r.got);
    if (r.ok) chime(784, 1047); else tone('sine', [[0, 330], [0.2, 260]], 0.35, 0.15);
    save(); drawQuiz();
  }
  let fresh = []; // いま手に入れたばかりのアイテム
  function drawItems() {
    const t = state.quiz.today, n = Quiz.nextItem(state), got = Quiz.owned(state);
    $('#quiz-msg').textContent = `今日は${Quiz.PER_DAY}問中 ${t.right}問せいかい！ ` + (t.right ? `あしたの朝、チュール+${t.right}${t.right === Quiz.PER_DAY ? 'と缶詰+1' : ''}が届きます。` : 'また明日ちょうせんしよう。') +
      (fresh.length ? `「${fresh.map(i => i.name).join('」と「')}」を手に入れました！` : n ? `あと${n.need - state.quiz.total}問せいかいで「${n.name}」。` : 'アイテムはぜんぶそろいました！');
    const box = $('#items'); box.textContent = '';
    for (const it of Quiz.ITEMS) {
      const have = got.includes(it), on = state.items.includes(it.id), b = el('button', have ? (on ? 'on' : '') : 'lock', box);
      b.type = 'button'; b.disabled = !have; if (fresh.includes(it)) b.classList.add('new');
      if (have) b.setAttribute('aria-pressed', on);
      el('div', 'mark', b).innerHTML = MARK[it.id];
      el('b', '', b).textContent = have ? it.name : '？？？';
      el('small', '', b).textContent = have ? it.note : `せいかい ${it.need}問で`;
      if (have) el('span', '', b).textContent = on ? '出している' : 'しまっている';
      b.onclick = () => { Quiz.toggle(state, it.id); save(); drawItems(); };
    }
  }
  $('#btn-quiz').onclick = () => { asked = null; fresh = []; Quiz.start(state, rng); save(); $('#quiz').showModal(); drawQuiz(); };
  $('#quiz-next').onclick = () => { asked = null; drawQuiz(); };
  addEventListener('keydown', e => { const b = $('#quiz-a').children[+e.key - 1]; if (b && $('#quiz').open && !asked && !$('#quiz-play').hidden) b.click(); });

  // ---- おはなしの鈴: 出している間だけ、2匹とLLMで話せる ----
  const PASS = 'latte-mocha-pass', talkBox = $('#talk'), talkText = $('#talk-text');
  const talkServer = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:8787' : Talk.SERVER; // 手元では wrangler dev につなぐ
  const HELLO = [{ who: 'latte', text: 'おはなし できるの？ やったー！ きょうの こと、きかせて！' }, { who: 'mocha', text: 'いそがなくて いいよ。のんびり はなそう。' }];
  const TROUBLE = { 401: 'あいことばが ちがうみたい。もう一度入れてください', 429: '今日はもう、話しつかれちゃった。また明日 話そうね', 503: '2匹とも、いま ぼんやりしています。すこし待って、もう一度「話す」を押してください', net: '声が届きませんでした。電波をたしかめて、もう一度「話す」を押してください', other: 'うまく聞きとれませんでした。もう一度「話す」を押してください' };
  let pass = '', waiting = null; // waiting = 返事を待っている、こちらの発言
  try { pass = localStorage.getItem(PASS) || ''; } catch (e) { /* 保存できない環境 */ }
  function setPass(v) { pass = v; try { if (v) localStorage.setItem(PASS, v); else localStorage.removeItem(PASS); } catch (e) { /* 今回だけ覚えておく */ } }
  async function callTalk(body) {
    const r = await fetch(talkServer + '/talk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ pass }, body)), signal: AbortSignal.timeout(60e3) });
    if (!r.ok) throw Object.assign(new Error('talk'), { status: r.status });
    return r.json();
  }
  function drawTalk() {
    const t = state.talk, box = $('#talk-list'), needPass = !pass; box.textContent = '';
    const add = (who, text, cls) => {
      const row = el('div', (who === 'you' ? 'me' : 'voice') + (cls ? ' ' + cls : ''), box);
      if (who !== 'you') { const i = el('img', '', row); i.src = src(who + '-face'); i.alt = CATS[who].name; }
      el('div', 'say', row).textContent = text;
    };
    for (const x of t.turns.length || waiting ? t.turns : HELLO) add(x.who, x.text);
    if (waiting) { add('you', waiting); for (const id of t.to === 'both' ? Sim.IDS : [t.to]) add(id, '…', 'think'); }
    if (waiting ? Talk.hard(waiting) : t.turns.slice(-7).some(x => x.who === 'you' && Talk.hard(x.text))) {
      const p = el('p', 'help', box), a = el('a', '');
      a.href = 'tel:' + Talk.HELP.tel; a.textContent = `${Talk.HELP.name} ${Talk.HELP.tel}`;
      p.append('ひとりで抱えなくて大丈夫です。身近な人か、', a, '(無料・24時間)に話してみてください。今あぶないと感じるときは、119へ。');
    }
    box.scrollTop = box.scrollHeight;
    $('#talk-pass').hidden = !needPass; $('#talk-form').hidden = needPass;
    document.querySelectorAll('#talk-to [data-to]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.to === t.to); b.disabled = !!waiting; });
    $('#talk-clear').disabled = !!waiting || !(t.turns.length || t.memo);
    $('#talk-send').disabled = talkText.readOnly = !!waiting;
  }
  const talkNote = text => { $('#talk-note').textContent = text; };
  function openTalk() {
    if (!state.items.includes('bell') || document.querySelector('dialog[open]')) return;
    talkNote(talkServer ? '' : '2匹と話すためのサーバーが、まだ用意されていません');
    chime(1047, 1319); talkBox.showModal(); drawTalk(); fitTalk();
  }
  async function sendTalk() {
    const text = Talk.cut(talkText.value, Talk.TEXT), talk = state.talk;
    if (!text || waiting || !talkServer) return;
    waiting = text; talkText.value = ''; talkNote(''); drawTalk();
    try {
      const items = Quiz.ITEMS.filter(i => state.items.includes(i.id)).map(i => i.name);
      const r = await callTalk({ to: talk.to, memo: talk.memo, turns: [...talk.turns, { who: 'you', text }].slice(-Talk.SEND), facts: Talk.facts(state, Day.phase(state.day.t), DOING, items) });
      Talk.keep(talk, text, r.replies); save();
      if (soundOn && r.replies[0]) meow(r.replies[0].who);
      foldTalk(talk);
    } catch (e) {
      talkText.value = text; // 打った文は消さない
      if (e.status === 401) setPass('');
      talkNote(TROUBLE[e.status] || (e.status ? TROUBLE.other : TROUBLE.net));
    }
    waiting = null; drawTalk();
    if (!pass) $('#talk-key').focus(); else if (!matchMedia('(pointer: coarse)').matches) talkText.focus();
  }
  /** 長くなった会話を、裏でおぼえ書きにまとめる。失敗しても会話は残り、次の返事のあとにまた試す。 */
  let folding = false;
  async function foldTalk(talk) {
    const turns = Talk.old(talk); if (!turns || folding) return;
    folding = true;
    try { const r = await callTalk({ fold: true, memo: talk.memo, turns }); if (Talk.fold(talk, turns, r.memo)) save(); } catch (e) { /* また今度 */ }
    folding = false;
  }
  /** スマホのキーボードが出ている間は、見えている範囲に収める(iPhoneでは画面の高さが変わらないため)。 */
  function fitTalk() {
    const v = window.visualViewport; if (!v || !talkBox.open) return;
    const typing = innerHeight - v.height > 120 && v.scale < 1.05;
    talkBox.classList.toggle('typing', typing);
    talkBox.style.setProperty('--top', v.offsetTop + 'px'); talkBox.style.setProperty('--high', v.height + 'px');
    if (typing) $('#talk-list').scrollTop = $('#talk-list').scrollHeight;
  }
  if (window.visualViewport) for (const k of ['resize', 'scroll']) window.visualViewport.addEventListener(k, fitTalk);
  $('#btn-talk').onclick = openTalk;
  $('#i-bell').addEventListener('click', () => { if (tool !== 'vac' && !hit()) openTalk(); });
  $('#talk-form').onsubmit = e => { e.preventDefault(); sendTalk(); };
  $('#talk-pass').onsubmit = e => { e.preventDefault(); const v = $('#talk-key').value.trim(); if (!v) return; setPass(v); $('#talk-key').value = ''; talkNote(''); drawTalk(); talkText.focus(); };
  talkText.addEventListener('keydown', e => { // 変換を決めるEnterでは送らない。スマホのEnterは改行
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229 || matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault(); sendTalk();
  });
  document.querySelectorAll('#talk-to [data-to]').forEach(b => { b.onclick = () => { state.talk.to = b.dataset.to; save(); drawTalk(); }; });
  $('#talk-clear').onclick = () => { if (confirm('2匹との会話を消しますか？ 話したことを、2匹は忘れてしまいます。')) { Talk.attach(state, { to: state.talk.to }); save(); talkNote(''); drawTalk(); } };

  // ---- 一日の時計と、いま起きている事件 ----
  $('#pace').title = '時間の進む速さ(事件の間は1倍に戻ります)';
  $('#pace').onclick = () => {
    state.pace = Day.PACES[(Day.PACES.indexOf(state.pace) + 1) % Day.PACES.length];
    toast(`時間の速さ: ${{ 1: 'ゆっくり', 2: 'ふつう', 3: 'はやい' }[state.pace]}(${state.pace}倍)`); save(); today();
  };
  let phase = '';
  function today() {
    const d = state.day, p = Day.phase(d.t);
    $('#clock b').textContent = `${d.n}日目 ${p}`;
    const busy = Day.flowing(state) !== state.pace;
    $('#pace').textContent = `${busy ? '▶' : '▶'.repeat(state.pace)} ${busy ? 1 : state.pace}倍`;
    $('#clock span').style.width = Math.min(100, d.t / Day.LENGTH * 100) + '%';
    if (phase && p !== phase && d.t > 1) toast({ 昼: 'お昼になりました', 夜: Quiz.isOpen(state) ? '夜になりました。「ねこクイズ」の時間です' : '夜になりました' }[p] || '');
    if (p !== phase) { phase = p; daylight(); }
    daylight();
    $('#btn-quiz .dot').hidden = !Quiz.isOpen(state); $('#btn-quiz').classList.toggle('call', p === '夜' && Quiz.isOpen(state));
    const box = $('#mission'), m = state.meal, j = d.jealous, cl = d.clean, mo = state.cats.mocha, stubborn = !m && mo.hold > 0;
    box.hidden = !m && !j && !cl && !stubborn;
    for (const k of ['food', 'can']) $(`#tools [data-tool=${k}]`).classList.toggle('call', !!m && m.stage === 'offer' && (k === 'food' || state.cans > 0));
    $('#tools [data-tool=vac]').classList.toggle('call', !!cl);
    $('#tools [data-tool=treat]').classList.toggle('call', mo.hold > 0 && state.churu > 0);
    $('#tools [data-tool=can] span').textContent = state.cans; $('#tools [data-tool=treat] span').textContent = state.churu;
    if (box.hidden) return;
    const set = (title, text, a, b, mark) => {
      const q = s => box.querySelector(s);
      if (q('strong').textContent !== title) q('strong').textContent = title;
      if (q('p').textContent !== text) q('p').textContent = text;
      q('i').style.width = a * 100 + '%'; q('u').style.width = b * 100 + '%';
      q('s').style.display = mark ? '' : 'none'; q('s').style.left = (mark || 0) * 100 + '%';
    };
    if (m && m.stage === 'offer') set('朝ごはんの時間', 'カリカリか缶詰を選んで、床を' + TAP, m.left / 60, 0);
    else if (stubborn || (m && m.plates.mocha.kind === 'dry')) set('モカとの根くらべ', mo.hold > 0 ? '「チュール！」モカにあげる？ それともがまん？' : mo.gaveUp ? 'あきらめて、カリカリを食べています' : 'モカがにおいを確かめています', mo.hold > 0 ? mo.hold / mo.holdMax : mo.gaveUp && m ? 1 - m.plates.mocha.food / Sim.PLATE : 0, 0);
    else if (m) set('ラテのお皿を守ろう', state.cats.mocha.dish === 'latte' ? 'モカが来た！ チュールか、なでて引きとめよう' : 'モカは早食い。自分の分がなくなると…', m.own.latte / Sim.PLATE, state.tally.mocha.stole / Sim.PLATE, Day.MEAL_GOAL);
    else if (cl) set('抜け毛のおそうじ', '掃除機で吸いとろう。ラテは…？', 1 - state.fur.length / cl.total, 0);
    else set('ラテがやきもち！', j.latte < Day.JEALOUS_NEED ? 'ラテもなでてあげよう' : 'モカもわすれずに。2匹ともなでよう', j.left / Day.JEALOUS_LEFT, 0);
  }

  // ---- 描画 ----
  const put = (e, x, y, w, h) => { Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); };

  function lookAt(id, v, dt) {
    const c = state.cats[id], o = state.cats[Sim.other(id)], b = v.box;
    let tx, ty;
    if (mouse.in && b && Math.hypot(mouse.x - c.x * W, mouse.y - b.t) < H * 0.7) { tx = mouse.x; ty = mouse.y; }
    else if (c.act === 'watch') { tx = 0.6 * W; ty = 0; }
    else if (c.act === 'toy') { tx = state.toy.x * W; ty = H; }
    else if (c.act === 'play' || c.act === 'punch') { tx = o.x * W; ty = floorY(o.y) - H * 0.25; }
    else { // きょろきょろする
      if ((v.glance -= dt) < 0) { v.glance = 1.2 + rng() * 3.5; v.look = rng() < 0.4 ? [0, 0] : [rng() * 2 - 1, rng() * 1.2 - 0.6]; }
      return v.look;
    }
    const f = v.cat.now && CATS[id].poses[v.cat.now], sign = (f && f.right ? 1 : -1) * (c.dir > 0 ? 1 : -1);
    return [Math.max(-1, Math.min(1, (tx - c.x * W) / (H * 0.3))) * sign, Math.max(-1, Math.min(1, (ty - (b ? b.t + H * 0.08 : H / 2)) / (H * 0.3)))];
  }

  function drawCat(id, dt) {
    const c = state.cats[id], v = views[id], inBox = c.act === 'hide' || c.act === 'box';
    const k = depth(c.y), x = c.x * W, y = floorY(c.y) - (inBox ? H * 0.012 : 0);
    // 描画用の canvas。足元(ground)を下から12%の位置に置く
    const w = H * 0.92, h = H * 0.62, ground = h * 0.88, dpr = Math.min(H < 500 ? 3 : 2, devicePixelRatio || 1) * 1.05; // 小さく細かい画面では、その細かさのまま描く
    if (v.size !== H) {
      v.size = H;
      v.canvas.width = Math.round(w * dpr); v.canvas.height = Math.round(h * dpr);
      put(v.canvas, -w / 2, -ground, w, h);
      const p = Object.values(CATS[id].poses).find(q => q.stool);
      if (p) put(v.stool, -p.h * p.w * H * 0.52, -p.h * H * 0.5, p.h * p.w * H * 1.04, p.h * H * 0.52);
    }
    v.blink -= dt;
    if (v.blink < -0.14) v.blink = rng() < 0.2 ? 0.25 : 2 + rng() * 4;
    const speed = dt > 0 ? Math.hypot((c.x - v.x) * W, (c.y - v.y) * 0.17 * H * 1.5) / H / k / dt : 0;
    v.x = c.x; v.y = c.y;
    v.sink += ((c.act === 'hide' ? 0.055 : c.act === 'box' ? (id === 'latte' ? 0 : 0.08) : 0) - v.sink) * Math.min(1, dt * 12);
    v.face += (c.dir - v.face) * Math.min(1, dt * 13);
    v.cat.update({ act: c.act, speed: Math.min(speed, 3), look: lookAt(id, v, dt), shut: c.act === 'sleep' || v.purring > 0 || v.blink < 0, dt });
    v.cat.draw({ w, h, ground, H, face: v.face, sink: v.sink });

    const pose = CATS[id].poses[v.cat.now], walking = !pose;
    const ph = walking ? 0.31 : pose.h, pw = walking ? 0.4 : pose.h * pose.w;
    v.stool.style.display = pose && pose.stool ? '' : 'none';
    v.shadow.style.display = inBox ? 'none' : '';
    put(v.shadow, -pw * H * 0.58, -H * 0.024, pw * H * 1.16, H * 0.05);
    const shake = c.act === 'hide' ? Math.sin(performance.now() / 28) * 1.6 : 0;
    v.root.style.transform = `translate(${x + shake}px,${y}px) scale(${k})`;
    v.root.style.zIndex = inBox ? 11 : 20 + Math.round(c.y * 1000) + (id === 'latte' ? 1 : 0);
    if (id === 'latte') boxFront.style.transform = boxBack.style.transform = `translateX(${shake}px)`;
    v.box = { l: x - pw * H * k / 2, r: x + pw * H * k / 2, t: y - (ph - v.sink) * H * k, b: y };

    if (c.act === 'sleep' && (v.zzz -= dt) <= 0) { v.zzz = 1.6; puff(id, 'z', 'z'); }
    if (c.act === 'grumpy' && v.was !== 'grumpy') setTimeout(() => { if (state.cats[id].act === 'grumpy') bubble(id, '', true); }, 1500);
    v.was = c.act;
  }
  function placeBox() {
    const k = depth(Sim.BOX.y), w = H * 0.36 * k, x = Sim.BOX.x * W, y = floorY(Sim.BOX.y) + H * 0.012;
    put(boxBack, x - w * 0.48, y - w * 0.56, w * 0.96, w * 0.3); put(boxFront, x - w / 2, y - w * 0.53, w, w * 0.55);
    const pk = depth(Sim.POST.y), pw = H * 0.1 * pk, px = Sim.POST.x * W, py = floorY(Sim.POST.y) + H * 0.01;
    put(post, px - pw / 2, py - pw * 2.5, pw, pw * 2.5); post.style.zIndex = 9;
    const sh = H * 0.42, sw = sh * 150 / 330; put(shelf, Math.max(4, Sim.SHELF.x * W - sw / 2), floorY(Sim.SHELF.y) - sh, sw, sh);
    state.aspect = W / H;
    boxBack.style.zIndex = 10; boxFront.style.zIndex = 12;
  }

  /** クイズで手に入れたアイテムを部屋に置く。 */
  let toyX = null, toyY = 0;
  function furnish(dt) {
    $('#btn-talk').hidden = !state.items.includes('bell');
    for (const id of ['rug', 'curtain', 'trophy', 'bird', 'bell']) show($('#i-' + id), state.items.includes(id));
    show($('#bird'), state.bird > 0);
    if (state.bird > 0) $('#bird').setAttribute('transform', Math.sin(state.bird * 5) > 0.55 ? 'rotate(24 70 204)' : ''); // ついばむ
    const c = state.items.includes('cushion'), m = state.items.includes('mouse');
    cushion.style.display = c ? '' : 'none'; toyMouse.style.display = m ? '' : 'none';
    if (c) { const w = H * 0.46 * depth(Sim.CUSHION.y); put(cushion, Sim.CUSHION.x * W - w / 2, floorY(Sim.CUSHION.y) - w * 0.2, w, w / 3); cushion.style.zIndex = 13; }
    if (m) {
      const t = state.toy; if (toyX === null) { toyX = t.x; toyY = t.y; }
      const go = Math.min(1, dt * 7), far = Math.abs(t.x - toyX) + Math.abs(t.y - toyY) * 0.2;
      toyMouse.style.transform = `translateY(${-Math.min(1, far * 8) * H * 0.02 * Math.abs(Math.sin(performance.now() / 70))}px) scaleX(${t.x < toyX - 0.004 ? -1 : 1})`;
      toyX += (t.x - toyX) * go; toyY += (t.y - toyY) * go;
      const w = H * 0.075 * depth(toyY); put(toyMouse, toyX * W - w / 2, floorY(toyY) - w * 0.42, w, w * 60 / 110);
      toyMouse.style.zIndex = Math.round(toyY * 1000) + 22;
    }
  }
  function show(e, on) { if (on === e.hasAttribute('display')) { if (on) e.removeAttribute('display'); else e.setAttribute('display', 'none'); } }

  function care(dt) {
    let any = false;
    const id = mouse.in && (tool === 'hand' || tool === 'brush') && mouse.moved > 2 ? hit() : null;
    for (const k of Sim.IDS) {
      const v = views[k];
      if (k === id) {
        const r = Sim.pet(state, k, dt * 1.5, TRAITS, tool === 'brush');
        if (r === 'purr') { v.purring = 0.5; if ((v.heart -= dt) <= 0) { v.heart = 0.5; puff(k, '♥'); } }
        else if (r === 'soothe' && (v.heart -= dt) <= 0) { v.heart = 1.2; bubble(k, k === 'latte' ? '…だいじょうぶにゃ？' : '…だいじょうぶなの？'); }
      }
      v.purring = Math.max(0, (v.purring || 0) - dt);
      any = any || v.purring > 0;
    }
    if (purr) purr.gain.setTargetAtTime(any ? 0.9 : 0, audio.currentTime, 0.15);
    mouse.moved *= Math.pow(0.02, dt * 4);
  }

  function daylight() {
    const t = state.day.t;
    stage.classList.toggle('night', t >= 215);
    stage.classList.toggle('evening', t >= 185 && t < 215);
  }

  /** いま床にある皿の一覧: [種類, 皿] */
  const plates = () => [...(state.bowl ? [['bowl', state.bowl]] : []), ...(state.meal && state.meal.plates ? Object.entries(state.meal.plates) : [])];

  let prev = performance.now(), hud = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
    const vacuuming = tool === 'vac' && mouse.in && !document.querySelector('dialog[open]');
    state.aspect = W / H;
    if (!document.querySelector('dialog[open]')) {
      care(dt);
      for (const id of Sim.IDS) action(id, dt);
      Sim.tick(state, dt, TRAITS, rng, { wand: tool === 'wand' && mouse.in ? toWorld(mouse.x, mouse.y) : null, vac: vacuuming ? toWorld(mouse.x, mouse.y) : null });
      Day.tick(state, dt, TRAITS, rng);
    }
    for (const id of Sim.IDS) drawCat(id, dt);
    const show = new Map(plates());
    for (const k in dishes) {
      const b = show.get(k), e = dishes[k];
      e.style.display = b ? '' : 'none';
      if (!b) continue;
      const w = H * BOWL_W;
      e.style.transform = `translate(${b.x * W}px,${floorY(b.y) + H * 0.012}px) scale(${depth(b.y)})`;
      e.style.zIndex = Math.round(b.y * 1000) + 22;
      e.firstChild.style.cssText = `width:${w}px;height:${w / 2}px;left:${-w / 2}px;top:${-w / 2}px`;
      const left = b.food / (k === 'bowl' ? Sim.BOWL_MAX : Sim.PLATE);
      // 減るにつれて山が低く、小さくなる
      const h = left > 0.01 ? 0.35 + 0.65 * left : 0;
      e.querySelector('.kibble').setAttribute('transform', `translate(50 20) scale(${h}) translate(-50 -20)`);
      for (const f of ['dry', 'churu', 'can']) e.querySelector('.' + f).style.display = HIDE[b.kind].includes(f) ? 'none' : '';
    }
    drawShelf();
    while (tufts.length < state.fur.length) { const t = el('div', 'carton', actors); t.innerHTML = TUFT; t.style.zIndex = 14; tufts.push(t); }
    tufts.forEach((t, i) => { const f = state.fur[i]; t.style.display = f ? '' : 'none'; if (f) { const w = H * 0.05 * depth(f.y); put(t, f.x * W - w / 2, floorY(f.y) - w * 0.28, w, w * 0.56); } });
    furnish(dt);
    vac.style.display = vacuuming ? '' : 'none';
    if (vacuuming) {
      const w = toWorld(mouse.x, mouse.y), k = depth(w.y), vh = H * 0.36 * k, vw = vh * 160 / 240, y = floorY(w.y), hum = Math.sin(now / 18) * 1.2;
      put(vac, mouse.x - vw * 0.33, y - vh + H * 0.01 + hum, vw, vh); vac.style.zIndex = Math.round(w.y * 1000) + 24;
    }
    runMotor(vacuuming);
    camera(dt);
    state.events.splice(0).forEach(handle);
    if ((hud -= dt) <= 0) {
      hud = 0.25;
      today();
      for (const id of Sim.IDS) {
        const c = state.cats[id], k = cards[id];
        k.doing.textContent = c.dish && c.dish !== id ? 'お皿をねらってる' : DOING[c.act] || '';
        Sim.GAUGES.forEach((g, i) => { k.rows[i].querySelector('i').style.width = c[g] + '%'; k.rows[i].classList.toggle('low', g !== 'bond' && c[g] < 20); });
      }
    }
    stage.classList.toggle('tool', mouse.in);
    cursor.style.display = mouse.in && !vacuuming ? 'block' : 'none';
    // ねこじゃらしは穂先、それ以外は中央がポインターの位置
    // 指で操作しているときは、指に隠れない高さに出す
    const cx = mouse.x + left, cy = mouse.y + top;
    cursor.style.transform = tool === 'wand' ? `translate(${cx - 12}px,${cy - 12}px) scale(1.5)` : `translate(${cx - 32}px,${cy - (mouse.touch ? 88 : 32)}px)`;
    requestAnimationFrame(frame);
  }

  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (audio && soundOn) document.hidden ? audio.suspend() : audio.resume();
    if (document.hidden) { hiddenAt = Date.now(); save(); }
    else if (hiddenAt && Date.now() - hiddenAt > 60e3) { Sim.away(state, Date.now() - hiddenAt); save(); }
  });
  addEventListener('pagehide', save);
  setInterval(save, 5000);
  resize(); daylight(); setTool('hand', true); drawAlbum();
  toast(saved ? 'おかえり！' : '道具をえらんで、ラテとモカのお世話をしましょう');
  if (state.day.over) openDiary();
  window.game = { get state() { return state; } }; // 動作確認用
  requestAnimationFrame(frame);
})();
