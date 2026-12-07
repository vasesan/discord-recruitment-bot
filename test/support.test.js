process.env.MANUAL_CONFIG_FILE = require('node:path').join(__dirname, 'no-manual-config.json');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ButtonBuilder, ButtonStyle, ActionRowBuilder } = require('discord.js');
const { supportStatusContent, supportComponentsWithout } = require('../src/index');

function notificationRows() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel('投稿を開いて返信する').setStyle(ButtonStyle.Link).setURL('https://discord.com/channels/1/2/3'),
    new ButtonBuilder().setCustomId('support-start:9').setLabel('担当者として対応開始').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('support-resolve:9').setLabel('投稿を解決済みにする').setStyle(ButtonStyle.Success),
  ).toJSON()];
}

test('サポート通知: 対応開始後は「対応開始」ボタンだけ消える', () => {
  const rows = supportComponentsWithout(notificationRows(), ['support-start:']).map((row) => row.toJSON());
  assert.deepEqual(rows[0].components.map((c) => c.label), ['投稿を開いて返信する', '投稿を解決済みにする']);
});

test('サポート通知: 解決済み後はリンクだけ残る', () => {
  const rows = supportComponentsWithout(notificationRows(), ['support-start:', 'support-resolve:']).map((row) => row.toJSON());
  assert.deepEqual(rows[0].components.map((c) => c.label), ['投稿を開いて返信する']);
});

test('サポート通知: 解決済みの文言（メンションなし・記号は無害化）', () => {
  assert.equal(supportStatusContent('さくくま', '解決済み'), '下記投稿はさくくまが解決済みです。');
  assert.equal(supportStatusContent('さくくま', '対応中'), '下記投稿はさくくまが対応中です。');
  assert.equal(supportStatusContent('a*b', '解決済み'), '下記投稿はa\\*bが解決済みです。');
  assert(!supportStatusContent('@everyone', '対応中').includes('<@'));
});
