/**
 * 山河对弈 · 远程联机房间服务器
 *
 * 设计：
 * - 服务端权威：客户端只发意图，engine.js 在服务端执行。
 * - 客户端已有 GAME_DATA / 地图，因此只广播动态 state，不广播 graph。
 * - 房间码 + 玩家 token；刷新页面可用 token 重连。
 * - 2/3 人、全公开信息、无账号、无公开大厅。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

// 复用现有数据与纯规则引擎。engine.js / ai.js 是 UMD，Node 可直接 require。
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'story-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const STORY_DATA = globalThis.window.STORY_DATA;
const E = require(path.join(ROOT, 'js', 'engine.js'));
const AI = require(path.join(ROOT, 'js', 'ai.js'));

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const ROOM_LIMIT = Number(process.env.ROOM_LIMIT || 5);
const TURN_MS = Number(process.env.TURN_MS || 90000);
const PICK_MS = Number(process.env.PICK_MS || 60000);
const ROOM_IDLE_MS = 10 * 60 * 1000;
const LOBBY_IDLE_MS = 60 * 1000;

const COLORS = ['red', 'blue', 'green'];
const NICK_LIMIT = 16;
const ALLOWED_ORIGINS = new Set((process.env.ORIGINS || [
  'https://su-130pm.github.io',
  'https://game.map-pk.asia',
  'http://127.0.0.1:8123',
  'http://localhost:8123',
  'http://127.0.0.1:8787',
].join(',')).split(',').map((x) => x.trim()).filter(Boolean));
const ALLOW_ANY_ORIGIN = process.env.ALLOW_ANY_ORIGIN === '1' || process.env.NODE_ENV === 'development';

const rooms = new Map();
const ipBuckets = new Map();

const now = () => Date.now();
const rid = () => crypto.randomBytes(18).toString('hex');
const code6 = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += alphabet[crypto.randomInt(0, alphabet.length)];
  return s;
};
const cleanNick = (v) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NICK_LIMIT);
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const fail = (ws, message) => send(ws, { type: 'error', message });
const sanitize = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

function allow(ip, bucket, max, ms) {
  const key = bucket + ':' + ip;
  const t = now();
  const arr = (ipBuckets.get(key) || []).filter((x) => t - x < ms);
  if (arr.length >= max) { ipBuckets.set(key, arr); return false; }
  arr.push(t); ipBuckets.set(key, arr);
  return true;
}

function clientIp(req) {
  const cf = req.headers['cf-connecting-ip'];
  const raw = Array.isArray(cf) ? cf[0] : cf;
  return raw || req.socket.remoteAddress || 'unknown';
}

function validateOptions(msg) {
  const matchType = msg.matchType === 'story' ? 'story' : 'standard';
  const maxPlayers = Number(msg.maxPlayers);
  if (![2, 3].includes(maxPlayers)) return { error: '人数只能是 2 或 3' };
  const preset = String(msg.preset || 'v21');
  if (!E.PRESETS[preset]) return { error: '未知规则版本' };
  if (matchType === 'story') {
    const raw = STORY_DATA.scenarios.find((x) => x.id === String(msg.story || ''));
    if (!raw) return { error: '未知剧情剧本' };
    const sc = E.resolveStoryScenario(D, raw);
    if (maxPlayers > sc.colors.length) return { error: `该剧本只有 ${sc.colors.length} 方可选` };
    const rounds = Number(msg.rounds);
    if (![0, 30, 50].includes(rounds)) return { error: '回合长度只能是 30、50 或不限' };
    const storyVariant = msg.storyVariant === 'a' ? 'a' : 'v1';
    return {
      options: {
        matchType, maxPlayers, preset, rounds,
        aiDifficulty: ['medium','high'].includes(msg.aiDifficulty) ? msg.aiDifficulty : 'low',
        sea: !!msg.sea,
        sar: !!msg.sar,
        story: sc.id, storyVariant, colors: sc.colors.slice(),
      },
    };
  }
  const rounds = Number(msg.rounds);
  if (![0, 30, 50].includes(rounds)) return { error: '回合长度只能是 30、50 或不限' };
  return {
    options: {
      matchType, maxPlayers, preset, rounds,
      sea: !!msg.sea,
      sar: !!msg.sar,
      colors: COLORS.slice(),
    },
  };
}

function newRoom(options, token, nick) {
  const code = code6();
  const room = {
    code, options, host: token,
    players: new Map(),
    clients: new Map(),
    createdAt: now(), lastActivity: now(),
    started: false, game: null, graph: null,
    turnKey: null, deadline: null, timer: null,
  };
  const p = { token, nick, color: (options.colors && options.colors[0]) || 'red', ready: false, connected: true, joinedAt: now() };
  room.players.set(token, p);
  return room;
}

function playerView(p) {
  return { nick: p.nick, color: p.color, ready: !!p.ready, connected: !!p.connected, host: false };
}

function roomView(room, token) {
  return {
    type: 'room',
    code: room.code,
    you: room.players.get(token)?.color || null,
    host: room.host === token,
    started: room.started,
    maxPlayers: room.options.maxPlayers,
    options: room.options,
    players: [...room.players.values()].map((p) => ({ ...playerView(p), host: room.host === p.token })),
  };
}

function snapshotView(room, token) {
  const p = room.players.get(token);
  if (!room.game || !p) return null;
  const { g, ...state } = room.game;
  return {
    type: 'snapshot',
    code: room.code,
    you: p.color,
    host: room.host === token,
    deadline: room.deadline,
    serverTime: now(),
    options: room.options,
    players: [...room.players.values()].map((x) => ({ ...playerView(x), host: room.host === x.token })),
    state,
  };
}

function broadcastRoom(room) {
  for (const [token, ws] of room.clients) send(ws, roomView(room, token));
}
function broadcastSnapshot(room) {
  if (!room.game) return broadcastRoom(room);
  for (const [token, ws] of room.clients) {
    const v = snapshotView(room, token);
    if (v) send(ws, v);
  }
}
function broadcast(room) {
  if (room.started) broadcastSnapshot(room); else broadcastRoom(room);
}

function attach(ws, room, token) {
  const p = room.players.get(token);
  if (!p) return false;
  const old = room.clients.get(token);
  if (old && old !== ws) { try { old.close(4001, 'replaced'); } catch {} }
  room.clients.set(token, ws);
  p.connected = true;
  ws.meta = { room: room.code, token, ip: ws.meta?.ip || 'unknown', lastMsg: now(), msgWindow: now(), msgCount: 0 };
  send(ws, roomView(room, token));
  if (room.game) send(ws, snapshotView(room, token));
  broadcastRoom(room);
  return true;
}

function roomHasHuman(room, color) {
  return [...room.players.values()].some((p) => p.color === color);
}
function resolveAiTargets(room) {
  const g = room.game;
  if (!g) return false;
  let changed = false;
  try {
    if (g.allianceOffer && !roomHasHuman(room, g.allianceOffer.to)) {
      const accept = AI.acceptAlliance(g, g.allianceOffer.to, g.allianceOffer.by);
      const r = E.respondAlliance(g, g.allianceOffer.to, accept);
      if (r.ok) changed = true;
    }
    if (g.diploOffer && !roomHasHuman(room, g.diploOffer.to)) {
      const accept = AI.acceptDiplo(g, g.diploOffer.to);
      const r = E.respondDiplo(g, g.diploOffer.to, accept);
      if (r.ok) changed = true;
    }
  } catch (err) {
    console.error('resolveAiTargets failed', err);
  }
  if (changed) broadcastSnapshot(room);
  return changed;
}
function autoAiSurrenderVotes(room) {
  const g = room.game;
  if (!g || !g.surrender) return;
  const others = g.order.filter((p) => p !== g.surrender.by && !Object.prototype.hasOwnProperty.call(g.surrender.votes, p));
  for (const p of others) {
    if (roomHasHuman(room, p)) continue;
    try { E.voteSurrender(g, p, true); } catch (err) { console.error('AI surrender vote failed', err); }
    if (!g.surrender) break;
  }
}
function syncTurn(room) {
  if (!room.game) return;
  resolveAiTargets(room);
  const g = room.game;
  if (g.phase === 'over' || g.surrender || g.allianceOffer || g.diploOffer) {
    clearTimeout(room.timer); room.timer = null; room.deadline = null; room.turnKey = null;
    return;
  }
  const key = `${g.phase}:${g.current}:${g.mustChoose || ''}`;
  if (room.turnKey === key) return;
  clearTimeout(room.timer);
  room.turnKey = key;
  if (!roomHasHuman(room, g.current)) {
    room.deadline = null;
    room.timer = setTimeout(() => runAiTurn(room), 250);
    room.timer.unref?.();
    return;
  }
  const ms = (g.phase === 'pick' || g.mustChoose === g.current) ? PICK_MS : TURN_MS;
  room.deadline = now() + ms;
  room.timer = setTimeout(() => autoTurn(room), ms);
  room.timer.unref?.();
}

function autoTurn(room) {
  if (!room.game || room.game.phase === 'over' || room.game.surrender || room.game.allianceOffer || room.game.diploOffer) return;
  const g = room.game;
  if (!roomHasHuman(room, g.current)) { runAiTurn(room); return; }
  try {
    if (g.pendingEvent) {
      E.resolveStoryEvent(g,g.current,AI.eventChoice(g,room.options.aiDifficulty));
    } else if (g.mustChoose === g.current) {
      const id = AI.relocateCapital(g, g.current);
      if (id) E.chooseCapital(g, g.current, id);
    } else if (g.phase === 'pick') {
      const id = AI.pickCapital(g, g.current);
      if (id) E.pickCapital(g, g.current, id);
    } else if (g.phase === 'playing') {
      E.endPhase(g, g.current);
    }
  } catch (err) {
    console.error('autoTurn failed', err);
    if (room.game?.phase === 'playing') E.endPhase(room.game, room.game.current);
  }
  room.turnKey = null;
  room.lastActivity = now();
  syncTurn(room);
  broadcast(room);
  if (room.game?.phase === 'over') { clearTimeout(room.timer); room.timer = null; }
}

/** AI 座位完整行动：一轮内依次处理外交、行动、结束，遇到人类回应就停下等待。 */
function runAiTurn(room) {
  if (!room.game) return;
  const g = room.game;
  room.timer = null;
  if (g.phase === 'over' || g.surrender || g.allianceOffer || g.diploOffer) { room.turnKey = null; syncTurn(room); return; }
  const p = g.current;
  if (roomHasHuman(room, p)) { syncTurn(room); return; }
  try {
    if (g.phase === 'pick') {
      const id = AI.pickCapital(g, p);
      if (id) E.pickCapital(g, p, id);
    }
    if (g.mustChoose === p) {
      const id = AI.relocateCapital(g, p);
      if (id) E.chooseCapital(g, p, id);
    }
    if (g.pendingEvent) E.resolveStoryEvent(g,p,AI.eventChoice(g,room.options.aiDifficulty));
    let guard = 0;
    while (g.phase === 'playing' && g.current === p && !g.surrender && !g.allianceOffer && !g.diploOffer && guard++ < 24) {
      if (AI.diploTarget) {
        const d = AI.diploTarget(g, p, room.options.aiDifficulty);
        if (d) {
          const r = E.perform(g, p, d);
          if (!r.ok) break;
        }
      }
      if (g.allianceOffer || g.diploOffer) break;
      if (AI.allianceTarget) {
        const to = AI.allianceTarget(g, p);
        if (to) {
          const r = E.perform(g, p, { type: 'alliance', to });
          if (!r.ok) break;
        }
      }
      if (g.allianceOffer || g.diploOffer) break;
      const a = AI.chooseAction(g, p, {budgetMs:100}, room.options.aiDifficulty || 'low');
      if (!a || a.type === 'end') break;
      const r = E.perform(g, p, a);
      if (!r.ok) break;
      if (g.phase !== 'playing' || g.current !== p) break;
      if (g.players[p].ap <= 0) break;
    }
    if (g.phase === 'playing' && g.current === p && !g.surrender && !g.allianceOffer && !g.diploOffer) E.endPhase(g, p);
  } catch (err) {
    console.error('runAiTurn failed', err);
    if (room.game?.phase === 'playing' && room.game.current === p) E.endPhase(room.game, p);
  }
  room.turnKey = null;
  room.lastActivity = now();
  syncTurn(room);
  broadcast(room);
  if (room.game?.phase === 'over') { clearTimeout(room.timer); room.timer = null; }
}

