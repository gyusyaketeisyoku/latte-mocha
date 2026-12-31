// おはなしの鈴のサーバー。会話を受け取り、Cloudflare Workers AI に2匹の返事を書かせる。
import Talk from '../js/talk.js';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const BODY_MAX = 60000;
const ORIGIN = /^(https:\/\/gyusyaketeisyoku\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?|null)$/; // null = ファイルを直接開いたとき

const TIRED = /\b3036\b|daily free allocation/i; // 1日の無料枠を使いきったときのエラー
const why = e => `${e && e.internalCode} ${e && e.message}`;

const hash = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text).normalize('NFKC').trim())));
async function same(a, b) {
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
}

async function ask(env, system, messages, max, temperature = 0.7) {
  const r = await env.AI.run(MODEL, {
    messages: [{ role: 'system', content: system }, ...messages],
    max_completion_tokens: max, temperature, chat_template_kwargs: { enable_thinking: false },
  });
  const c = r && r.choices && r.choices[0];
  return (c && c.message && c.message.content) || '';
}

async function talk(d, env) {
  const memo = Talk.cut(d.memo, Talk.MEMO);
  if (d.fold === true) {
    const turns = Talk.clean(d.turns).slice(-Talk.FOLD);
    if (!turns.length) return [400, { error: 'bad' }];
    const text = Talk.cut(await ask(env, Talk.memoPrompt(), [{ role: 'user', content: Talk.memoText(memo, turns) }], 700), Talk.MEMO);
    return text ? [200, { memo: text }] : [502, { error: 'empty' }];
  }
  const turns = Talk.clean(d.turns).slice(-Talk.SEND), to = Talk.TO.includes(d.to) ? d.to : 'both';
  if (!turns.length || turns[turns.length - 1].who !== 'you') return [400, { error: 'bad' }];
  const facts = (Array.isArray(d.facts) ? d.facts : []).slice(0, 24).map(t => Talk.cut(t, 260)).filter(Boolean);
  const care = turns.slice(-7).some(t => t.who === 'you' && Talk.hard(t.text));
  // 先に中身だけを考えさせ、そのメモをもとに2匹の声で書かせる。メモに失敗しても、返事は書く
  const list = Talk.messages(turns), note = care ? '' : await ask(env, Talk.thinkPrompt(facts, memo), list, 350, 0.3).catch(e => { if (TIRED.test(why(e))) throw e; return ''; });
  const said = Talk.parse(await ask(env, Talk.prompt(facts, memo, to, care, note, Talk.asksReal(turns[turns.length - 1].text)), list, 700), to, care), replies = care ? Talk.gentle(said) : said;
  return replies.length ? [200, { replies }] : [502, { error: 'empty' }];
}

async function answer(request, env) {
  if (new URL(request.url).pathname !== '/talk') return [404, { error: 'notfound' }];
  if (request.method !== 'POST') return [405, { error: 'method' }];
  if (!env.PASSPHRASE) return [500, { error: 'nopass' }]; // あいことばを決めるまでは、だれも使えない
  const text = await request.text();
  if (text.length > BODY_MAX) return [413, { error: 'big' }];
  let d = null;
  try { d = JSON.parse(text); } catch (e) { /* 下で断る */ }
  if (!d || typeof d !== 'object') return [400, { error: 'bad' }];
  if (typeof d.pass !== 'string' || !(await same(d.pass, env.PASSPHRASE))) return [401, { error: 'pass' }];
  try { return await talk(d, env); } catch (e) {
    if (TIRED.test(why(e))) return [429, { error: 'tired' }]; // 1日の無料枠を使いきった
    if (/\b3040\b|capacity/i.test(why(e))) return [503, { error: 'busy' }];
    console.error('AI', why(e)); // 会話の中身は書かない
    return [502, { error: 'ai' }];
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    if (!ORIGIN.test(origin)) return new Response('forbidden', { status: 403 });
    const headers = { 'access-control-allow-origin': origin, vary: 'origin', 'cache-control': 'no-store' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    const [status, body] = await answer(request, env);
    return new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
  },
};
