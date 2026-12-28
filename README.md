# AI Chat

一个全栈 AI 对话助手：React + Vite 前端，FastAPI 后端，接入 OpenAI 兼容大模型（默认 DeepSeek），支持多用户注册 / 登录、SSE 流式对话、Markdown 渲染与多会话历史管理。

## 功能

- 注册 / 登录（bcrypt 密码哈希 + JWT，token 存放在 localStorage）
- 流式对话（SSE 逐段输出）、Markdown 渲染、代码高亮、思考中提示
- 多会话：新建会话、历史会话列表、恢复历史消息、删除会话
- 历史会话按用户隔离（Redis key 中带 `user_id`），7 天不活跃自动过期
- 对话上下文由 LangGraph checkpointer 按 `thread_id` 持久化，按 token 预算（默认 4000）滑动窗口裁剪
- 客户端中途断开时仍会把已生成的部分回答写入会话历史

## 技术栈

- **前端**：React 19、TypeScript、Vite 8、Tailwind CSS 4、react-markdown（remark-gfm、rehype-highlight / highlight.js）
- **后端**：FastAPI、SQLAlchemy（异步）+ SQLite（aiosqlite）、JWT 认证（python-jose）、bcrypt 密码哈希（passlib）、Redis（会话存储）
- **AI**：LangGraph、langchain-openai、langgraph-checkpoint-redis（`AsyncRedisSaver`）

## 数据存储说明

后端使用两层 Redis + 一层数据库：

| 存储                              | 默认地址                         | 用途                                                     |
| --------------------------------- | -------------------------------- | -------------------------------------------------------- |
| SQLite `backend/ai.db`            | `DATABASE_URL`                   | 用户表（用户名、邮箱、bcrypt 哈希、头像）                |
| Redis db1                         | `REDIS_URL`                      | 业务会话层：会话列表、消息历史（供前端展示 / 恢复）      |
| Redis db0                         | `CHECKPOINT_REDIS_URL`           | LangGraph 图快照（模型多轮对话上下文断点恢复）           |

> checkpointer 需要带 **RediSearch / RedisJSON** 模块的 Redis Stack；普通 Redis 可让登录 / 注册等接口正常启动，但发起对话时会报错。

## 项目结构

```
.
├── backend/
│   ├── main.py              # 入口兼容层（导出 app；直接运行则启动 uvicorn）
│   ├── src/
│   │   ├── main.py          # FastAPI 应用入口、CORS、lifespan、路由注册
│   │   ├── config.py        # 环境变量配置（pydantic-settings）
│   │   ├── database.py      # 异步数据库引擎与会话
│   │   ├── models.py        # 数据表模型（User）
│   │   ├── schemas.py       # 请求 / 响应 Schema
│   │   ├── auth.py          # 密码哈希、JWT 签发与解析、当前用户依赖
│   │   ├── agent.py         # LangGraph 对话图、模型调用、流式输出、checkpointer
│   │   ├── session_store.py # Redis 会话存储（会话信息 + 消息列表）
│   │   └── routers/
│   │       ├── auth.py      # 注册 / 登录 / token / me
│   │       └── chat.py      # 会话列表 / 历史消息 / 删除会话 / 流式对话
│   ├── pyproject.toml
│   ├── requirements.txt     # uv 导出的生产依赖
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── main.tsx         # 挂载入口
    │   ├── App.tsx          # 根组件
    │   ├── Dialogic.tsx     # 主界面状态与逻辑（登录态、消息、会话、流式）
    │   ├── api.ts           # 后端接口封装（含 SSE 流解析）
    │   ├── types.ts
    │   ├── components/      # AuthScreen / Header / ChatInput / MessageList / Sidebar 等
    │   └── assets/          # 字体与图片
    ├── vite.config.js       # /api 代理到本地后端
    └── package.json
```

## 本地运行

### 前置

