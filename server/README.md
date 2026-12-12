# 山河对弈 · 在线房间服务器

当前为 V0.1 邀请码联机：

- 2 / 3 人
- 全信息公开
- 服务端权威
- 房间码 + token 重连
- 回合超时自动结束
- 无账号、无公开大厅、无聊天、无观战
- 房间状态在内存，服务器重启后进行中的对局丢失
- 空大厅 60 秒、空对局 10 分钟后自动回收

## 本地运行

```bash
cd server
npm ci
ALLOW_ANY_ORIGIN=1 node index.mjs
```

监听 `127.0.0.1:8787`，健康检查：

```bash
curl http://127.0.0.1:8787/health
```

## 生产环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8787` | 只监听本机 |
| `HOST` | `127.0.0.1` | 不要改成 `0.0.0.0` |
| `ROOM_LIMIT` | `5` | 同时房间上限 |
| `TURN_MS` | `90000` | 行动阶段超时 |
| `PICK_MS` | `60000` | 选首都超时 |
| `ORIGINS` | GitHub Pages + 正式域名 | WebSocket Origin 白名单 |
| `ALLOW_ANY_ORIGIN` | 关闭 | 仅本地调试使用 |

## 前置

- 服务器已有 `/opt/node/bin/node`
- 已安装 `cloudflared`
- Cloudflare Tunnel Public Hostname：
  - `game.map-pk.asia` → `http://127.0.0.1:8787`
- 前端 `js/ui.js` 的生产 WebSocket 地址为：
  - `wss://game.map-pk.asia/ws`

## 目录

部署时保持：

```text
/opt/shanyu/app/
├─ server/index.mjs
├─ server/package.json
├─ server/package-lock.json
├─ js/engine.js
├─ js/ai.js
└─ data/game-data.js
```

## systemd

```ini
[Unit]
Description=Shanyu online room server
After=network.target

[Service]
Type=simple
User=shanyu
Group=shanyu
WorkingDirectory=/opt/shanyu/app/server
ExecStart=/opt/node/bin/node index.mjs
Restart=on-failure
RestartSec=3
Environment=NODE_ENV=production
Environment=PORT=8787
Environment=ROOM_LIMIT=5
Environment=ORIGINS=https://su-130pm.github.io,https://game.map-pk.asia
MemoryMax=256M
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ProtectHome=true
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6

[Install]
WantedBy=multi-user.target
```

## 消息协议（简版）

客户端 → 服务端：

- `create` / `join` / `resume`
- `ready` / `start` / `leave`
- `pick` / `relocate` / `action` / `end`

服务端 → 客户端：

- `session`：房间码 + token
- `room`：大厅状态
- `snapshot`：动态对局状态（不含地图 graph）
- `error` / `left`

客户端用本地 `GAME_DATA` 重建 graph，不接收整张地图。

## 安全边界

- 服务端校验所有行动
- Origin 白名单
- 消息大小 32 KB、每连接频率限制
- 每 IP 创建/加入频率限制
- 房间上限 5
- 只监听 127.0.0.1，公网只走 Cloudflare Tunnel
- 不存账号、不存支付信息
