// 默认走相对路径，由 Vite 代理转发到后端（见 vite.config.js）
// 生产环境可用 VITE_API_URL 覆盖，例如 http://localhost:8000

// 去掉结尾斜杠，避免拼出 https://host//api/chat
const BASE_URL: string = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

const TOKEN_KEY = "dialogic:token";

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  avatar?: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface SessionInfo {
  session_id: string;
  title: string;
  create_time: string;
  last_active: string;
}

export interface HistoryMessage {
  role: string;
  content: string;
  time?: string;
}

export interface ChatRequest {
  message: string;
  session_id: string;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const isUnauthorized = (err: unknown): boolean =>
  err instanceof ApiError && err.status === 401;

export const getToken = (): string => localStorage.getItem(TOKEN_KEY) || "";

export const setToken = (token: string): void => {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
};

const authHeaders = (headers?: HeadersInit): Headers => {
  const result = new Headers(headers);
  if (!result.has("Content-Type")) {
    result.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) {
    result.set("Authorization", `Bearer ${token}`);
  }
  return result;
};

// FastAPI 错误体形如 {"detail": "..."}，解析出可读信息
const parseErrorDetail = async (res: Response): Promise<string> => {
  const text = await res.text().catch(() => "");
  if (!text) return "";
  try {
    const data = JSON.parse(text) as { detail?: unknown };
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail)) {
      const messages = data.detail
        .map((item) =>
          item && typeof item === "object" && "msg" in item
            ? String((item as { msg: unknown }).msg)
            : "",
        )
        .filter(Boolean);
      if (messages.length) return messages.join("; ");
    }
  } catch {
    // 非 JSON 响应，直接返回原文
  }
  return text;
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: authHeaders(options.headers),
  });
  if (!res.ok) {
    const detail = await parseErrorDetail(res);
    throw new ApiError(res.status, detail || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

type StreamEvent =
  | { content?: string; message?: string; type?: string }
  | null;

type ChunkHandler = (chunk: string) => void;

// 流式接口：逐行解析后端返回的 SSE 数据，正文片段通过 onChunk 回调交给调用方
async function streamRequest(
  path: string,
  options: RequestInit,
  onChunk: ChunkHandler,
): Promise<void> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: authHeaders(options.headers),
  });
  if (!res.ok) {
    const detail = await parseErrorDetail(res);
    throw new ApiError(res.status, detail || `HTTP ${res.status}`);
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
    const trimmed = line.trim();
    // 空行是 SSE 事件分隔符，event: 行只作标记，内容都在 data: 行里
    if (!trimmed.startsWith("data:")) return;

    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const event = JSON.parse(payload) as StreamEvent;
      if (!event || typeof event !== "object") return;
      if (event.type === "error") {
        streamError = event.message || "后端返回错误";
      } else if (typeof event.message === "string" && event.content === undefined) {
        // 新版后端的 error 事件：data 只有 message 字段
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
  register: (data: {
    username: string;
    email: string;
    password: string;
  }): Promise<AuthUser> =>
    request<AuthUser>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  login: (data: {
    username: string;
    password: string;
  }): Promise<TokenResponse> =>
    request<TokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  me: (): Promise<AuthUser> => request<AuthUser>("/api/auth/me"),

  listSessions: async (): Promise<SessionInfo[]> => {
    const data = await request<{ sessions: SessionInfo[] }>(
      "/api/chat/sessions",
    );
    return data.sessions ?? [];
  },

  getSessionMessages: async (sessionId: string): Promise<HistoryMessage[]> => {
    const data = await request<{ messages: HistoryMessage[] }>(
      `/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    );
    return data.messages ?? [];
  },

  deleteSession: (sessionId: string): Promise<{ ok: boolean }> =>
    request<{ ok: boolean }>(
      `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
      { method: "DELETE" },
    ),

  chat: (data: ChatRequest, onChunk: ChunkHandler): Promise<void> =>
    streamRequest(
      "/api/chat",
      { method: "POST", body: JSON.stringify(data) },
      onChunk,
    ),
};