- Python >= 3.14 和 [uv](https://docs.astral.sh/uv/)
- 一个可用的 Redis（对话功能需要 Redis Stack，见上方说明）

### 后端

```bash
cd backend
cp .env.example .env   # 首次运行：填写 SECRET_KEY 和 API_KEY
uv sync
uv run python main.py  # 或 uv run uvicorn src.main:app --reload
```

后端默认运行在 `http://127.0.0.1:8000`，接口文档见 `http://127.0.0.1:8000/docs`。

环境变量（写在 `backend/.env` 或系统环境变量中）：

| 变量                          | 必填 | 默认值                                       | 说明                                                                 |
| ----------------------------- | ---- | -------------------------------------------- | -------------------------------------------------------------------- |
| `SECRET_KEY`                  | 是   | —                                            | JWT 签名密钥，至少 32 位；可用 `python -c "import secrets; print(secrets.token_urlsafe(48))"` 生成 |
| `API_KEY`                     | 是   | 空                                           | 大模型 API 密钥；缺失时对话接口以 SSE `error` 事件返回               |
| `MODEL`                       | 否   | `deepseek-flash`                             | 模型名                                                               |
| `BASE_URL`                    | 否   | `https://api.deepseek.com`                   | OpenAI 兼容接口地址                                                  |
| `ALGORITHM`                   | 否   | `HS256`                                      | JWT 算法                                                             |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | 否   | `10080`（7 天）                              | token 有效期                                                         |
| `BCRYPT_ROUNDS`               | 否   | `12`                                         | bcrypt 计算轮数                                                      |
| `DATABASE_URL`                | 否   | `sqlite+aiosqlite:///backend/ai.db`          | 异步数据库连接串                                                     |
| `SQL_ECHO`                    | 否   | `false`                                      | 是否打印 SQL                                                         |
| `REDIS_URL`                   | 否   | `redis://127.0.0.1:6379/1`                   | 业务会话层 Redis                                                     |
| `CHECKPOINT_REDIS_URL`        | 否   | `redis://127.0.0.1:6379/0`                   | LangGraph checkpointer Redis（需 Redis Stack）                       |
| `SESSION_EXPIRE_SECONDS`      | 否   | `604800`（7 天）                             | 会话不活跃过期时间                                                   |
| `MAX_CONTEXT_TOKENS`          | 否   | `4000`                                       | 发给模型的上下文 token 上限（滑动窗口）                              |
| `MAX_SESSION_ID_LEN`          | 否   | `64`                                         | `session_id` 最大长度                                                |
| `CORS_ORIGINS`                | 否   | `http://localhost:5173,http://localhost:4173` | 允许跨域的前端地址，支持逗号分隔或 JSON 数组                         |

### 前端

```bash
cd frontend
npm install
npm run dev
```

前端默认运行在 `http://localhost:5173`，开发模式下 `/api` 会被 Vite 代理到 `http://127.0.0.1:8000`（同源，无跨域问题）。若后端地址不同，在 `.env.local` 中设置 `VITE_API_URL`（不要以 `/` 结尾）。

### 常用命令

```bash
# 前端
npm run dev        # 开发服务器
npm run build      # 类型检查 + 生产构建
npm run typecheck  # 仅类型检查
npm run preview    # 预览构建产物
npm run lint       # ESLint 检查
```

## API 概览

除健康检查、注册、登录外，其余接口需要 `Authorization: Bearer <token>` 请求头。

| 方法   | 路径                                    | 说明                                              |
| ------ | --------------------------------------- | ------------------------------------------------- |
| GET    | `/`                                     | 健康检查，返回 `{"status": "OK"}`                 |
| POST   | `/api/auth/register`                    | 注册（用户名 / 邮箱查重）                         |
| POST   | `/api/auth/login`                       | 登录，返回 JWT                                    |
| POST   | `/api/auth/token`                       | OAuth2 表单登录，供 `/docs` 的 Authorize 使用     |
| GET    | `/api/auth/me`                          | 当前登录用户                                      |
| GET    | `/api/chat/sessions`                    | 当前用户的会话列表（按最后活跃时间倒序）          |
| GET    | `/api/chat/sessions/{session_id}/messages` | 某会话的历史消息                               |
| DELETE | `/api/chat/sessions/{session_id}`       | 删除会话（同时清理 Redis 会话与图快照）           |
| POST   | `/api/chat`                             | 流式对话，返回 SSE                                |

`POST /api/chat` 请求体：`{ "message": "...", "session_id": "..." }`，响应为 `text/event-stream`，事件类型：

- `chunk`：`{"content": "..."}`，正文片段
- `done`：`{}`，生成结束
- `error`：`{"message": "..."}`，生成失败

## 部署注意事项

- 前端生产构建时通过 `VITE_API_URL` 指定后端地址，并把前端域名加入后端 `CORS_ORIGINS`。
- 后端需能访问 Redis Stack（checkpointer 依赖 RediSearch / RedisJSON 模块），并将两个 Redis 地址配置为对应环境。
- 后端启动时会自动建表（`create_all` 幂等）。
