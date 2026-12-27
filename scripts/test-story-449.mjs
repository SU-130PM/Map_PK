/** 剧情模式 449：北魏、宋、吐谷浑、柔然、嚈哒、高句丽。node scripts/test-story-449.mjs */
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
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '449');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
ok(raw && raw.title === '449' && raw.name === '449', '剧本只叫 449');
ok(sc.factions.map((f) => f.name).join(',') === '北魏,宋,吐谷浑,柔然,嚈哒,高句丽', '六方顺序与名称');
ok(sc.colors.join(',') === 'gold,green,cyan,pink,purple,blue', '六方颜色');
ok(sc.conflicts.length === 0 && sc.missing.length === 0, '地级市无冲突且名称可解析');
ok(sc.noCapitalFactions.join(',') === 'cyan,pink,blue', '吐谷浑、柔然与高句丽自选据点');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.gold === 86 && counts.green === 210 && counts.cyan === 9 && counts.pink === 15 && counts.purple === 7 && counts.blue === 13, '六方开局数量');
ok(Object.keys(sc.owners).length === 340 && g.ids.length - Object.keys(sc.owners).length === 51, '340 城、51 中立');
ok(!sc.capitals.pink && !sc.capitals.blue && sc.capitals.gold === by['大同'].id && sc.capitals.green === by['南京'].id && !sc.capitals.cyan && sc.capitals.purple === by['喀什'].id, '三国首都，吐谷浑、柔然与高句丽自选据点');
const expected = {
  大同: 'gold', 巴州: 'gold', 洛阳: 'gold', 铁门关: 'gold', 吐鲁番: 'pink',
  成都: 'green', 汉中: 'green', 武汉: 'green', 安康: 'green', 南阳: 'green', 周口: 'green', 驻马店: 'green', 信阳: 'green',
  合肥: 'green', 徐州: 'green', 济南: 'green', 青岛: 'green', 临沂: 'green', 济宁: 'green',
  海南州: 'cyan', 阿坝: 'cyan', 喀什: 'purple',
  沈阳: 'blue', 辽阳: 'blue', 铁岭: 'blue', 鞍山: 'blue', 营口: 'blue', 大连: 'blue', 通化: 'blue', 辽源: 'blue',
  乌鲁木齐: 'pink', 锡林郭勒盟: 'pink',
  盘锦: 'neutral', 阜新: 'neutral', 长春: 'neutral', 哈尔滨: 'neutral', 拉萨: 'neutral', 台北: 'neutral', 三沙: 'neutral'
};
for (const [name, color] of Object.entries(expected)) ok((sc.owners[by[name].id] || 'neutral') === color, `${name} 归 ${color}`);
for (const r of D.regions.filter((r) => ['安徽省', '江苏省'].includes(r.prov))) ok(sc.owners[r.id] === 'green', `${r.short} 归宋`);
ok(globalThis.window.STORY_DATA.scenarios.map((x) => x.id).join(',') === '-280,-206,200,262,327,383,384/6,386/12,395/12,409,449,572,619/4,639/12,669,756,943,1111,1208,1363,1644/9,1920/7,1926/7,1937/7,1940/8,1948/9,1949/4,2026', '剧本下拉按年月递增');
console.log('Story 449 unit tests passed: ' + passed);
