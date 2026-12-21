/** 剧情模式 1208：金南宋时期七方、蒙古无首都与金门归属。node scripts/test-story-1208.mjs */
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
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '1208');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

ok(raw && raw.title === '1208' && raw.name === '1208', '剧本只叫 1208');
ok(sc.factions.map((f) => f.name).join(',') === '蒙古,西辽,南宋,金,大理,西夏,吐蕃', '七方顺序与名称');
ok(sc.colors.join(',') === 'red,cyan,blue,gold,green,purple,brown', '七方颜色与蒙古红方');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '地级市无冲突且名称可解析');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.blue === 167 && counts.gold === 124 && counts.green === 18 && counts.purple === 16 && counts.brown === 17 && counts.cyan === 22 && counts.red === 6, '七方开局数量');
ok(Object.keys(sc.owners).length === 370 && g.ids.length - Object.keys(sc.owners).length === 21, '370 城、21 中立');
const expected = {
  杭州: 'blue', 金门: 'blue', 连江: 'blue', 上海: 'blue', 香港: 'blue', 澳门: 'blue', 信阳: 'blue', 汉中: 'blue', 安康: 'blue', 百色: 'blue',
  北京: 'gold', 沈阳: 'gold', 长春: 'gold', 哈尔滨: 'gold', 西安: 'gold', 延安: 'gold', 商洛: 'gold', 南阳: 'gold', 兰州: 'gold', 天水: 'gold', 固原: 'gold',
  大理: 'green', 凉山: 'green', 攀枝花: 'green', 黔西南: 'green',
  银川: 'purple', 武威: 'purple', 张掖: 'purple', 酒泉: 'purple', 榆林: 'purple', 西宁: 'purple', 海东: 'purple', 巴彦淖尔: 'purple',
  拉萨: 'brown', 迪庆: 'brown', 甘南: 'brown',
  喀什: 'cyan', 阿勒泰: 'red', 北屯: 'red', 锡林郭勒盟: 'red', 呼伦贝尔: 'red', 包头: 'red', 乌兰察布: 'red'
};
for (const [name, color] of Object.entries(expected)) ok(sc.owners[by[name].id] === color, `${name} 归 ${color}`);
for (const name of ['台北', '高雄', '台东', '澎湖', '三沙']) ok(!sc.owners[by[name].id], `${name} 不参与`);
ok(sc.noCapitalFactions.join() === 'red,cyan', '蒙古、西辽为无首都势力');
ok(!sc.capitals.red && !sc.capitals.cyan && sc.capitals.blue === by['杭州'].id && sc.capitals.gold === by['北京'].id && sc.capitals.green === by['大理'].id && sc.capitals.purple === by['银川'].id && sc.capitals.brown === by['拉萨'].id, '五国首都');

const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const s = E.newStoryGame(g, { rules, players: sc.colors, first: sc.colors[0], story: sc });
ok(s.order.join() === 'red,cyan,blue,gold,green,purple,brown', '蒙古、西辽一二次序');
ok(s.players.red.capital === null && s.players.red.pendingCapital && s.players.red.initialCapital, '蒙古开局无首都且待选');
ok(s.players.cyan.capital === null && s.players.cyan.pendingCapital && s.players.cyan.initialCapital, '西辽开局无首都且待选');
ok(s.current === 'red' && s.mustChoose === 'red', '蒙古一位先手，开局先选首都');
for (const p of s.order) {
  const owned = g.ids.filter((id) => s.owner[id] === p);
  ok(owned.every((id) => s.supplied[id]), `${p} 开局全境补给`);
}
s.current = 'red'; s.mustChoose = 'red';
const pick = E.chooseCapital(s, 'red', by['锡林郭勒盟'].id);
ok(pick.ok && s.players.red.capital === by['锡林郭勒盟'].id && !s.players.red.pendingCapital && !s.players.red.initialCapital, '蒙古可自选首都');
ok(g.ids.filter((id) => s.owner[id] === 'red').every((id) => s.supplied[id]), '蒙古五块用草原补给通道保持连通');
s.current = 'cyan'; s.mustChoose = 'cyan';
const pickC = E.chooseCapital(s, 'cyan', by['喀什'].id);
ok(pickC.ok && s.players.cyan.capital === by['喀什'].id && !s.players.cyan.pendingCapital && !s.players.cyan.initialCapital, '西辽可自选首都');
ok(g.ids.filter((id) => s.owner[id] === 'cyan').every((id) => s.supplied[id]), '西辽选定首都后全境补给');
const sPlayer = E.newStoryGame(g, { rules, players: ['red', ...sc.colors.filter((c) => c !== 'red')], first: 'red', story: sc });
ok(sPlayer.mustChoose === 'red', '玩家选蒙古时开局立即选都');
console.log('Story 1208 unit tests passed: ' + passed);


