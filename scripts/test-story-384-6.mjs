/** 剧情模式 384/6：前秦西域峰值、东晋、后燕、后秦、西燕、吐谷浑、高句丽。node scripts/test-story-384-6.mjs */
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
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '384/6');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
ok(raw && raw.title === '384/6' && raw.name === '384/6', '剧本只叫 384/6');
ok(sc.factions.map((f) => f.name).join(',') === '前秦,东晋,后燕,后秦,西燕,吐谷浑,高句丽', '七方顺序与名称');
ok(sc.colors.join(',') === 'red,green,blue,gold,cyan,brown,purple', '七方颜色');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '地级市无冲突且名称可解析');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.red === 137 && counts.green === 157 && counts.blue === 18 && counts.gold === 4 && counts.cyan === 1 && counts.brown === 6 && counts.purple === 3, '七方开局数量');
ok(Object.keys(sc.owners).length === 326 && g.ids.length - Object.keys(sc.owners).length === 65, '326 城、65 中立');
ok(sc.noCapitalFactions.join() === 'brown', '吐谷浑自选王庭驻地');
ok(sc.capitals.purple === by['通化'].id && sc.capitals.red === by['西安'].id && sc.capitals.green === by['南京'].id && sc.capitals.blue === by['郑州'].id && sc.capitals.gold === by['铜川'].id && sc.capitals.cyan === by['渭南'].id && !sc.capitals.brown, '六国首都');
const expected = {
  郑州: 'blue', 北京: 'blue', 锦州: 'blue', 朝阳: 'blue', 西安: 'red', 成都: 'red', 汉中: 'red', 呼和浩特: 'red', 阿拉善盟: 'red', 吐鲁番: 'red', 哈密: 'red', 巴州: 'red', 阿克苏: 'red', 克州: 'red', 喀什: 'red', 和田: 'red', 阿拉尔: 'red', 图木舒克: 'red', 铁门关: 'red', 昆玉: 'red',
  南京: 'green', 杭州: 'green', 广州: 'green', 武汉: 'green', 荆州: 'green', 襄阳: 'green', 十堰: 'green', 随州: 'green', 昆明: 'green', 贵阳: 'green', 海口: 'green', 金门: 'green', 连江: 'green', 香港: 'green', 澳门: 'green',
  石家庄: 'blue', 保定: 'blue',
  铜川: 'gold', 延安: 'gold', 庆阳: 'gold', 平凉: 'gold',
  渭南: 'cyan',
  海西: 'brown', 海北: 'brown', 海南州: 'brown', 黄南: 'brown', 果洛: 'brown', 玉树: 'brown',
  沈阳: 'red', 通化: 'purple', 白山: 'purple', 辽源: 'purple',
  长春: 'neutral', 吉林: 'neutral', 乌鲁木齐: 'neutral',
  拉萨: 'neutral', 哈尔滨: 'neutral', 台北: 'neutral', 三沙: 'neutral', 锡林郭勒盟: 'neutral'
};
for (const [name, color] of Object.entries(expected)) ok((sc.owners[by[name].id] || 'neutral') === color, `${name} 归 ${color}`);
const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const s = E.newStoryGame(g, { rules, players: sc.colors, first: sc.colors[0], story: sc });
for (const p of s.order) {
  const owned = g.ids.filter((id) => s.owner[id] === p);
  ok(owned.every((id) => s.supplied[id]), `${p} 开局全境补给`);
}
s.current = 'brown'; s.mustChoose = 'brown';
const pickId = g.ids.find((id) => s.owner[id] === 'brown');
ok(E.chooseCapital(s, 'brown', pickId).ok, '吐谷浑开局自选首都');
ok(g.ids.filter((id) => s.owner[id] === 'brown').every((id) => s.supplied[id]), '吐谷浑选都后全境补给');
ok(globalThis.window.STORY_DATA.scenarios.map((x) => x.id).join(',') === '-280,-206,200,262,327,383,384/6,386/12,395/12,409,449,572,619/4,639/12,669,756,943,1111,1208,1363,1644/9,1920/7,1926/7,1937/7,1940/8,1948/9,1949/4,2026', '剧本下拉按年月递增');
console.log('Story 384/6 unit tests passed: ' + passed);