function startGame(room, token, ws) {
  if (room.host !== token) return fail(ws, '只有房主可以开始');
  if (room.started) return fail(ws, '对局已经开始');
  const players = [...room.players.values()];
  if (players.length !== room.options.maxPlayers) return fail(ws, `需要 ${room.options.maxPlayers} 名玩家`);
  if (players.some((p) => !p.ready)) return fail(ws, '还有玩家未准备');
  const graph = E.buildGraph(D, { sea: room.options.sea, sar: room.options.sar });
  const rules = E.makeRules(room.options.preset);
  rules.rounds = room.options.rounds > 0 ? room.options.rounds : 9999;
  room.graph = graph;
  if (room.options.matchType === 'story') {
    const raw = STORY_DATA.scenarios.find((x) => x.id === room.options.story);
    if (!raw) return fail(ws, '剧情剧本已失效');
    const sc = E.resolveStoryScenario(D, raw);
    rules.story = true;
    rules.storyVariant = room.options.storyVariant || 'v1';
    rules.storyRoundLimit = room.options.rounds > 0 ? room.options.rounds : 0;
    const firstColor = players.find((p) => p.token === room.host)?.color || sc.colors[0];
    room.game = E.newStoryGame(graph, {
      rules, players: sc.colors.slice(), first: firstColor,
      story: sc,
    });
  } else {
    room.game = E.newGame(graph, { rules, players: players.map((p) => p.color) });
  }
  room.started = true;
  room.humanColors = new Set(players.map((p) => p.color));
  room.turnKey = null;
  for (const p of players) { p.ready = true; }
  room.lastActivity = now();
  syncTurn(room);
  broadcast(room);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/health') {
    const mem = process.memoryUsage();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      ok: true, service: 'shanyu-online', version: '0.1.0',
      rooms: rooms.size, clients: wss.clients.size,
      uptime: Math.round(process.uptime()),
      rssMB: Math.round(mem.rss / 1048576),
      heapMB: Math.round(mem.heapUsed / 1048576),
      now: new Date().toISOString(),
    }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('山河对弈 online server\n');
});

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 32 * 1024,
  perMessageDeflate: false,
  verifyClient: (info, done) => {
    const origin = info.origin || info.req.headers.origin || '';
    if (ALLOW_ANY_ORIGIN || ALLOWED_ORIGINS.has(origin)) return done(true);
    console.warn('reject origin', origin);
    done(false, 403, 'Origin not allowed');
  },
});

