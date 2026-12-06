// index.js を手動構成モードで読み込み、Discord への書き込みが想定どおりに限られることを確認する
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const G = '100000000000000001', BOT = '1518923738047975466';
const id = (n) => String(200000000000000000n + BigInt(n));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vase-manual-'));
const C = { recruit: id(1), staff: id(2), notice: id(3), support: id(4), music: id(5), free1: id(6), free2: id(7), free3: id(8), listen1: id(9), listen2: id(10), listen3: id(11) };
const R = { member: id(20), admin: id(21), valorant: id(22), mahjong: id(23), splatoon: id(24), minecraft: id(25), overwatch: id(26), other: id(27), drinking: id(28) };
fs.writeFileSync(path.join(dir, 'manual.json'), JSON.stringify({ mode: 'manual', guildId: G, bot: BOT, channels: C, roles: R, support: { resolvedTag: id(30), admins: [{ userId: id(40), inProgressTag: id(31) }] } }));
process.env.PRIMARY_GUILD_ID = G;
process.env.MANUAL_CONFIG_FILE = path.join(dir, 'manual.json');
process.env.DATA_FILE = path.join(dir, 'state.json');

const test = require('node:test');
const assert = require('node:assert/strict');
const { Collection, ChannelType: T, PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');
const bot = require('../src/index');

function world() {
  const writes = [];
  const channels = new Collection();
  let next = 900;
  const human = (uid) => [uid, { id: uid, user: { bot: false } }];
  function makeChannel(cid, type, extra = {}) {
    const ch = {
      id: cid, type, name: 'ch-' + cid, parentId: 'cat', rawPosition: Number(cid.slice(-2)), bitrate: 64000, userLimit: 0,
      members: new Collection(),
      isVoiceBased: () => type === T.GuildVoice, isTextBased: () => type !== T.GuildVoice,
      permissionOverwrites: {
        cache: new Collection(),
        edit: async (...a) => { writes.push(['overwrite.edit', cid, ...a]); },
        delete: async (...a) => { writes.push(['overwrite.delete', cid, ...a]); },
        set: async (...a) => { writes.push(['overwrite.set', cid]); },
      },
      delete: async () => { writes.push(['delete', cid]); channels.delete(cid); },
      setName: async (n) => { writes.push(['setName', cid, n]); ch.name = n; },
      setPosition: async () => { writes.push(['setPosition', cid]); },
      ...extra,
    };
    channels.set(cid, ch);
    return ch;
  }
  for (const key of ['free1', 'free2', 'free3']) makeChannel(C[key], T.GuildVoice);
  for (const key of ['listen1', 'listen2', 'listen3', 'recruit', 'staff', 'notice', 'music']) makeChannel(C[key], T.GuildText);
  const guild = {
    id: G,
    roles: { everyone: { id: G }, cache: new Collection(), fetch: async (rid) => guild.roles.cache.get(rid) },
    channels: {
      cache: channels,
      fetch: async (cid) => (cid ? channels.get(cid) ?? null : channels),
      create: async (opts) => { writes.push(['create', opts.name, opts.parent]); return makeChannel(String(++next) + '00000000000000', T.GuildVoice, { name: opts.name }); },
    },
  };
  return { guild, writes, channels, join: (key, uid) => channels.get(C[key]).members.set(...human(uid)), leaveAll: () => channels.forEach((c) => c.members.clear()) };
}

const slotIds = [C.free1, C.free2, C.free3, C.listen1];
const touchesUserChannel = (writes) => writes.some(([kind, cid]) => kind !== 'create' && slotIds.includes(cid));

test('検証前はすべての手動構成機能が止まっている（fail closed）', async () => {
  assert.equal(bot.featureEnabled('member'), false);
  const w = world();
  w.join('free1', 'u1'); w.join('free2', 'u2'); w.join('free3', 'u3');
  await bot.syncListenOnlyChannels(w.guild);
  assert.deepEqual(w.writes, []);
});

test('ロールの無いジャンルは募集・通知ロールの選択肢に出ない', () => {
  bot.__setManualVerified([]);
  assert(!('r6s' in bot.GAMES) && !('apex' in bot.GAMES) && !('madamis' in bot.GAMES));
  assert('valorant' in bot.GAMES);
  const notify = bot.commands.find((c) => c.name === '通知ロール');
  const values = notify.options[0].choices.map((c) => c.value);
  assert(!values.includes('r6s') && values.includes('valorant'));
});

test('募集用VCが未設定なら限定VCボタンは押せない', () => {
  const row = bot.ownerCancelButton('m1').toJSON();
  const voice = row.components.find((c) => c.custom_id === 'recruit-voice:m1');
  assert.equal(voice.disabled, true);
});

test('フリーチャット: 全部空なら書き込みなし', async () => {
  bot.__setManualVerified([]);
  const w = world();
  await bot.syncListenOnlyChannels(w.guild);
  assert.deepEqual(w.writes, []);
});

test('フリーチャット: 3つ使用中で追加VCを作り、空いたら追加VCだけ削除。常設VCと聞き専1には触れない', async () => {
  bot.__setManualVerified([]);
  const w = world();
  w.join('free1', 'u1'); w.join('free2', 'u2'); w.join('free3', 'u3');
  await bot.syncListenOnlyChannels(w.guild);
  const created = w.writes.filter(([k]) => k === 'create');
  assert.equal(created.length, 1);
  assert.equal(created[0][2], 'cat');
  assert(w.writes.some(([k, cid]) => k === 'overwrite.edit' && cid === C.listen2));
  assert(w.writes.some(([k, cid]) => k === 'overwrite.edit' && cid === C.listen3));
  assert(!touchesUserChannel(w.writes));

  w.writes.length = 0;
  await bot.syncListenOnlyChannels(w.guild);
  assert.equal(w.writes.filter(([k]) => k === 'create').length, 0, '二重に作らない');

  w.writes.length = 0;
  w.leaveAll();
  await bot.syncListenOnlyChannels(w.guild);
  const deleted = w.writes.filter(([k]) => k === 'delete').map(([, cid]) => cid);
  assert.equal(deleted.length, 1);
  assert(!slotIds.includes(deleted[0]));
  assert(!touchesUserChannel(w.writes));
  assert(w.writes.some(([k, cid]) => k === 'overwrite.delete' && cid === C.listen2), '聞き専2を元の権限へ戻す');
});

test('フリーチャット: 検証で止めた場合は何もしない', async () => {
  bot.__setManualVerified(['free2']);
  const w = world();
  w.join('free1', 'u1'); w.join('free2', 'u2'); w.join('free3', 'u3');
  await bot.syncListenOnlyChannels(w.guild);
  assert.deepEqual(w.writes, []);
});

function member(role, { has = false } = {}) {
  const added = [];
  const guild = {
    roles: { cache: new Collection([[R.member, role]]), fetch: async () => role },
    members: { me: { permissions: new PermissionsBitField(P.ManageRoles), roles: { highest: { position: 50 } } } },
  };
  return {
    added,
    m: { user: { bot: false }, pending: false, guild, roles: { cache: new Collection(has ? [[R.member, role]] : []), add: async (r) => added.push(r.id) } },
  };
}

test('メンバーロール: 通常の権限なら付与、危険な権限・停止中なら付与しない', async () => {
  bot.__setManualVerified([]);
  const safe = { id: R.member, position: 10, permissions: new PermissionsBitField([P.ViewChannel, P.SendMessages]) };
  let t = member(safe);
  assert.equal(await bot.ensureMemberRole(t.m), true);
  assert.deepEqual(t.added, [R.member]);

  t = member({ ...safe, permissions: new PermissionsBitField(P.Administrator) });
  assert.equal(await bot.ensureMemberRole(t.m), false);
  assert.deepEqual(t.added, []);

  bot.__setManualVerified(['member']);
  t = member(safe);
  assert.equal(await bot.ensureMemberRole(t.m), false);
  assert.deepEqual(t.added, []);
});
