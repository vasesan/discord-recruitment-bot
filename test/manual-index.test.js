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
const { Collection, ChannelType: T, PermissionsBitField, PermissionFlagsBits: P, PermissionFlagsBits } = require('discord.js');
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
        edit: async (target, perms, ...a) => {
          writes.push(['overwrite.edit', cid, target, perms, ...a]);
          const view = PermissionFlagsBits.ViewChannel;
          const allow = new PermissionsBitField(perms.ViewChannel === true ? view : 0n);
          const deny = new PermissionsBitField(perms.ViewChannel === false ? view : 0n);
          ch.permissionOverwrites.cache.set(target, { id: target, allow, deny });
        },
        delete: async (...a) => { writes.push(['overwrite.delete', cid, ...a]); },
        set: async (...a) => { writes.push(['overwrite.set', cid]); },
      },
      delete: async () => { writes.push(['delete', cid]); channels.delete(cid); },
      setName: async (n) => { writes.push(['setName', cid, n]); ch.name = n; },
      position: Number(cid.slice(-2)),
      setPosition: async (pos) => { writes.push(['setPosition', cid, pos]); ch.position = pos; },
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

const untouchable = [C.free1, C.listen1];
const touches = (writes, ids) => writes.some(([kind, cid]) => kind !== 'create' && ids.includes(cid));
const kinds = (writes, kind) => writes.filter(([k]) => k === kind);

