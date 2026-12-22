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
ok(sc.noCapitalFactions.join(',') === 'pink,blue', '柔然与高句丽无固定首都');
const counts = {};
for (const id of Object.keys(sc.owners)) counts[sc.owners[id]] = (counts[sc.owners[id]] || 0) + 1;
ok(counts.gold === 115 && counts.green === 187 && counts.cyan === 9 && counts.pink === 14 && counts.purple === 9 && counts.blue === 7, '六方开局数量');
ok(Object.keys(sc.owners).length === 341 && g.ids.length - Object.keys(sc.owners).length === 50, '341 城、50 中立');
ok(!sc.capitals.pink && !sc.capitals.blue && sc.capitals.gold === by['大同'].id && sc.capitals.green === by['南京'].id && sc.capitals.cyan === by['海南州'].id && sc.capitals.purple === by['喀什'].id, '四国首都，柔然与高句丽无固定首都');
const expected = {
  大同: 'gold', 沈阳: 'gold', 洛阳: 'gold', 吐鲁番: 'gold', 成都: 'green', 汉中: 'green', 武汉: 'green',
  海南州: 'cyan', 阿坝: 'cyan', 巴州: 'purple', 喀什: 'purple', 通化: 'blue', 辽源: 'blue',
  乌鲁木齐: 'pink', 锡林郭勒盟: 'pink', 长春: 'neutral', 哈尔滨: 'neutral', 拉萨: 'neutral', 台北: 'neutral', 三沙: 'neutral'
};
for (const [name, color] of Object.entries(expected)) ok((sc.owners[by[name].id] || 'neutral') === color, `${name} 归 ${color}`);
ok(globalThis.window.STORY_DATA.scenarios.map((x) => x.id).join(',') === '-280,262,327,383,384/6,386/12,395/12,409,449,572,943,1208,2026', '剧本下拉按年月递增');
console.log('Story 449 unit tests passed: ' + passed);
