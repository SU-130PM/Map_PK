/** V3.1 结算收紧规则检查：node scripts/test-v31.mjs */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');

const r30 = E.makeRules('v30');
const r31 = E.makeRules('v31');
assert.equal(r30.provinceScoreCap, 3);
assert.equal(r30.regionScoreCap, 4);
assert.equal(r31.provinceScoreCap, 2, 'V3.1 省份上限应为 2');
assert.equal(r31.regionScoreCap, 3, 'V3.1 区域分上限应为 3');
assert.equal(r31.marketPairScoreMin, 2, 'V3.1 产销战略分应需要至少 2 组');
assert.equal(r30.marketPairScoreMin, 1, 'V3.0 产销战略分仍从 1 组开始');
assert.equal(r31.resources, true, 'V3.1 应继承 V3.0 资源');
console.log('V3.1 scoring unit checks passed');
