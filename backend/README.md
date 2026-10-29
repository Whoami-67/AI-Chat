# backend

FastAPI + LangChain 的流式聊天后端，接口为 `POST /api/chat`（SSE）和 `GET /api/health`。

## 本地运行

```bash
cp .env.example .env   # 填入 MODEL / BASE_URL / API_KEY / API_TOKEN
uv sync                # 安装依赖（含 dev 组的 uvicorn）
uv run uvicorn main:app --reload
```

## 部署到 Vercel

Vercel 会通过 `requirements.txt` / `pyproject.toml` 安装依赖，并自动识别 `main.py` 里的 `app` 作为 FastAPI 入口，无需 Mangum 等适配层。

1. 在 Vercel 新建项目并导入本仓库，**Root Directory 设为 `backend`**。
2. Framework Preset 选择 / 自动识别为 **FastAPI**，Build Command 和 Output Directory 留空。
3. 在 Project Settings → Environment Variables 配置 `.env.example` 里的全部变量
   （`API_TOKEN` 必须与前端 `VITE_API_TOKEN` 一致；`CORS_ORIGINS` 填前端域名）。
4. 部署完成后访问 `https://<project>.vercel.app/api/health` 验证。

注意事项：

- Python 版本由 `.python-version` 指定（3.14，Vercel 支持 3.12 / 3.13 / 3.14）。
- 函数最长执行时间 Hobby 计划为 300 秒，流式响应也计入该时长。
- 会话历史保存在进程内存中（`api.py` 的 `_sessions`），Serverless 冷启动或换实例后会丢失；
  前端每次会发送完整历史，因此功能不受影响，但依赖服务端记忆的客户端会失效。
- `API_TOKEN` 会以 `VITE_API_TOKEN` 的形式打进前端 JS 包，不是真正的密钥，仅作基础门槛。
