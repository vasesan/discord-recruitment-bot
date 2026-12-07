'use strict';
// エラーをカンリチャットへまとめて投稿する。秘密情報は伏せ字にし、投稿しすぎないよう制限する。
const util = require('node:util');

function redactor(secrets) {
  const values = secrets.filter((value) => typeof value === 'string' && value.length >= 6);
  return (text) => {
    let out = String(text);
    for (const value of values) out = out.split(value).join('[secret]');
    return out
      .replace(/[\w-]{23,28}\.[\w-]{6,7}\.[\w-]{27,40}/g, '[token]')
      .replace(/https?:\/\/[^\s'"]*googlevideo\.com[^\s'"]*/g, '[media-url]')
      .replace(/(authorization|cookie|password|token|apikey|api_key|key)=([^\s&'"]+)/gi, '$1=[secret]');
  };
}

function format(args) {
  return args.map((arg) => (arg instanceof Error ? (arg.stack || arg.message) : typeof arg === 'string' ? arg : util.inspect(arg, { depth: 3 }))).join(' ');
}

// send(text): Promise。now(): ms。
function createReporter({ send, secrets = [], now = Date.now, maxPosts = 6, windowMs = 10 * 60_000, dedupeMs = 60_000, maxChars = 1800 }) {
  const redact = redactor(secrets);
  const queue = [];
  const recent = new Map();
  let posts = [];
  let suppressed = 0;
  let sending = false;

  function add(text) {
    const clean = redact(text).trim();
    if (!clean) return;
    const key = clean.slice(0, 200);
    const last = recent.get(key);
    if (last && now() - last.at < dedupeMs) { last.count++; return; }
    recent.set(key, { at: now(), count: 0 });
    queue.push(clean);
  }

  async function flush() {
    if (sending || !queue.length) return false;
    posts = posts.filter((at) => now() - at < windowMs);
    if (posts.length >= maxPosts) { suppressed += queue.length; queue.length = 0; return false; }
    const repeats = [...recent.values()].reduce((sum, item) => sum + item.count, 0);
    for (const item of recent.values()) item.count = 0;
    for (const [key, item] of recent) if (now() - item.at >= dedupeMs) recent.delete(key);
    let body = queue.splice(0).join('\n---\n');
    if (body.length > maxChars) body = body.slice(0, maxChars) + '\n…（省略）';
    const notes = [];
    if (repeats) notes.push(`同じエラーの繰り返し ${repeats} 件は省略`);
    if (suppressed) notes.push(`投稿上限のため ${suppressed} 件を省略`);
    suppressed = 0;
    posts.push(now());
    sending = true;
    try {
      await send('⚠️ Botエラー' + (notes.length ? `（${notes.join('、')}）` : '') + '\n```\n' + body.replaceAll('```', "'''") + '\n```');
    } finally {
      sending = false;
    }
    return true;
  }

  return { add, flush, format, redact };
}

// console.error と未処理の例外をカンリチャットへ送る。getChannel は送信先を返す（無ければ送らない）。
function install({ getChannel, secrets, intervalMs = 5_000 }) {
  const original = console.error.bind(console);
  const reporter = createReporter({
    secrets,
    send: async (content) => {
      const channel = await getChannel();
      if (!channel?.isTextBased?.()) return;
      await channel.send({ content, allowedMentions: { parse: [] } });
    },
  });
  console.error = (...args) => {
    original(...args);
    try { reporter.add(format(args)); } catch { /* 通知の失敗で本体を止めない */ }
  };
  process.on('unhandledRejection', (reason) => console.error('未処理のPromiseエラー:', reason));
  const timer = setInterval(() => {
    reporter.flush().catch((error) => original('エラー通知を送れませんでした:', error.message));
  }, intervalMs);
  timer.unref();
  return reporter;
}

module.exports = { createReporter, install, redactor, format };
