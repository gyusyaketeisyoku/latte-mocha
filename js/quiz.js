// ねこクイズ: 1日3問。正解をためると、部屋にずっと残るアイテムが増える。画面には触らない。
(function (root) {
  const Sim = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.Sim;
  const PER_DAY = 3;

  // [id, むずかしさ1〜3, 問題, [正解, まちがい, まちがい], 解説]
  const GENERAL = [
    ['whisker', 1, '猫のひげの、大事な役目は？', ['せまい所を通れるか測る', '水を飲む', '毛づくろいをする'], 'ひげの根元はとても敏感。通れる幅や、空気の動きまで感じとります。'],
    ['blink', 1, '猫がこちらを見て、ゆっくりまばたき。どんな気持ち？', ['安心している', '怒っている', 'おなかがすいた'], '人がゆっくりまばたきを返すと、猫が近寄りやすくなるという研究もあります。ラテとモカにもぜひ。'],
    ['onion', 1, '猫に食べさせてはいけないものは？', ['玉ねぎ', 'ゆでた鶏のささみ', 'キャットフード'], '玉ねぎや長ねぎは、猫の赤血球をこわします。加熱しても、煮汁でも危険です。'],
    ['sleep', 1, 'おとなの猫が1日に眠る時間は、およそ？', ['12〜16時間', '5〜6時間', '8時間ちょうど'], '狩りにそなえて体力を残すため。ほとんどは、すぐ起きられる浅い眠りです。'],
    ['tailup', 1, 'しっぽをピンと立てて近づいてきた。気持ちは？', ['うれしい、あまえたい', 'こわい', 'ねむい'], '子猫が母猫に近づくときのしぐさのなごり。あいさつのしるしです。'],
    ['tailbig', 1, 'しっぽがブワッとふくらんだ。どうした？', ['びっくりした、こわい', '眠くなった', 'おなかいっぱい'], '毛を逆立てて、体を大きく見せています。落ち着くまでそっとしておきましょう。'],
    ['koubako', 1, '前足を体の下にたたんだ座り方。なんと呼ぶ？', ['香箱座り', 'おにぎり座り', '正座'], 'お香を入れる箱に形が似ているから。すぐに立てないので、くつろいでいるしるしです。'],
    ['fumi', 1, '毛布を前足で「ふみふみ」。何のなごり？', ['母猫のお乳を飲むとき', '穴を掘るとき', '木に登るとき'], '子猫はお乳がよく出るように、前足で押しながら飲みます。'],
    ['choco', 1, 'この中で、猫にあげると危険なのは？', ['チョコレート', '猫用のおやつ', '新しい水'], 'カカオの成分は、猫にとって中毒のもと。手の届かない所にしまいましょう。'],
    ['rub', 1, '猫が顔をすりすりしてくる。何をしている？', ['自分のにおいをつけている', 'かゆいだけ', '鼻をふいている'], 'ほほやおでこには、においを出す所があります。「これは仲間」というしるしです。'],
    ['sweet', 2, '猫がほとんど感じない味は？', ['甘い味', '苦い味', 'すっぱい味'], '甘さを感じるしくみの一部が働いていません。肉を食べて生きてきたからと考えられています。'],
    ['lily', 2, '猫のいる部屋に、かざってはいけない花は？', ['ユリ', 'バラ', 'ひまわり'], 'ユリは葉も花粉も、いけた水も危険。少しでも腎臓をひどく傷めます。口にしたらすぐ動物病院へ。'],
    ['toes', 2, '猫の前足の指は、ふつう片方に何本？', ['5本', '4本', '6本'], '前足は5本、後ろ足は4本。前足の1本は、少し上のほうについています。'],
    ['mike', 2, '三毛猫は、ほとんどが…？', ['メス', 'オス', '半分ずつ'], '黒と茶色の毛を決める遺伝子のしくみのため。オスの三毛はとてもめずらしい猫です。'],
    ['purr', 2, '猫がゴロゴロ鳴くのは、どんなとき？', ['うれしいときも、つらいときも', 'うれしいときだけ', '怒ったときだけ'], 'たいていはごきげんですが、具合が悪いときに鳴らすことも。ほかの様子もいっしょに見ましょう。'],
    ['claw', 2, '爪とぎをする理由で、まちがっているのは？', ['爪を短くするため', '古い爪をはがすため', 'においを残すため'], '爪とぎは、古い外側をはがして新しい爪を出すこと。気分を変えたいときにもします。'],
    ['desert', 2, '猫のご先祖、リビアヤマネコが暮らすのは？', ['かわいた土地', '雪山', '海の上の島'], 'だから少ない水でも生きられますが、水を飲む量も少なめ。水飲み場を増やすと安心です。'],
    ['sweat', 2, '猫がおもに汗をかく所は？', ['肉球', 'せなか', '耳'], '緊張したときにも、しっとりします。体を冷やすには、毛をなめてぬらします。'],
    ['eyes', 2, '暗い所で猫の目が光るのは、なぜ？', ['目の奥で光をはね返すから', '自分で光を出すから', '涙が光るから'], '目の奥に鏡のような層があり、わずかな光を2度使えます。'],
    ['kaka', 2, '窓の外の鳥を見て「カカカッ」。どんなとき？', ['獲物をつかまえたいとき', '眠いとき', 'なでてほしいとき'], '「クラッキング」と呼ばれます。くわしい理由は、まだはっきりわかっていません。'],
    ['gait', 2, '猫がゆっくり歩くとき、右の後ろ足の次に出るのは？', ['右の前足', '左の前足', '左の後ろ足'], '右後ろ、右前、左後ろ、左前の順。このゲームの2匹も、この順番で歩いています。'],
    ['temp', 2, '元気な猫の体温は、だいたい？', ['38〜39度', '36度くらい', '41〜42度'], '人よりすこし高め。だから、だっこするとあたたかいのです。'],
    ['folds', 2, 'スコティッシュフォールドの、最初の1匹が見つかった国は？', ['スコットランド', '日本', 'エジプト'], '1961年、農場にいた白い猫「スージー」が始まりです。'],
    ['foldear', 3, '折れ耳になるスコティッシュの子猫。生まれたときの耳は？', ['まっすぐ', 'もう折れている', '耳がない'], '折れはじめるのは、生まれて3週間から1か月ごろ。折れずに立ったままの子もいます。'],
    ['matatabi', 3, 'マタタビに体をこすりつけると、どんないいことがある？', ['蚊が寄りにくくなる', '毛がのびる', '泳げるようになる'], '日本の大学などが2021年に発表。うっとりするだけでなく、虫よけにもなっていました。'],
    ['hear', 3, '高い音を聞く力。いちばんすぐれているのは？', ['猫', '人', 'どちらも同じ'], '人に聞こえない高い音まで聞こえます。ねずみの声を聞きとるのに役立ちます。'],
    ['sogo', 3, 'フードの袋の「総合栄養食」。どんな意味？', ['それと水だけで栄養がそろう', 'いちばんおいしい', 'おやつ用'], '毎日のごはんは、これを選べば安心。おやつは、あげすぎに気をつけましょう。'],
    ['nose', 3, '人の指紋のように、1匹ずつちがうのは？', ['鼻のもよう', '舌の色', '耳の数'], '鼻の表面の細かいでこぼこは「鼻紋」と呼ばれます。'],
    ['age', 3, '猫の2歳は、人でいうとだいたい？', ['24歳', '10歳', '40歳'], '最初の2年でおとなになり、そのあとは1年に4歳ぶんくらいずつ年をとると言われます。'],
  ];
  // うちの2匹の問題。pic = 写真の一部 [画像, 左, 上, 一辺]
  const FAMILY = [
    ['f-vac', 1, '掃除機をかけると、ダッシュで逃げるのは？', ['ラテ', 'モカ', '2匹とも'], 'モカは一歩も動きません。「なにが こわいの？」'],
    ['f-can', 1, 'モカがにおいだけかいで、食べないのは？', ['缶詰', 'チュール', 'カリカリ'], 'カリカリは、あきらめれば食べます。チュールは、もちろん大好き。'],
    ['f-scratch', 1, 'いやなことがあったラテは、そのあと何をする？', ['爪とぎ', '早食い', 'ふて寝'], 'バリバリして、気持ちをすっきりさせます。'],
    ['f-shelf', 1, '2匹が走ってくる音は？', ['ごはんの棚が開く音', '掃除機の音', 'チャイムの音'], 'まだ何も出していないのに。何度もからぶりすると、だまされなくなります。'],
    ['f-strong', 1, 'ラテとモカ。にらみ合いで強いのは？', ['ラテ', 'モカ', '引き分け'], 'こわがりのラテですが、モカにだけは強気です。'],
    ['f-food', 1, 'モカがカリカリの前で「チュール！」。チュールをあげないと？', ['あきらめてカリカリを食べる', '家出する', 'ラテにたのむ'], '根くらべです。チュールをかけてしまうと、次の日はもっとねばります。'],
    ['f-all', 1, 'カリカリも缶詰もチュールも、何でも食べるのは？', ['ラテ', 'モカ', '2匹とも'], 'モカがカリカリを残すと、ラテが片づけにいくこともあります。'],
    ['f-nest', 1, '段ボール箱に書いてある名前は？', ['もかのす', 'らてのいえ', 'ねこのへや'], 'モカの巣です。でも、びっくりしたラテが飛びこんできます。'],
    ['f-paw', 2, 'この足は、だれの足？', ['ラテ', 'モカ'], 'へそ天のラテの後ろ足でした。', ['latte-curl', 630, 0, 245]],
    ['f-tail', 2, 'この しましまの しっぽは、だれ？', ['モカ', 'ラテ'], 'しまもようはラテだけではありません。くつろぐモカのしっぽでした。', ['mocha-loaf', 170, 305, 300]],
    ['f-socks', 1, '白いくつしたの、この足は？', ['モカ', 'ラテ'], 'おすわりしたモカの前足。胸からつま先までまっ白です。', ['mocha-sit', 75, 650, 245]],
    ['f-back', 2, 'この せなかは、だれ？', ['ラテ', 'モカ'], '細いしまもようが目じるし。おすわりしたラテのせなかでした。', ['latte-sit', 340, 290, 330]],
    ['f-legs', 2, 'ピーンとのびた、この足は？', ['ラテ', 'モカ'], 'へそ天で、思いきりのびをしたラテです。', ['latte-belly', 440, 0, 300]],
  ];
  const load = ([id, lv, q, a, why, pic]) => ({ id, lv, q, a, why, pic });
  const BANK = { general: GENERAL.map(load), family: FAMILY.map(load) };
  const BY_ID = new Map([...BANK.general, ...BANK.family].map(q => [q.id, q]));

  const ITEMS = [
    { id: 'bell', need: 2, name: 'おはなしの鈴', note: '出している間、2匹と深い話ができる' },
    { id: 'mouse', need: 3, name: 'ねずみのおもちゃ', note: 'ラテがひとりで追いかける' },
    { id: 'cushion', need: 6, name: 'ふかふかクッション', note: 'モカのお気に入り。よく眠れる' },
    { id: 'rug', need: 10, name: 'さくらのラグ', note: '部屋がぱっと明るくなる' },
    { id: 'bird', need: 15, name: '小鳥のえさ台', note: '昼に小鳥が来て、2匹が窓に集まる' },
    { id: 'curtain', need: 21, name: '星空のカーテン', note: '窓を夜空のもようで飾る' },
    { id: 'trophy', need: 30, name: 'ねこ名人のトロフィー', note: '窓ぎわで光る、名人のしるし' },
  ];
  const RANKS = [[0, 'ねこ見習い'], [3, 'ねこ友だち'], [10, 'ねこ係'], [21, 'ねこ博士'], [30, 'ねこ名人']];
  const rank = total => RANKS.filter(r => total >= r[0]).pop()[1];
  const nextItem = s => ITEMS.find(i => i.need > s.quiz.total) || null;
  const owned = s => ITEMS.filter(i => i.need <= s.quiz.total);
  const wear = s => { s.items = owned(s).map(i => i.id).filter(id => !s.quiz.away.includes(id)); };

  /** 保存データからクイズの記録を戻す。読めない値は捨てる。 */
  function attach(s, from) {
    const d = from && typeof from === 'object' ? from : {}, seen = {};
    const int = (v, max) => (Number.isFinite(v) ? Math.floor(Math.min(max, Math.max(0, v))) : 0);
    for (const id of BY_ID.keys()) { const e = d.seen && d.seen[id]; if (e && Number.isFinite(e.day)) seen[id] = { day: e.day, ok: e.ok === true }; }
    s.quiz = { total: int(d.total, 1e6), seen, away: ITEMS.map(i => i.id).filter(id => Array.isArray(d.away) && d.away.includes(id)), today: null };
    const t = d.today, valid = q => q && typeof q.q === 'string' && Array.isArray(q.a) && q.a.length >= 2 && q.a.every(x => typeof x === 'string') && Number.isInteger(q.right) && q.right >= 0 && q.right < q.a.length;
    if (t && Number.isFinite(t.n) && Array.isArray(t.list) && t.list.length === PER_DAY && t.list.every(valid))
      s.quiz.today = { n: t.n, at: int(t.at, PER_DAY), right: int(t.right, PER_DAY),
        list: t.list.map(q => ({ id: String(q.id), q: q.q, a: q.a, right: q.right, why: String(q.why || ''), pic: (BY_ID.get(q.id) || {}).pic })) };
    wear(s);
    return s;
  }
  const pack = s => ({ quiz: s.quiz });

  const isOpen = s => !(s.quiz.today && s.quiz.today.n === s.day.n && s.quiz.today.at >= PER_DAY);

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  /** 出題する順。まだ出ていない問題、前にまちがえた問題、しばらく出ていない問題の順に出やすい。 */
  function choose(s, bank, n, rng) {
    const top = 1 + s.quiz.total / 6;
    const score = q => {
      const e = s.quiz.seen[q.id];
      const base = !e ? 2 : (e.ok ? 0 : 1.6) + Math.min(1.5, (s.day.n - e.day) / 20);
      return base - Math.max(0, q.lv - top) * 1.2 + rng() * 0.8;
    };
    return bank.map(q => [score(q), q]).sort((a, b) => b[0] - a[0]).slice(0, n).map(p => p[1]);
  }
  /** 絵日記の「ひとこと」から作る問題。遊んだ人ごとに中身が変わる。 */
  function fromDiary(s, rng) {
    const pages = s.diary.filter(p => p.says.latte && p.says.mocha && p.says.latte !== p.says.mocha);
    if (!pages.length) return null;
    const p = pages[Math.floor(rng() * pages.length)], id = rng() < 0.5 ? 'latte' : 'mocha', name = { latte: 'ラテ', mocha: 'モカ' };
    return { id: 'diary', q: `${p.n}日目の絵日記で「${p.says[id]}」と言ったのは？`, a: [name[id], name[Sim.other(id)]], why: `${name[Sim.other(id)]}は、この日「${p.says[Sim.other(id)]}」と言っていました。` };
  }
  /** 今日の3問。途中で閉じても、同じ問題の続きから。 */
  function start(s, rng) {
    const t = s.quiz.today;
    if (t && t.n === s.day.n) return t;
    const home = (rng() < 0.35 && fromDiary(s, rng)) || choose(s, BANK.family, 1, rng)[0];
    const list = [...choose(s, BANK.general, PER_DAY - 1, rng), home].map(q => {
      const a = shuffle(q.a, rng);
      return { id: q.id, q: q.q, a, right: a.indexOf(q.a[0]), why: q.why, pic: q.pic };
    });
    return (s.quiz.today = { n: s.day.n, at: 0, right: 0, list });
  }
  /** i 番を選んだ。done のときは、その日のごほうびも決まる。 */
  function answer(s, i) {
    const t = s.quiz.today;
    if (!t || t.n !== s.day.n || t.at >= PER_DAY) return null;
    const q = t.list[t.at], ok = i === q.right, before = owned(s).length;
    t.at++;
    if (BY_ID.has(q.id)) s.quiz.seen[q.id] = { day: s.day.n, ok };
    if (ok) { t.right++; s.quiz.total++; }
    const got = owned(s)[before] || null, done = t.at >= PER_DAY;
    if (got) wear(s);
    if (done) s.day.gift = { churu: t.right, cans: t.right === PER_DAY ? 1 : 0 };
    if (got || done) s.day.log.push({ k: got && !done ? 'item' : 'quiz', t: Math.round(s.day.t), right: t.right, item: got ? got.name : '' });
    return { ok, right: q.right, why: q.why, got, done };
  }
  /** アイテムを出す・しまう。 */
  function toggle(s, id) {
    if (!owned(s).some(i => i.id === id)) return;
    s.quiz.away = s.quiz.away.includes(id) ? s.quiz.away.filter(x => x !== id) : s.quiz.away.concat(id);
    wear(s);
  }

  const Quiz = { PER_DAY, BANK, ITEMS, rank, nextItem, owned, attach, pack, isOpen, start, answer, toggle };
  if (typeof module !== 'undefined' && module.exports) module.exports = Quiz;
  else root.Quiz = Quiz;
})(typeof window !== 'undefined' ? window : globalThis);
