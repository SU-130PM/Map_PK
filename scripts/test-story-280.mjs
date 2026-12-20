/** 剧情模式 -280：战国七雄地图、首都与七方开局。node scripts/test-story-280.mjs */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'story-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '-280');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

ok(raw && raw.title === '-280' && raw.name === '-280', '剧本只叫 -280');
ok(sc.factions.length === 7, '七国势力数');
ok(new Set(sc.colors).size === 7, '七国颜色唯一');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '七国地级市无冲突且名称可解析');
const counts = { blue: 0, red: 0, green: 0, gold: 0, brown: 0, purple: 0, cyan: 0 };
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]]++;
ok(counts.blue === 42 && counts.red === 68 && counts.green === 19 && counts.gold === 15 && counts.brown === 9 && counts.purple === 9 && counts.cyan === 22, '七国开局数量');
ok(Object.keys(sc.owners).length === 184 && g.ids.length - Object.keys(sc.owners).length === 207, '七国共 184 城、207 中立');
const expected = {
  咸阳: 'blue', 南阳: 'blue', 重庆: 'blue', 渭南: 'blue', 铜川: 'blue', 兰州: 'blue', 眉山: 'blue', 张家界: 'blue', 湘西: 'blue',
  郑州: 'purple', 晋城: 'purple', 济源: 'purple',
  邯郸: 'gold', 衡水: 'gold', 徐州: 'green', 连云港: 'green', 沧州: 'green', 菏泽: 'green',
  马鞍山: 'red', 六安: 'red', 信阳: 'red', 周口: 'red', 上海: 'red', 无锡: 'red', 抚州: 'red',
  开封: 'brown', 运城: 'brown', 北京: 'cyan', 赤峰: 'cyan', 大连: 'cyan', 抚顺: 'cyan'
};
for (const [name, color] of Object.entries(expected)) {
  ok(sc.owners[by[name].id] === color, `${name} 归 ${color}`);
}
for (const name of ['拉萨', '台北', '昆明', '贵阳', '广州', '杭州', '福州', '长春', '哈尔滨', '银川', '西宁', '乌鲁木齐', '三亚', '鄂尔多斯', '甘南', '阿坝']) {
  ok(!sc.owners[by[name].id], `${name} 保持中立`);
}
for (const [color, capId] of Object.entries(sc.capitals)) {
  ok(capId && sc.owners[capId] === color, `${color} 首都有效`);
}
ok(sc.capitals.blue === by['咸阳'].id && sc.capitals.red === by['荆州'].id && sc.capitals.green === by['淄博'].id && sc.capitals.gold === by['邯郸'].id && sc.capitals.brown === by['开封'].id && sc.capitals.purple === by['郑州'].id && sc.capitals.cyan === by['北京'].id, '七国首都');

const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const s = E.newStoryGame(g, { rules, players: sc.colors, first: sc.colors[0], story: sc });
ok(s.order.join() === 'blue,red,green,gold,brown,purple,cyan', '七国开局顺序');
for (const p of s.order) {
  ok(s.players[p].capital === sc.capitals[p], `${p} 首都正确`);
  ok(s.supplied[sc.capitals[p]], `${p} 首都补给正常`);
  ok(s.players[p].gold === s.rules.goldCap, `${p} 开局金币给满`);
  const owned = g.ids.filter((id) => s.owner[id] === p);
  ok(owned.every((id) => s.supplied[id]), `${p} 全境开局补给正常`);
}
ok(sc.supplyLinks.length === 1 && s.storySupplyExtra[by['运城'].id].includes(by['焦作'].id), '魏国河东—河内历史通道生效');
console.log('Story -280 unit tests passed: ' + passed);

