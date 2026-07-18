# 魔云腾统一前端

`mytxt-ui` 是当前唯一正式前端。生产环境由后端托管 `dist` 静态产物，旧 Vue 前端只保留回滚价值，不再作为主入口扩展。

## 本地开发

```bash
npm install
npm run dev
```

默认开发端口是 `3000`，`/api` 与 `/message-assets` 会代理到 `VITE_API_PROXY_TARGET`。

## 生产构建

```bash
npm run lint
npm run build
```

构建后产物输出到 `dist`，后端主站会直接托管这个目录。

## 环境变量

- `VITE_API_BASE_URL`: 生产通常留空，使用同源 API。
- `VITE_API_PROXY_TARGET`: 本地开发代理目标，默认 `http://127.0.0.1:8000`。
- `VITE_WS_BASE_URL`: 可选，留空时自动按当前域名推导 WebSocket 地址。
