/** 剧情模式 386/12：十方并立。node scripts/test-story-386-12.mjs */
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
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '386/12');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
ok(raw && raw.title === '386/12' && raw.name === '386/12', '剧本只叫 386/12');
ok(sc.factions.map((f) => f.name).join(',') === '前秦,后秦,后燕,西燕,东晋,后凉,北魏,西秦,吐谷浑,高句丽', '十方顺序与名称');
ok(sc.colors.join(',') === 'red,gold,blue,cyan,green,orange,pink,lime,brown,purple', '十方颜色');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '地级市无冲突且名称可解析');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.red === 2 && counts.gold === 15 && counts.blue === 25 && counts.cyan === 9 && counts.green === 225 && counts.orange === 19 && counts.pink === 8 && counts.lime === 4 && counts.brown === 6 && counts.purple === 13, '十方开局数量');
ok(Object.keys(sc.owners).length === 326 && g.ids.length - Object.keys(sc.owners).length === 65, '326 城、65 中立');
ok(sc.noCapitalFactions.join() === 'brown', '吐谷浑自选王庭驻地');
ok(sc.capitals.purple === by['通化'].id && sc.capitals.red === by['定西'].id && sc.capitals.gold === by['西安'].id && sc.capitals.blue === by['保定'].id && sc.capitals.cyan === by['长治'].id && sc.capitals.green === by['南京'].id && sc.capitals.orange === by['武威'].id && sc.capitals.pink === by['呼和浩特'].id && sc.capitals.lime === by['兰州'].id && !sc.capitals.brown, '九国首都');
const expected = {
  天水: 'gold', 定西: 'red', 陇南: 'red',
  平凉: 'gold', 庆阳: 'gold', 西安: 'gold', 铜川: 'gold', 延安: 'gold', 咸阳: 'gold', 宝鸡: 'gold', 渭南: 'gold', 榆林: 'gold', 银川: 'gold',
  北京: 'blue', 保定: 'blue', 安阳: 'blue', 德州: 'blue',
  长治: 'cyan', 太原: 'cyan', 临汾: 'cyan',
  南京: 'green', 成都: 'green', 重庆: 'green', 汉中: 'green', 郑州: 'green', 济南: 'green', 徐州: 'green', 合肥: 'green', 武汉: 'green', 昆明: 'green',
  西宁: 'orange', 海东: 'orange', 武威: 'orange', 吐鲁番: 'orange', 哈密: 'orange', 阿拉善盟: 'orange', 巴州: 'orange', 阿克苏: 'orange', 克州: 'orange', 喀什: 'orange', 和田: 'orange', 阿拉尔: 'orange', 图木舒克: 'orange', 铁门关: 'orange', 昆玉: 'orange', 兰州: 'lime',
  呼和浩特: 'pink', 包头: 'pink', 大同: 'pink', 朔州: 'pink',
  白银: 'lime', 临夏: 'lime', 甘南: 'lime',
  海南州: 'brown', 海西: 'brown', 玉树: 'brown',
  沈阳: 'purple', 通化: 'purple', 白山: 'purple', 辽源: 'purple',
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
console.log('Story 386/12 unit tests passed: ' + passed);
