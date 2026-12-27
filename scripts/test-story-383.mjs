/** 剧情模式 383：前秦、东晋、吐谷浑、高句丽、高昌、龟兹、于阗。node scripts/test-story-383.mjs */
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
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '383');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
ok(raw && raw.title === '383' && raw.name === '383', '剧本只叫 383');
ok(sc.factions.map((f) => f.name).join(',') === '前秦,东晋,吐谷浑,高句丽,龟兹,于阗', '六方顺序与名称');
ok(sc.colors.join(',') === 'red,green,brown,purple,cyan,blue', '六方颜色');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '地级市无冲突且名称可解析');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.red === 179 && counts.green === 129 && counts.brown === 8 && counts.purple === 3 && counts.cyan === 1 && counts.blue === 1, '六方开局数量');
ok(Object.keys(sc.owners).length === 321 && g.ids.length - Object.keys(sc.owners).length === 70, '321 城、70 中立');
ok(sc.noCapitalFactions.join() === 'brown', '吐谷浑自选王庭驻地');
ok(sc.capitals.purple === by['通化'].id && sc.capitals.red === by['西安'].id && sc.capitals.green === by['南京'].id && !sc.capitals.brown && sc.capitals.cyan === by['阿克苏'].id && sc.capitals.blue === by['和田'].id, '五国首都');
const expected = {
  北京: 'red', 西安: 'red', 成都: 'red', 昆明: 'red', 贵阳: 'red', 襄阳: 'red', 十堰: 'red', 随州: 'red', 呼和浩特: 'red', 阿拉善盟: 'red', 朝阳: 'red',
  南京: 'green', 杭州: 'green', 广州: 'green', 武汉: 'green', 荆州: 'green', 宜昌: 'green', 恩施: 'green', 神农架: 'green', 荆门: 'green', 海口: 'green', 金门: 'green', 连江: 'green', 香港: 'green', 澳门: 'green',
  沈阳: 'red', 通化: 'purple', 白山: 'purple', 辽源: 'purple',
  长春: 'neutral', 吉林: 'neutral',
  海南州: 'brown', 巴州: 'brown', 铁门关: 'brown',
  吐鲁番: 'red', 哈密: 'red',
  阿克苏: 'cyan',
  和田: 'blue',
  拉萨: 'neutral', 哈尔滨: 'neutral', 台北: 'neutral', 三沙: 'neutral', 锡林郭勒盟: 'neutral', 乌鲁木齐: 'neutral', 喀什: 'neutral'
};
for (const [name, color] of Object.entries(expected)) ok((sc.owners[by[name].id] || 'neutral') === color, `${name} 归 ${color}`);
const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const s = E.newStoryGame(g, { rules, players: sc.colors, first: sc.colors[0], story: sc });
for (const p of s.order) {
  const owned = g.ids.filter((id) => s.owner[id] === p);
  ok(owned.every((id) => s.supplied[id]), `${p} 开局全境补给`);
}
ok(E.storyApBonus(s, 'red') === 2 && E.storyApBonus(s, 'green') === 2, '前秦 +2 AP、东晋 +2 AP');
s.current = 'brown'; s.mustChoose = 'brown';
const pickId = g.ids.find((id) => s.owner[id] === 'brown');
ok(E.chooseCapital(s, 'brown', pickId).ok, '吐谷浑开局自选首都');
ok(g.ids.filter((id) => s.owner[id] === 'brown').every((id) => s.supplied[id]), '吐谷浑选都后全境补给');
ok(globalThis.window.STORY_DATA.scenarios.map((x) => x.id).join(',') === '-280,-206,200,262,327,383,384/6,386/12,395/12,409,449,572,619/4,639/12,669,756,943,1111,1208,1363,1644/9,1920/7,1926/7,1937/7,1940/8,1948/9,1949/4,2026', '剧本下拉按数字递增');
console.log('Story 383 unit tests passed: ' + passed);