test('検証前はすべての手動構成機能が止まっている（fail closed）', async () => {
  assert.equal(bot.featureEnabled('member'), false);
  const w = world();
  w.join('free1', 'u1');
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

test('フリーチャット: 空いている2・3は削除、聞き専2・3はプライベート。1と聞き専1には触れない', async () => {
  bot.__setManualVerified([]);
  const w = world();
  await bot.syncListenOnlyChannels(w.guild);
  assert.deepEqual(kinds(w.writes, 'delete').map(([, cid]) => cid).sort(), [C.free2, C.free3].sort());
  assert.equal(kinds(w.writes, 'create').length, 0);
  for (const id of [C.listen2, C.listen3]) {
    const edit = w.writes.find(([k, cid]) => k === 'overwrite.edit' && cid === id);
    assert.deepEqual(edit[3], { ViewChannel: false });
  }
  assert(!touches(w.writes, untouchable));
  w.writes.length = 0;
  await bot.syncListenOnlyChannels(w.guild);
  assert.deepEqual(w.writes, [], '変化が無ければ書き込まない');
});

test('フリーチャット: 人が入るたびに次のVCを作り、聞き専2は2に人がいる間だけ表示', async () => {
  bot.__setManualVerified([]);
  const w = world();
  await bot.syncListenOnlyChannels(w.guild);
  w.writes.length = 0;

  w.join('free1', 'u1');
  await bot.syncListenOnlyChannels(w.guild);
  const first = kinds(w.writes, 'create');
  assert.equal(first.length, 1);
  assert.equal(first[0][1], 'ch-' + C.free1 + '-2');
  assert.equal(first[0][2], 'cat');
  assert(!w.writes.some(([k, cid]) => k === 'overwrite.edit' && cid === C.listen2), '2が空なら聞き専2はプライベートのまま');

  const vc2 = [...w.channels.values()].find((c) => c.name === 'ch-' + C.free1 + '-2');
  vc2.members.set('u2', { id: 'u2', user: { bot: false } });
  w.writes.length = 0;
  await bot.syncListenOnlyChannels(w.guild);
  assert.equal(kinds(w.writes, 'create')[0][1], 'ch-' + C.free1 + '-3');
  const show = w.writes.find(([k, cid]) => k === 'overwrite.edit' && cid === C.listen2);
  assert.equal(show[3].ViewChannel, true);
  assert(!touches(w.writes, untouchable));

  w.writes.length = 0;
  w.leaveAll();
  await bot.syncListenOnlyChannels(w.guild);
  assert.equal(kinds(w.writes, 'delete').length, 2);
  assert(!kinds(w.writes, 'delete').some(([, cid]) => cid === C.free1));
  assert.deepEqual(w.writes.find(([k, cid]) => k === 'overwrite.edit' && cid === C.listen2)[3], { ViewChannel: false });
  assert(!touches(w.writes, untouchable));
});

test('フリーチャット: 2から3へ移ったら空いた2を消し、3の下に4を作る（改名しない）', async () => {
  bot.__setManualVerified([]);
  const w = world();
  const byName = (n) => [...w.channels.values()].find((c) => c.name === 'ch-' + C.free1 + '-' + n);
  await bot.syncListenOnlyChannels(w.guild);
  w.join('free1', 'u1');
  await bot.syncListenOnlyChannels(w.guild);
  const a = byName(2);
  a.members.set('u2', { id: 'u2', user: { bot: false } });
  await bot.syncListenOnlyChannels(w.guild);
  const b = byName(3);
  a.members.delete('u2');
  b.members.set('u2', { id: 'u2', user: { bot: false } });
  w.writes.length = 0;
  await bot.syncListenOnlyChannels(w.guild);
  assert.equal(kinds(w.writes, 'setName').length, 0, '改名しない');
  assert.deepEqual(kinds(w.writes, 'delete').map(([, cid]) => cid), [a.id]);
  assert.equal(kinds(w.writes, 'create')[0][1], 'ch-' + C.free1 + '-4');
  const base = w.channels.get(C.free1);
  const c = byName(4);
  assert(base.position < b.position && b.position < c.position, `order: ${base.position} ${b.position} ${c.position}`);
  assert.deepEqual(w.writes.find(([k, cid]) => k === 'overwrite.edit' && cid === C.listen2)[3], { ViewChannel: false });
  assert.equal(w.writes.find(([k, cid]) => k === 'overwrite.edit' && cid === C.listen3)[3].ViewChannel, true);
  w.writes.length = 0;
  await bot.syncListenOnlyChannels(w.guild);
  assert.deepEqual(w.writes, [], '変化が無ければ何もしない');
});

test('フリーチャット: 記録が消えた番号付きVCも引き取って整理する（2が2つあっても直る）', async () => {
  bot.__setManualVerified([]);
  const w = world();
  await bot.syncListenOnlyChannels(w.guild);
  // 記録に無い「ch-<1>-2」を2つ、同じカテゴリーに置く
  for (const cid of ['300000000000000071', '300000000000000072']) {
    await w.guild.channels.create({ name: 'ch-' + C.free1 + '-2', parent: 'cat' });
  }
  bot.__store().data.managedFree = {};
  w.writes.length = 0;
  await bot.syncListenOnlyChannels(w.guild);
  assert.equal(kinds(w.writes, 'delete').length, 2, '空なので両方削除');
  assert(!kinds(w.writes, 'delete').some(([, cid]) => cid === C.free1));
});

test('フリーチャット: 1が検証で止まっていれば何もしない', async () => {
  bot.__setManualVerified(['free1']);
  const w = world();
  w.join('free1', 'u1');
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

test('MBTIロール: 同名の安全なロールは使い、無いものだけ権限なしで作る（2回目は作らない）', async () => {
  const { Collection: Col } = require('discord.js');
  const mk = (rid, name, position, perms = 0n) => ({ id: rid, name, position, managed: false, permissions: new PermissionsBitField(perms) });
  const roles = new Col();
  roles.set(id(500), mk(id(500), 'INTJ', 1));
  roles.set(id(501), mk(id(501), 'ENFP', 2, P.Administrator)); // 危険な権限 → 使わない
  const created = [];
  let n = 600;
  const guild = {
    id: G,
    members: { me: { roles: { highest: { position: 50 } } } },
    roles: {
      cache: roles,
      fetch: async () => roles,
      create: async (opts) => { created.push(opts); const r = mk(id(n++), opts.name, 1); roles.set(r.id, r); return r; },
    },
  };
  await bot.ensureMbtiRoles(guild);
  assert.equal(created.length, 15);
  assert(created.every((o) => Array.isArray(o.permissions) && o.permissions.length === 0 && !o.mentionable && !o.hoist));
  assert(created.some((o) => o.name === 'ENFP'));
  assert(!created.some((o) => o.name === 'INTJ'));
  assert.equal(bot.__store().data.mbtiRoles.INTJ, id(500));
  await bot.ensureMbtiRoles(guild);
  assert.equal(created.length, 15);
});
