import { useEffect, useState } from "react";
import Sidebar from "./components/session/Sidebar";
import ChatInput from "./components/ChatInput";
import MessageList from "./components/MessageList";
import Header from "./components/Header";
import AuthScreen from "./components/AuthScreen";
import { api, getToken, isUnauthorized, setToken } from "./api";
import type { AuthUser } from "./api";
import type { ChatMessage, Role } from "./types";

const formatSessionName = (date: Date = new Date()): string => {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
};

const createMessage = (role: Role, content: string): ChatMessage => ({
  id:
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  role, // "user" | "ai"
  isUser: role === "user", // 组件层仍按 isUser 渲染，这里统一推导
  content,
});

const Dialogic = () => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [checkingAuth, setCheckingAuth] = useState<boolean>(() => !!getToken());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentSession, setCurrentSession] =
    useState<string>(formatSessionName);
  const [sessionNames, setSessionNames] = useState<string[]>([]);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  const refreshSessions = async (): Promise<void> => {
    try {
      const sessions = await api.listSessions();
      setSessionNames(sessions.map((s) => s.session_id));
    } catch (err) {
      if (isUnauthorized(err)) {
        setToken("");
        setUser(null);
        return;
      }
      setError(
        `获取会话列表失败: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  // 启动时若本地存有 JWT，则校验并恢复登录态
  useEffect(() => {
    let cancelled = false;
    if (!getToken()) {
      return;
    }
    (async () => {
      try {
        const me = await api.me();
        if (cancelled) return;
        setUser(me);
        const sessions = await api.listSessions();
        if (!cancelled) {
          setSessionNames(sessions.map((s) => s.session_id));
        }
      } catch {
        if (!cancelled) setToken("");
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthenticated = (nextUser: AuthUser): void => {
    setUser(nextUser);
    setMessages([]);
    setCurrentSession(formatSessionName());
    setSessionNames([]);
    setError("");
    void refreshSessions();
  };

  const handleNewSession = (): void => {
    if (isStreaming) return;
    setMessages([]);
    setCurrentSession(formatSessionName());
    setError("");
  };

  const handleLoadSession = async (name: string): Promise<void> => {
    if (isStreaming) return;
    try {
      const history = await api.getSessionMessages(name);
      setMessages(
        history.map((m) =>
          createMessage(m.role === "user" ? "user" : "ai", m.content ?? ""),
        ),
      );
      setCurrentSession(name);
      setError("");
    } catch (err) {
      if (isUnauthorized(err)) {
        setToken("");
        setUser(null);
        return;
      }
      setError(
        `加载会话失败: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const handleDeleteSession = async (name: string): Promise<void> => {
    if (isStreaming) return;
    try {
      await api.deleteSession(name);
      if (name === currentSession) {
        setMessages([]);
        setCurrentSession(formatSessionName());
      }
      setError("");
      await refreshSessions();
    } catch (err) {
      if (isUnauthorized(err)) {
        setToken("");
        setUser(null);
        return;
      }
      setError(
        `删除会话失败: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const sendMessage = async (text: string): Promise<void> => {
    if (!text || isStreaming) return;

    const sessionId = currentSession;
    const userMessage = createMessage("user", text);
    const aiMessage = createMessage("ai", "");
    const history = [...messages, userMessage];
    setMessages([...history, aiMessage]);
    setError("");
    setIsStreaming(true);

    let fullResponse = "";
    try {
      // 历史由后端存 Redis，前端只发本轮提问 + 会话 id
      await api.chat({ message: text, session_id: sessionId }, (chunk) => {
        fullResponse += chunk;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMessage.id ? { ...m, content: fullResponse } : m,
          ),
        );
      });

      setMessages([...history, { ...aiMessage, content: fullResponse }]);
      void refreshSessions();
    } catch (err) {
      if (isUnauthorized(err)) {
        setToken("");
        setUser(null);
        return;
      }
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (fullResponse) {
        // 已经收到部分内容：保留它，只提示中断原因
        setMessages([...history, { ...aiMessage, content: fullResponse }]);
        setError(`响应中断: ${errorMessage}`);
        void refreshSessions();
      } else {
        setMessages(history);
        setError(`请求失败: ${errorMessage}`);
      }
    } finally {
      setIsStreaming(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas text-sm text-muted">
        加载中...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        key={authMode}
        mode={authMode}
        onSwitch={setAuthMode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const lastMessage = messages[messages.length - 1];
  const showThinking: boolean =
    isStreaming && !!lastMessage && !lastMessage.isUser && !lastMessage.content;

  return (
    <div className="flex h-screen">
      <Sidebar
        sessionNames={sessionNames}
        currentSession={currentSession}
        disabled={isStreaming}
        onNew={handleNewSession}
        onLoad={(name) => void handleLoadSession(name)}
        onDelete={(name) => void handleDeleteSession(name)}
      />
      <main className="flex min-w-0 flex-1 flex-col pb-10">
        <Header user={user} />
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-8 py-6">
          <div className="mx-auto flex max-w-5xl flex-col gap-6">
            <MessageList
              messages={messages}
              showThinking={showThinking}
            />
          </div>
        </div>
        {error && (
          <div className="px-6 pb-2">
            <p className="mx-auto w-full max-w-5xl rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand">
              {error}
            </p>
          </div>
        )}
        <ChatInput
          onSend={sendMessage}
          disabled={isStreaming}
        />
      </main>
    </div>
  );
};

export default Dialogic;
