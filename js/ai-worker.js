/* 高难度 AI Worker：只承载本地高难度 MCTS，主线程负责状态与渲染。 */
var window = self;
importScripts('../data/game-data.js', './engine.js', './ai.js');

const E = self.Engine;
const AI = self.AI;
const DATA = self.GAME_DATA;
const graphs = new Map();

function graphFor(options) {
  const sea = !!(options && options.sea);
  const sar = !!(options && options.sar);
  const key = (sea ? '1' : '0') + '|' + (sar ? '1' : '0');
  if (!graphs.has(key)) graphs.set(key, E.buildGraph(DATA, { sea, sar }));
  return graphs.get(key);
}

self.onmessage = (ev) => {
  const m = ev.data || {};
  try {
    const state = m.state;
    if (!state) throw new Error('worker 收到空状态');
    state.g = graphFor(m.options);
    state._cache = {};
    const action = AI.chooseAction(state, m.p, m.style, 'high', !!m.openInfo);
    self.postMessage({ id: m.id, action });
  } catch (err) {
    self.postMessage({ id: m.id, error: String((err && err.message) || err || 'worker 失败') });
  }
};
