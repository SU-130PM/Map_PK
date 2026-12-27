/** 剧情模式 572：北齐、北周、南陈、吐谷浑、突厥、高句丽、西梁。node scripts/test-story-572.mjs */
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
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '572');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

ok(raw && raw.title === '572' && raw.name === '572', '剧本只叫 572');
ok(sc.factions.map((f) => f.name).join(',') === '北齐,北周,南陈,吐谷浑,突厥,高句丽,西梁', '七方顺序与名称');
ok(sc.colors.join(',') === 'blue,gold,green,brown,red,purple,cyan', '七方颜色');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '地级市无冲突且名称可解析');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.blue === 81 && counts.gold === 89 && counts.green === 121 && counts.brown === 8 && counts.red === 28 && counts.purple === 13 && counts.cyan === 4, '七方开局数量');
ok(Object.keys(sc.owners).length === 344 && g.ids.length - Object.keys(sc.owners).length === 47, '344 城、47 中立');
ok(sc.noCapitalFactions.join() === 'red,purple', '突厥和高句丽为无首都势力');
ok(!sc.capitals.red && !sc.capitals.purple && sc.capitals.blue === by['邯郸'].id && sc.capitals.gold === by['西安'].id && sc.capitals.green === by['南京'].id && sc.capitals.brown === by['海南州'].id && sc.capitals.cyan === by['荆州'].id, '五国首都');
const expected = {
  北京: 'blue', 邯郸: 'blue', 太原: 'blue', 洛阳: 'blue', 呼和浩特: 'blue', 锦州: 'blue', 徐州: 'blue', 合肥: 'blue',
  西安: 'gold', 南阳: 'gold', 成都: 'gold', 昆明: 'gold', 贵阳: 'gold', 西宁: 'gold', 襄阳: 'gold', 鄂尔多斯: 'gold',
  南京: 'green', 武汉: 'green', 广州: 'green', 海口: 'green', 香港: 'green', 澳门: 'green', 金门: 'green', 连江: 'green', 杭州: 'green',
  沈阳: 'purple', 大连: 'purple', 通化: 'purple', 白山: 'purple', 辽源: 'purple',
  长春: 'neutral', 吉林: 'neutral',
  海南州: 'brown', 巴州: 'brown', 铁门关: 'brown',
  乌鲁木齐: 'red', 哈密: 'red', 阿拉善盟: 'red', 锡林郭勒盟: 'red', 赤峰: 'red',
  荆州: 'cyan', 潜江: 'cyan', 天门: 'cyan', 仙桃: 'cyan',
  拉萨: 'neutral', 哈尔滨: 'neutral', 台北: 'neutral', 三沙: 'neutral'
};
for (const [name, color] of Object.entries(expected)) {
  const actual = sc.owners[by[name].id] || 'neutral';
  ok(actual === color, `${name} 归 ${color}`);
}
const neutral = D.regions.filter((r) => !sc.owners[r.id]);
ok(neutral.every((r) => ['西藏自治区', '黑龙江省', '台湾省', '吉林省'].includes(r.prov) || r.short === '三沙'), '中立地区为西藏、黑龙江、吉林、台湾及三沙');

const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const s = E.newStoryGame(g, { rules, players: sc.colors, first: sc.colors[0], story: sc });
for (const p of s.order) {
  const owned = g.ids.filter((id) => s.owner[id] === p);
  ok(owned.every((id) => s.supplied[id]), `${p} 开局全境补给`);
}
ok(E.storyApBonus(s, 'green') === 1 && E.storyApBonus(s, 'gold') === 1 && E.storyApBonus(s, 'blue') === 1, '三强按体量各 +1 AP');
for (const p of ['red', 'purple']) {
  s.current = p; s.mustChoose = p;
  const pickId = g.ids.find((id) => s.owner[id] === p);
  ok(E.chooseCapital(s, p, pickId).ok, `${p} 开局自选首都`);
  ok(g.ids.filter((id) => s.owner[id] === p).every((id) => s.supplied[id]), `${p} 选都后全境补给`);
}
ok(globalThis.window.STORY_DATA.scenarios.map((x) => x.id).join(',') === '-280,-206,200,262,327,383,384/6,386/12,395/12,409,449,572,619/4,639/12,669,756,943,1111,1208,1363,1644/9,1920/7,1926/7,1937/7,1940/8,1948/9,1949/4,2026', '剧本下拉顺序按数字递增');
console.log('Story 572 unit tests passed: ' + passed);
