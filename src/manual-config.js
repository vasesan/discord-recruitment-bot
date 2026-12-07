'use strict';
// 手動構成モード: 運営者が作ったチャンネル・ロールのIDを読み、読み取りだけで検証する。
// このファイルは Discord への作成・更新・削除・付与を一切行わない。
const fs = require('node:fs');
const { ChannelType: T, PermissionFlagsBits: P } = require('discord.js');

const ID = /^\d{17,20}$/;

// 用途ごとに許すチャンネル種別
const CHANNEL_KINDS = {
  recruit: [T.GuildText, T.GuildAnnouncement],
  staff: [T.GuildText],
  notice: [T.GuildText, T.GuildAnnouncement],
  support: [T.GuildForum],
  music: [T.GuildText, T.GuildVoice],
  free1: [T.GuildVoice], free2: [T.GuildVoice], free3: [T.GuildVoice],
  listen1: [T.GuildText], listen2: [T.GuildText], listen3: [T.GuildText],
  room: [T.GuildVoice], limited: [T.GuildVoice], extra1: [T.GuildVoice], extra2: [T.GuildVoice],
};
const OPTIONAL_CHANNELS = ['free2', 'free3'];
const ROLE_KEYS = ['member', 'admin', 'valorant', 'r6s', 'mahjong', 'splatoon', 'minecraft', 'overwatch', 'apex', 'madamis', 'other', 'drinking',
  // MBTI診断の結果ロール（mbtiINTJ など16個。無いタイプはロール付与なし）
  ...[...'EI'].flatMap((a) => [...'SN'].flatMap((b) => [...'TF'].flatMap((c) => [...'JP'].map((d) => 'mbti' + a + b + c + d))))];
// Bot が人に付けるロール。危険な権限が付いていたら付与しない。
const GRANTABLE_ROLE_KEYS = ROLE_KEYS.filter((key) => key !== 'admin');
const DANGEROUS = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'ManageMessages', 'ManageThreads',
  'ManageNicknames', 'ManageGuildExpressions', 'ManageEvents', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MentionEveryone',
  'MoveMembers', 'MuteMembers', 'DeafenMembers', 'ViewAuditLog', 'ViewGuildInsights'];

function dangerousPermissions(role) {
  return DANGEROUS.filter((name) => P[name] !== undefined && role.permissions.has(P[name], false));
}

function optionalId(value, where) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !ID.test(value)) throw Error(where + ' のIDが不正です');
  return value;
}

// JSON（手書き）を検証し、index.js が使う平らな cfg に変換する
function parse(raw) {
  if (!raw || raw.mode !== 'manual') throw Error('mode は "manual" にしてください');
  const guildId = optionalId(raw.guildId, 'guildId');
  const bot = optionalId(raw.bot, 'bot');
  if (!guildId || !bot) throw Error('guildId と bot は必須です');
  const cfg = { mode: 'manual', manual: true, ready: true, guildId, bot };
  const channels = raw.channels || {};
  for (const key of Object.keys(channels)) if (!CHANNEL_KINDS[key]) throw Error('未知のチャンネル用途: ' + key);
  for (const key of Object.keys(CHANNEL_KINDS)) cfg[key] = optionalId(channels[key], 'channels.' + key);
  const roles = raw.roles || {};
  for (const key of Object.keys(roles)) if (!ROLE_KEYS.includes(key)) throw Error('未知のロール用途: ' + key);
  for (const key of ROLE_KEYS) cfg[key] = optionalId(roles[key], 'roles.' + key);
  const support = raw.support || {};
  cfg.supportResolvedTag = optionalId(support.resolvedTag, 'support.resolvedTag');
  cfg.supportAdmins = (support.admins || []).map((admin, i) => ({
    userId: optionalId(admin?.userId, `support.admins[${i}].userId`),
    inProgressTag: optionalId(admin?.inProgressTag, `support.admins[${i}].inProgressTag`),
  }));
  if (cfg.supportAdmins.some((admin) => !admin.userId)) throw Error('support.admins の userId は必須です');
  cfg.owner = cfg.supportAdmins[0]?.userId || null;
  const used = new Map();
  for (const key of [...Object.keys(CHANNEL_KINDS), ...ROLE_KEYS]) {
    if (!cfg[key]) continue;
    if (used.has(cfg[key]) && !(key === 'music' || used.get(cfg[key]) === 'music')) {
      throw Error(`${used.get(cfg[key])} と ${key} に同じIDが指定されています`);
    }
    used.set(cfg[key], key);
  }
  return cfg;
}

function load(file) {
  if (!fs.existsSync(file)) return null;
  return parse(JSON.parse(fs.readFileSync(file, 'utf8')));
}

// サーバー内で照合する（読み取りのみ）。problems に入った用途の機能は止める。
async function verify(guild, cfg) {
  const problems = [];
  const add = (key, message) => problems.push({ key, message });
  if (guild.id !== cfg.guildId) {
    add('guild', 'サーバーIDが設定と一致しません');
    return { problems, disabled: new Set(['guild']) };
  }
  await guild.channels.fetch();
  await guild.roles.fetch();
  const me = guild.members.me || await guild.members.fetchMe();
  for (const [key, kinds] of Object.entries(CHANNEL_KINDS)) {
    if (!cfg[key]) continue;
    const channel = guild.channels.cache.get(cfg[key]);
    // フリーチャット2・3は Bot が空いたときに削除するので、無くても問題にしない
    if (!channel) { if (!OPTIONAL_CHANNELS.includes(key)) add(key, `チャンネル ${cfg[key]} が見つかりません`); continue; }
    if (!kinds.includes(channel.type)) add(key, `チャンネル ${cfg[key]} の種類が用途と合いません`);
  }
  if (cfg.support) {
    const forum = guild.channels.cache.get(cfg.support);
    const tags = new Set((forum?.availableTags || []).map((tag) => tag.id));
    if (cfg.supportResolvedTag && forum && !tags.has(cfg.supportResolvedTag)) add('support', '解決済みタグが見つかりません');
    for (const admin of cfg.supportAdmins) {
      if (admin.inProgressTag && forum && !tags.has(admin.inProgressTag)) add('support', `対応中タグ ${admin.inProgressTag} が見つかりません`);
    }
  }
  for (const key of ROLE_KEYS) {
    if (!cfg[key]) continue;
    const role = guild.roles.cache.get(cfg[key]);
    if (!role) { add(key, `ロール ${cfg[key]} が見つかりません`); continue; }
    if (role.managed) add(key, `ロール ${cfg[key]} は連携ロールなので使えません`);
    if (GRANTABLE_ROLE_KEYS.includes(key)) {
      const danger = dangerousPermissions(role);
      if (danger.length) add(key, `ロール ${cfg[key]} に付与できない権限があります: ${danger.join(', ')}`);
      if (role.position >= me.roles.highest.position) add(key, `ロール ${cfg[key]} が Bot のロールより上にあります`);
    }
  }
  return { problems, disabled: new Set(problems.map((problem) => problem.key)) };
}

function report(result) {
  if (!result.problems.length) return '手動構成: すべてのIDを確認しました';
  return '手動構成: 次の機能を停止します\n' + result.problems.map((p) => `- ${p.key}: ${p.message}`).join('\n');
}

module.exports = { parse, load, verify, report, dangerousPermissions, CHANNEL_KINDS, ROLE_KEYS };