wss.on('connection', (ws, req) => {
  ws.meta = { room: null, token: null, ip: clientIp(req), lastMsg: now(), msgWindow: now(), msgCount: 0 };
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    const t = now();
    const m = ws.meta;
    if (t - m.msgWindow > 10000) { m.msgWindow = t; m.msgCount = 0; }
    m.msgCount++;
    if (m.msgCount > 80) return fail(ws, '消息太快');
    if (raw.length > 32 * 1024) return fail(ws, '消息过大');
    let msg;
    try { msg = JSON.parse(raw.toString('utf8')); } catch { return fail(ws, '无效 JSON'); }
    if (!msg || typeof msg !== 'object') return fail(ws, '无效消息');

    try {
      handleMessage(ws, msg);
    } catch (err) {
      console.error('message failed', err);
      fail(ws, '服务器错误');
    }
  });

  ws.on('close', () => {
    const m = ws.meta;
    if (!m?.room) return;
    const room = rooms.get(m.room);
    if (!room) return;
    const p = room.players.get(m.token);
    if (p) p.connected = false;
    if (room.clients.get(m.token) === ws) room.clients.delete(m.token);
    room.lastActivity = now();
    broadcastRoom(room);
    if (room.started) broadcastSnapshot(room);
  });
});

function handleMessage(ws, msg) {
  const type = msg.type;
  if (type === 'ping') {
    send(ws, { type: 'pong', t: msg.t, serverTime: now() });
    return;
  }
  if (type === 'create') {
    if (!allow(ws.meta.ip, 'create', 8, 60_000)) return fail(ws, '创建房间太频繁');
    if (rooms.size >= ROOM_LIMIT) return fail(ws, '房间已满，请稍后再试');
    const nick = cleanNick(msg.nick);
    if (!nick) return fail(ws, '请填写昵称');
    const v = validateOptions(msg);
    if (v.error) return fail(ws, v.error);
    const token = rid();
    const room = newRoom(v.options, token, nick);
    rooms.set(room.code, room);
    attach(ws, room, token);
    send(ws, { type: 'session', code: room.code, token, you: room.players.get(token).color });
    return;
  }

  if (type === 'join') {
    if (!allow(ws.meta.ip, 'join', 20, 60_000)) return fail(ws, '加入请求太频繁');
    const nick = cleanNick(msg.nick);
    if (!nick) return fail(ws, '请填写昵称');
    const code = sanitize(msg.code);
    if (code.length !== 6) return fail(ws, '房间码应为 6 位');
    const room = rooms.get(code);
    if (!room) return fail(ws, '房间不存在');
    if (room.started) return fail(ws, '对局已经开始，无法加入');
    if (room.players.size >= room.options.maxPlayers) return fail(ws, '房间已满');
    const used = new Set([...room.players.values()].map((p) => p.color));
    const color = (room.options.colors || COLORS).find((c) => !used.has(c));
    if (!color) return fail(ws, '没有空余座位');
    const token = rid();
    room.players.set(token, { token, nick, color, ready: false, connected: true, joinedAt: now() });
    room.lastActivity = now();
    attach(ws, room, token);
    send(ws, { type: 'session', code: room.code, token, you: color });
    return;
  }

  if (type === 'resume') {
    const code = sanitize(msg.code);
    const token = String(msg.token || '');
    const room = rooms.get(code);
    if (!room) return fail(ws, '房间已不存在');
    if (!room.players.has(token)) return fail(ws, '重连凭证无效');
    room.lastActivity = now();
    attach(ws, room, token);
    return;
  }

  const roomCode = ws.meta.room;
  const token = ws.meta.token;
  const room = roomCode ? rooms.get(roomCode) : null;
  if (!room) return fail(ws, '尚未加入房间');
  const p = room.players.get(token);
  if (!p) return fail(ws, '玩家不存在');
  room.lastActivity = now();

  if (type === 'ready') {
    if (room.started) return fail(ws, '对局已经开始');
    p.ready = !p.ready;
    broadcastRoom(room);
    return;
  }

  if (type === 'seat') {
    if (room.started) return fail(ws, '对局已经开始');
    if (room.options.matchType !== 'story') return fail(ws, '标准模式没有剧情座位');
    const color = String(msg.color || '');
    if (!room.options.colors.includes(color)) return fail(ws, '该势力不在本剧本中');
    const taken = [...room.players.values()].some((x) => x.color === color && x.token !== token);
    if (taken) return fail(ws, '该势力已被其他玩家选择');
    p.color = color;
    p.ready = false;
    broadcastRoom(room);
    return;
  }

  if (type === 'start') {
    startGame(room, token, ws);
    return;
  }

  if (type === 'leave') {
    if (!room.started) {
      room.players.delete(token);
      room.clients.delete(token);
      if (room.host === token) room.host = [...room.players.keys()][0] || null;
      if (!room.players.size) { rooms.delete(room.code); send(ws, { type: 'left' }); return; }
      broadcastRoom(room);
      send(ws, { type: 'left' });
    } else {
      p.connected = false;
      room.clients.delete(token);
      broadcastRoom(room);
      send(ws, { type: 'left' });
    }
    return;
  }

  if (!room.game) return fail(ws, '对局尚未开始');
  const g = room.game;
  if (g.phase === 'over') return fail(ws, '对局已结束');

  if (g.pendingEvent) {
    if (type !== 'story_event' || g.current !== p.color || msg.id !== g.pendingEvent.id)
      return fail(ws,'请先由当前玩家处理历史事件');
    const result = E.resolveStoryEvent(g,p.color,msg.idx);
    if (!result.ok) return fail(ws,result.msg);
    room.turnKey = null;
    syncTurn(room);
    broadcastSnapshot(room);
    return;
  }
  if (type === 'surrender') {
    const r = E.requestSurrender(g, p.color);
    if (!r.ok) return fail(ws, r.msg);
    autoAiSurrenderVotes(room);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'surrender_vote') {
    const r = E.voteSurrender(g, p.color, !!msg.accept);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'surrender_cancel') {
    const r = E.cancelSurrender(g, p.color);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'alliance_request') {
    const r = E.perform(g, p.color, { type: 'alliance', to: String(msg.to || '') });
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'alliance_response') {
    const r = E.respondAlliance(g, p.color, !!msg.accept);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'alliance_break') {
    const r = E.perform(g, p.color, { type: 'breakAlliance' });
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'alliance_cancel') {
    const r = E.cancelAlliance(g, p.color);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'diplo_response') {
    const r = E.respondDiplo(g, p.color, !!msg.accept);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (type === 'diplo_cancel') {
    const r = E.cancelDiplo(g, p.color);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }
  if (g.current !== p.color) return fail(ws, '还没轮到你');

  if (type === 'pick') {
    const id = String(msg.id || '');
    const r = E.pickCapital(g, p.color, id);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }

  if (type === 'relocate') {
    const id = String(msg.id || '');
    const r = E.chooseCapital(g, p.color, id);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }

  if (type === 'action') {
    const a = msg.action;
    if (!a || typeof a !== 'object') return fail(ws, '无效行动');
    const r = E.perform(g, p.color, a);
    if (!r.ok) return fail(ws, r.msg);
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }

  if (type === 'end') {
    const r = E.endPhase(g, p.color);
    if (!r.ok) return fail(ws, r.msg);
    room.turnKey = null;
    broadcastSnapshot(room);
    syncTurn(room);
    return;
  }

  fail(ws, '未知消息类型');
}

setInterval(() => {
  for (const [code, room] of rooms) {
    const age = now() - room.lastActivity;
    const empty = room.clients.size === 0;
    if (empty && (room.started ? age > ROOM_IDLE_MS : age > LOBBY_IDLE_MS)) {
      clearTimeout(room.timer);
      rooms.delete(code);
    }
  }
  for (const [key, arr] of ipBuckets) {
    const fresh = arr.filter((x) => now() - x < 120_000);
    if (fresh.length) ipBuckets.set(key, fresh); else ipBuckets.delete(key);
  }
}, 30_000).unref();

setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { try { ws.terminate(); } catch {} continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, 30_000).unref();

server.listen(PORT, HOST, () => {
  console.log(`[shanyu] listening on http://${HOST}:${PORT}  rooms<=${ROOM_LIMIT}`);
  console.log(`[shanyu] allowed origins: ${[...ALLOWED_ORIGINS].join(', ')}${ALLOW_ANY_ORIGIN ? ' + any(dev)' : ''}`);
});

function shutdown(sig) {
  console.log(`[shanyu] ${sig}, closing`);
  for (const room of rooms.values()) clearTimeout(room.timer);
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
