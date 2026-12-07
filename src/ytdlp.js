'use strict';
// yt-dlp を Bot 自身が最新に保つ。公式リリースのフォルダ版（yt-dlp_linux.zip、Python不要・起動が速い）を取得し、
// SHA2-256SUMS と照合してから展開・差し替える。失敗したら既存のもの（無ければ PATH の yt-dlp）を使う。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const DAY = 24 * 60 * 60_000;

function assetName(arch = process.arch) {
  if (arch === 'x64') return { zip: 'yt-dlp_linux.zip', exe: 'yt-dlp_linux' };
  if (arch === 'arm64') return { zip: 'yt-dlp_linux_aarch64.zip', exe: 'yt-dlp_linux_aarch64' };
  return null;
}

function parseSums(text, name) {
  for (const line of String(text).split('\n')) {
    const match = line.trim().match(/^([0-9a-f]{64})\s+\*?(\S+)$/i);
    if (match && match[2] === name) return match[1].toLowerCase();
  }
  return null;
}

const execFileText = (file, args) => new Promise((resolve, reject) =>
  execFile(file, args, { timeout: 120_000 }, (error, stdout) => (error ? reject(error) : resolve(String(stdout).trim()))));

function createYtDlp({
  dir,
  fetchImpl = globalThis.fetch,
  run = execFileText,
  // Python の zipfile は「..」や絶対パスを取り除いて展開する
  extract = (zip, dest) => execFileText('python3', ['-I', '-m', 'zipfile', '-e', zip, dest]),
  now = Date.now,
  arch = process.arch,
  platform = process.platform,
  log = console.log,
}) {
  const asset = assetName(arch);
  const pointer = path.join(dir, 'yt-dlp-current.txt');
  const stamp = path.join(dir, 'yt-dlp.checked');
  const hashFile = path.join(dir, 'yt-dlp.sha256');
  let running = null;

  function command() {
    try {
      const exe = path.join(fs.readFileSync(pointer, 'utf8').trim(), asset.exe);
      if (fs.existsSync(exe)) return exe;
    } catch { /* 未導入 */ }
    return 'yt-dlp';
  }

  // 新しい YouTube は署名の計算に JavaScript 実行環境が必要。Bot 自身の Node を使わせる。
  function baseArgs() {
    return ['--js-runtimes', 'node:' + process.execPath];
  }

  async function download(url) {
    const response = await fetchImpl(url, { redirect: 'follow' });
    if (!response.ok) throw Error(`${url} の取得に失敗しました: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }

  async function update({ force = false } = {}) {
    if (platform !== 'linux' || !asset) return { updated: false, reason: 'unsupported' };
    const installed = Boolean(asset) && command() !== 'yt-dlp';
    if (!force && installed) {
      try {
        if (now() - Number(fs.readFileSync(stamp, 'utf8')) < DAY) return { updated: false, reason: 'recent' };
      } catch { /* 初回 */ }
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const expected = parseSums((await download(RELEASE + 'SHA2-256SUMS')).toString('utf8'), asset.zip);
    if (!expected) throw Error('SHA2-256SUMS に ' + asset.zip + ' がありません');
    if (installed && fs.existsSync(hashFile) && fs.readFileSync(hashFile, 'utf8').trim() === expected) {
      fs.writeFileSync(stamp, String(now()));
      return { updated: false, reason: 'latest' };
    }
    const body = await download(RELEASE + asset.zip);
    if (crypto.createHash('sha256').update(body).digest('hex') !== expected) throw Error('yt-dlp のハッシュが一致しません');
    const dist = path.join(dir, 'yt-dlp-dist');
    fs.mkdirSync(dist, { recursive: true, mode: 0o700 });
    const target = path.join(dist, expected.slice(0, 16));
    const tmp = target + '.tmp';
    const zip = path.join(dir, 'yt-dlp.zip.tmp');
    fs.rmSync(tmp, { recursive: true, force: true });
    try {
      fs.writeFileSync(zip, body);
      await extract(zip, tmp);
      const exe = path.join(tmp, asset.exe);
      if (!fs.existsSync(exe)) throw Error('展開した yt-dlp に ' + asset.exe + ' がありません');
      fs.chmodSync(exe, 0o755);
      const version = await run(exe, ['--version']);
      fs.rmSync(target, { recursive: true, force: true });
      fs.renameSync(tmp, target);
      // 参照先を一度に切り替える
      fs.writeFileSync(pointer + '.new', target);
      fs.renameSync(pointer + '.new', pointer);
      fs.writeFileSync(hashFile, expected);
      fs.writeFileSync(stamp, String(now()));
      for (const name of fs.readdirSync(dist)) {
        if (path.join(dist, name) !== target) fs.rmSync(path.join(dist, name), { recursive: true, force: true });
      }
      fs.rmSync(path.join(dir, 'yt-dlp'), { force: true }); // 以前の単体版
      log('yt-dlp を更新しました: ' + version);
      return { updated: true, version };
    } finally {
      fs.rmSync(zip, { force: true });
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  // 同時に何度も走らせない
  function ensure(options) {
    running ||= update(options).finally(() => { running = null; });
    return running;
  }

  return { command, baseArgs, ensure };
}

module.exports = { createYtDlp, parseSums, assetName };
