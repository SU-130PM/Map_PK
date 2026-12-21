/** 剧情模式 384：前秦西域峰值、东晋、吐谷浑、高句丽。node scripts/test-story-384.mjs */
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
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '384');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
ok(raw && raw.title === '384' && raw.name === '384', '剧本只叫 384');
ok(sc.factions.map((f) => f.name).join(',') === '前秦,东晋,吐谷浑,高句丽', '四方顺序与名称');
ok(sc.colors.join(',') === 'red,green,brown,purple', '四方颜色');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '地级市无冲突且名称可解析');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.red === 190 && counts.green === 129 && counts.brown === 6 && counts.purple === 19, '四方开局数量');
ok(Object.keys(sc.owners).length === 344 && g.ids.length - Object.keys(sc.owners).length === 47, '344 城、47 中立');
ok(sc.noCapitalFactions.join() === 'purple', '高句丽为无首都势力');
ok(!sc.capitals.purple && sc.capitals.red === by['西安'].id && sc.capitals.green === by['南京'].id && sc.capitals.brown === by['海南州'].id, '三国首都');
const expected = {
  北京: 'red', 西安: 'red', 成都: 'red', 昆明: 'red', 贵阳: 'red', 襄阳: 'red', 十堰: 'red', 随州: 'red', 呼和浩特: 'red', 朝阳: 'red', 吐鲁番: 'red', 哈密: 'red', 阿克苏: 'red', 和田: 'red', 巴州: 'red', 铁门关: 'red', 乌鲁木齐: 'red', 喀什: 'red',
  南京: 'green', 杭州: 'green', 广州: 'green', 武汉: 'green', 荆州: 'green', 宜昌: 'green', 恩施: 'green', 神农架: 'green', 荆门: 'green', 海口: 'green', 金门: 'green', 连江: 'green', 香港: 'green', 澳门: 'green',
  沈阳: 'purple', 长春: 'purple',
  海西: 'brown', 海北: 'brown', 海南州: 'brown', 黄南: 'brown', 果洛: 'brown', 玉树: 'brown',
  拉萨: 'neutral', 哈尔滨: 'neutral', 台北: 'neutral', 三沙: 'neutral', 阿拉善盟: 'neutral', 锡林郭勒盟: 'neutral'
};
for (const [name, color] of Object.entries(expected)) ok((sc.owners[by[name].id] || 'neutral') === color, `${name} 归 ${color}`);
const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const s = E.newStoryGame(g, { rules, players: sc.colors, first: sc.colors[0], story: sc });
for (const p of s.order) {
  const owned = g.ids.filter((id) => s.owner[id] === p);
  ok(owned.every((id) => s.supplied[id]), `${p} 开局全境补给`);
}
ok(E.storyApBonus(s, 'red') === 2 && E.storyApBonus(s, 'green') === 1, '前秦 +2 AP、东晋 +1 AP');
s.current = 'purple'; s.mustChoose = 'purple';
const pickId = g.ids.find((id) => s.owner[id] === 'purple');
ok(E.chooseCapital(s, 'purple', pickId).ok, '高句丽开局自选首都');
ok(g.ids.filter((id) => s.owner[id] === 'purple').every((id) => s.supplied[id]), '高句丽选都后全境补给');
ok(globalThis.window.STORY_DATA.scenarios.map((x) => x.id).join(',') === '-280,262,384,572,1208', '剧本下拉按数字递增');
console.log('Story 384 unit tests passed: ' + passed);
