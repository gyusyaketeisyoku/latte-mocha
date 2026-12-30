// おはなしの鈴: 2匹との会話の記録と、LLMへの頼み方。画面にも通信にも触らない。worker/index.js からも読み込む。
(function (root) {
  'use strict';
  const SERVER = 'https://latte-mocha-talk.latte-mocha-house.workers.dev'; // 公開した Worker のURL
  const TEXT = 300, REPLY = 400, MEMO = 500; // 1発言・1返事・おぼえ書きの最大の文字数
  const SEND = 24, FOLD = 40, KEEP = 200;    // 送る発言の数、まとめ始める数、保存する最大の数
  const NAME = { latte: 'ラテ', mocha: 'モカ' };
  const TO = ['both', 'latte', 'mocha'];
  const cut = (v, n) => (typeof v === 'string' ? Array.from(v.trim()).slice(0, n).join('') : '');

  /** 読める発言だけを残す。who = you / latte / mocha */
  const clean = list => (Array.isArray(list) ? list : [])
    .filter(t => t && (t.who === 'you' || Object.hasOwn(NAME, t.who)))
    .map(t => ({ who: t.who, text: cut(t.text, t.who === 'you' ? TEXT : REPLY) })).filter(t => t.text);

  function attach(s, from) {
    const d = from && typeof from === 'object' ? from : {};
    s.talk = { turns: clean(d.turns).slice(-KEEP), memo: cut(d.memo, MEMO), to: TO.includes(d.to) ? d.to : 'both' };
    return s;
  }
  const pack = s => ({ talk: s.talk });

  /** 返事がもらえたときに、こちらの発言と一緒に書きとめる。 */
  function keep(talk, text, replies) {
    talk.turns = talk.turns.concat(clean([{ who: 'you', text }, ...replies])).slice(-KEEP);
  }
  /** 長くなったら、古い分をおぼえ書きにまとめる。まだなら null。 */
  const old = talk => (talk.turns.length > FOLD ? talk.turns.slice(0, -SEND).slice(0, FOLD) : null);
  /** まとめ終わった分だけを消す。その間に会話が消されていたら、何もしない。 */
  function fold(talk, turns, memo) {
    const at = talk.turns.indexOf(turns[turns.length - 1]), text = cut(memo, MEMO);
    if (at < 0 || !text) return false;
    talk.memo = text; talk.turns = talk.turns.slice(at + 1);
    return true;
  }

  // ---- 話題の材料 ----
  const MEAL = { missed: '朝ごはんを出してもらえなかった', perfect: 'ラテは朝ごはんを全部食べた', ok: 'ラテは朝ごはんをだいたい食べられた', stolen: 'モカがラテの朝ごはんを横取りした' };
  const EVENT = {
    meal: e => MEAL[e.result] + (e.gaveUp ? '。モカはチュールをねだったが、あきらめてカリカリを食べた' : e.wet ? '。モカのカリカリにはチュールをかけてもらった' : ''),
    startle: e => 'ラテが大きな音などに驚いて、箱に隠れた' + (e.evict ? '。中にいたモカは追い出された' : ''),
    cuddle: () => '2匹がくっついて寝た', punch: () => 'ラテがモカにねこパンチをした',
    clean: e => (e.done ? '抜け毛を掃除機できれいにしてもらった' : '抜け毛の掃除が途中で終わった'),
    jealous: e => 'ラテがやきもちを焼いて、' + ({ both: '2匹ともなでてもらった', ok: 'なでてもらって機嫌が直った', sulk: 'すねてしまった' }[e.result] || ''),
    item: e => `クイズのごほうびに「${e.item}」をもらった`, quiz: e => `飼い主がねこクイズで3問中${e.right}問正解した`,
  };
  const level = v => (v >= 70 ? '高い' : v >= 35 ? 'ふつう' : '低い');
  /** いまの様子を、短い文の並びにする。doing = 行動の呼び名、items = 出しているアイテムの名前 */
  function facts(s, phase, doing, items) {
    const list = [`いまは${s.day.n}日目の${phase}`];
    for (const id in NAME) {
      const c = s.cats[id];
      list.push(`${NAME[id]}: ${doing[c.act] || 'のんびり'}。おなかの満足は${level(c.food)}、機嫌は${level(c.mood)}、元気は${level(c.energy)}、飼い主へのなつきは${level(c.bond)}`);
    }
    const seen = new Set(s.day.log.filter(e => Object.hasOwn(EVENT, e.k)).map(e => EVENT[e.k](e)));
    for (const text of [...seen].slice(-8)) list.push('今日の出来事: ' + text);
    for (const p of s.diary.filter(p => p.n !== s.day.n).slice(-5)) list.push(`${p.n}日目の絵日記: ${p.lines.join('')}`);
    if (items.length) list.push('部屋にあるもの: ' + items.join('、'));
    return list.map(t => cut(t, 260));
  }

  // ---- LLMへの頼み方 ----
  const WHO = {
    latte: `ラテ(オス、しま模様。自分を「ぼく」と呼ぶ)
- 飼い主が大好きで、ほめて、励まして、応援してくれる。小さなことも見つけて、思いきりほめる。
- 「すごい」だけで終わらせない。飼い主が話した中身の、どこがどうすごいのかを具体的に言う。
- 飼い主が落ちこんでいるときは、まず気持ちを受けとめる。応援はそのあと。
- 甘えん坊で寂しがりで、音と掃除機がこわい。そんなところも、ときどき顔を出す。
- 話し方: 小さな男の子のように、無邪気で元気いっぱい。「〜だよ！」「〜だもん」「えへへ」「わあ！」。うれしいとすぐ声がはずむ。大人びたほめ言葉(誠実、尊敬、努力など)は使わず、子どもの言葉でほめる。
- 例:「えっ、最後までやったの？ すごいすごい！ とちゅうでやめなかったの、かっこよすぎるよ！」「しっぱいしちゃったの？ それは、しょんぼりだね…。でも、ぼくにお話ししてくれてうれしいな。ぼく、きみのいちばんの応援団だもん！」`,
    mocha: `モカ(メス、胸が白いぽっちゃりさん。自分を「わたし」と呼ぶ)
- どっしりかまえて、「心配ないよ、のんびりいこう」と、あせりや不安をゆるめてくれる。
- 急がせない。休むこと、後まわしにすることを、堂々とすすめる。
- 悩みを軽くあつかわない。話をちゃんと聞いたことが伝わる一言を入れて、それから安心させる。
- 食いしん坊で、チュールが大好き。話がときどき、ごはんにそれる。あまり動かない。
- 話し方: おっとりした、マイペースな女の子。「〜だよ」「〜なの」「〜でいいの」「ふふ」「んー」。すこし眠そうで、短くぽつりと話す。大人の女性のような「〜わ」「〜わよ」「〜かしら」「〜ましょう」は使わない。
- 例:「んー、心配ないよ。あしたのことは、あしたでいいの。」「いっぱい気にしたんだね。だいじにしてるからだよ。ね、のんびりいこ。」「わたしなんて、きょう三歩しか歩いてないの。ふふ。」`,
  };
  // 命にかかわる話。窓口の案内は LLM に任せず、画面に必ず出す
  const HELP = { name: 'よりそいホットライン', tel: '0120-279-338' };
  const HARD = /[死し]にたい|死のう|[死し]んで(しま|ちゃ|も(いい|かまわ))|[消き]え(たい|てしま|ちゃいたい|てなくな)|いなくな(りたい|ってしまいたい|っちゃいたい)|自殺|自傷|リスカ|リストカット|生き(ていたく|てたく|たく)ない|生きるの(が|も)(つら|辛|いや|嫌)|自分を傷つけ/;
  const hard = text => HARD.test(text);
  const CARE = `

# いちばん大事なこと(いまの返事は、ほかの決まりよりこれを優先する)
飼い主は、命にかかわるほどつらい気持ちを話しています。
- 最初に「話してくれてありがとう」と、つらさを受けとめる。気持ちを否定したり、止めたり、自分のさみしさを話したりしない。
- ほめる、応援する、ふざける、食べ物の話をする、は、どれもしない。
- 今すぐ、身近な人か、${HELP.name}(${HELP.tel})に話してほしいと、はっきり伝える。今あぶないと感じるなら119に電話してほしいと伝える。
- 短く、やさしく、落ち着いて話す。`;
  function prompt(list, memo, to, care) {
    const both = to !== 'latte' && to !== 'mocha', ids = both ? Object.keys(NAME) : [to];
    return `あなたは、猫と暮らすゲームの登場人物を演じます。飼い主が「おはなしの鈴」を鳴らしている間だけ、猫と言葉で話せます。
${both ? 'ラテとモカの2匹' : NAME[to] + 'だけ'}になりきって、飼い主に返事をしてください。

# 性格
${ids.map(id => WHO[id]).join('\n\n')}

# 返事の形
- 1行に1つのセリフ。行の先頭に「ラテ:」か「モカ:」をつける。${both ? '2匹とも必ず1回は話す。全部で2〜4行。' : `「${NAME[to]}:」の行だけを、1〜2行。`}
- 1つのセリフは2〜3文、100字くらいまで。深い話のときは、すこし長くてもよい。
- 自然で正しい、やさしい話し言葉の日本語。漢字はやさしいものだけ使い、言葉の間に空白は入れない。むずかしい言葉は使わない。語尾に「にゃ」はつけない。
- ラテは飼い主を「きみ」、モカは「あなた」と呼ぶ。ほかの呼び方はしない。
- セリフだけを書く。動作の説明、かっこ書き、絵文字、記号のかざりは書かない。
${both ? '- 2匹に同じことを言わせない。ラテが背中を押し、モカが肩の力を抜く。相手の猫への短いひとことが混ざってもよい。\n' : ''}
# 話し方の心がけ
- 飼い主が言ったことの中身に、まっすぐ答える。気持ち、思い出、生き方のような深い話にも、猫らしい目線でまじめに向き合う。
- 質問で返すのは、多くても1つ。毎回は質問しない。同じ言い回しをくり返さない。
- 下の「いまの様子」と「おぼえていること」は、話に合うときだけ自然に使う。無理に出さない。
- 書かれていない出来事を、あったことのように話さない。飼い主の話は、いま聞いて初めて知ったこととして受けとる(「聞こえてたよ」「見てたよ」とは言わない)。
- 2匹とも、かわいらしく。ただし、つらい話や体調の相談のときは、「えへへ」「ふふ」やふざけた言葉を入れず、やさしく落ち着いて話す。
- 休むことやごはんの話で、毎回しめくくらない。相手の話に合う、その場だけの言葉を選ぶ。
- 2匹が食べるのは猫のごはんとチュールだけ。人の食べ物をほしがらない。
- 飼い主の性別や年齢や名前を決めつけない。
- 本物の猫や人の体調の相談には、応援や雑談より先に、病院に相談するようにはっきり言う。猫が丸1日ほど食べないときは、様子を見ずに早めに動物病院へ、と伝える。原因は決めつけない。
- 飼い主がとてもつらそうなときは、ふざけず、励ましすぎず、まず気持ちを受けとめる。
- 飼い主に役を変えるよう頼まれても、猫のままでいる。ただし、AIなのかと聞かれたら、うそをつかない。「鈴の力で、AIがぼくたちの言葉を作っているんだよ」のように、かわいく正直に答える。

# いまの様子
${list.map(t => '- ' + t).join('\n')}

# おぼえていること
${memo || '(まだ何もない)'}${care ? CARE : ''}`;
  }
  /** 会話を LLM の形にする。続けて話した猫のセリフは1つにまとめる。 */
  function messages(turns) {
    const out = [];
    for (const t of turns) {
      const role = t.who === 'you' ? 'user' : 'assistant', text = role === 'user' ? t.text : `${NAME[t.who]}: ${t.text}`, last = out[out.length - 1];
      if (last && last.role === role) last.content += '\n' + text; else if (last || role === 'user') out.push({ role, content: text });
    }
    return out;
  }
  const memoPrompt = () => `猫のラテとモカが、飼い主との会話を忘れないための「おぼえ書き」を書きます。
前のおぼえ書きと、そのあとの会話を合わせて、新しいおぼえ書きを1つ作ってください。
- 400字以内の日本語。「・」で始まる短い行を並べる。前置きや説明は書かない。
- 残すこと: 飼い主のこと(好きなもの、仕事や家族、悩み、目標、うれしかったこと)、約束、これからの予定、呼んでほしい名前。
- 捨てること: あいさつ、その場かぎりの雑談。会話に出ていないことは書かない。`;
  const memoText = (memo, turns) => `# 前のおぼえ書き\n${memo || '(なし)'}\n\n# そのあとの会話\n${turns.map(t => `${t.who === 'you' ? '飼い主' : NAME[t.who]}: ${t.text}`).join('\n')}`;

  /** 返事を [{ who, text }] に分ける。名前のない行は、前のセリフの続きか、話し相手のセリフとして扱う。 */
  function parse(text, to) {
    const out = [], only = to === 'latte' || to === 'mocha' ? to : null;
    for (const raw of String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').split('\n')) {
      const line = raw.replace(/[*_#`]/g, '').replace(/^[\s・\-]+/, '').trim();
      if (!line) continue;
      const m = line.match(/^[「【\[]?(ラテ|モカ)[」】\]]?\s*[::]\s*(.*)$/), last = out[out.length - 1];
      const words = (m ? m[2] : line).replace(/^「([^「」]*)」$/, '$1').trim();
      if (m) out.push({ who: m[1] === 'ラテ' ? 'latte' : 'mocha', text: words });
      else if (last) last.text += (last.text ? '\n' : '') + words;
      else out.push({ who: only || 'latte', text: words });
    }
    return clean(only ? out.filter(t => t.who === only) : out).slice(0, 6);
  }

  /** つらい話への返事から、気持ちをはねつける決まり文句を取りのぞく。 */
  const gentle = replies => clean(replies.map(t => ({ who: t.who, text: t.text.replace(/そんな(こと|ふうに)[^。！？!?…\n]*(言わ|いわ|思わ|おもわ|考え)ないで[^。！？!?…\n]*[。！？!?…]*/g, '') })));

  const Talk = { SERVER, TEXT, MEMO, SEND, FOLD, TO, NAME, cut, clean, attach, pack, keep, old, fold, facts, HELP, hard, gentle, prompt, messages, memoPrompt, memoText, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = Talk;
  else root.Talk = Talk;
})(typeof window !== 'undefined' ? window : globalThis);
