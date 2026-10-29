// 默认走相对路径，由 Vite 代理转发到后端（见 vite.config.js）
// 生产环境可用 VITE_API_URL 覆盖，例如 http://localhost:8000
import type { BackendMessage } from "./types";

// 去掉结尾斜杠，避免拼出 https://host//api/chat
const BASE_URL: string = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
// 访问令牌会打进前端产物，只能作为基础门槛，不能当作真正的密钥
const API_TOKEN: string = import.meta.env.VITE_API_TOKEN || "";

export interface ChatRequest {
  message: BackendMessage[];
  session_id?: string;
}

type StreamEvent =
  { type: "chunk"; content: string } | { type: "error"; message: string };

type ChunkHandler = (chunk: string) => void;

// 流式接口：逐行解析后端返回的 SSE 数据，正文片段通过 onChunk 回调交给调用方
async function streamRequest(
  path: string,
  options: RequestInit,
  onChunk: ChunkHandler,
): Promise<void> {
  // 组装请求头
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (API_TOKEN) {
    headers.set("Authorization", `Bearer ${API_TOKEN}`);
  }
  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  if (!res.body) {
    throw new Error("当前浏览器不支持流式响应");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let streamError = "";
  let received = false;

  const handleLine = (line: string) => {
    if (!line.startsWith("data:")) return;

    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const event = JSON.parse(payload) as StreamEvent;
      if (event.type === "error") {
        streamError = event.message || "后端返回错误";
      } else if (typeof event.content === "string" && event.content) {
        received = true;
        onChunk(event.content);
      }
    } catch {
      received = true;
      onChunk(payload);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(handleLine);
  }
  buffer += decoder.decode();
  if (buffer) handleLine(buffer);

  if (streamError) {
    throw new Error(streamError);
  }
  if (!received) {
    throw new Error("后端没有返回任何内容");
  }
}

export const api = {
  chat: (data: ChatRequest, onChunk: ChunkHandler): Promise<void> =>
    streamRequest(
      "/api/chat",
      { method: "POST", body: JSON.stringify(data) },
      onChunk,
    ),
};
