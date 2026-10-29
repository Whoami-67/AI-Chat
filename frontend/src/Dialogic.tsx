import { useState } from "react";
import Sidebar from "./components/session/Sidebar";
import ChatInput from "./components/ChatInput";
import MessageList from "./components/MessageList";
import { api } from "./api";
import type { BackendMessage, ChatMessage, Role, SessionStore } from "./types";

const STORAGE_KEY = "dialogic:sessions";
const formatSessionName = (date: Date = new Date()): string => {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
};

const loadAllSessions = (): SessionStore => {
  try {
    // localStorage 里的数据由本应用写入，这里信任其结构
    return JSON.parse(
      localStorage.getItem(STORAGE_KEY) || "{}",
    ) as SessionStore;
  } catch {
    return {};
  }
};

const listSessionNames = (): string[] =>
  Object.keys(loadAllSessions()).sort().reverse();

const saveSession = (name: string, messages: ChatMessage[]): void => {
  if (!name || !messages.length) return;
  const sessions = loadAllSessions();
  sessions[name] = {
    messages: messages.map(({ isUser, content }) => ({
      role: isUser ? "user" : "ai",
      content,
    })),
    current_time: name,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
};

const deleteSession = (name: string): void => {
  const sessions = loadAllSessions();
  delete sessions[name];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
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

const toBackendMessages = (messages: ChatMessage[]): BackendMessage[] =>
  messages.map(({ isUser, content }) => ({
    role: isUser ? "user" : "ai",
    content,
  }));

const Dialogic = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentSession, setCurrentSession] =
    useState<string>(formatSessionName);
  const [sessionNames, setSessionNames] = useState<string[]>(listSessionNames);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  const handleNewSession = (): void => {
    if (isStreaming) return;

    saveSession(currentSession, messages);
    setMessages([]);
    setCurrentSession(formatSessionName());
    setSessionNames(listSessionNames());
    setError("");
  };

  const handleLoadSession = (name: string): void => {
    if (isStreaming) return;

    const session = loadAllSessions()[name];
    if (!session) return;

    setMessages(
      (session.messages ?? []).map((m) =>
        createMessage(m.role === "user" ? "user" : "ai", m.content ?? ""),
      ),
    );
    setCurrentSession(name);
    setError("");
  };

  const handleDeleteSession = (name: string): void => {
    if (isStreaming) return;

    deleteSession(name);
    if (name === currentSession) {
      setMessages([]);
      setCurrentSession(formatSessionName());
    }
    setSessionNames(listSessionNames());
    setError("");
  };

  const sendMessage = async (text: string): Promise<void> => {
    if (!text || isStreaming) return;

    const sessionName = currentSession;
    const userMessage = createMessage("user", text);
    const aiMessage = createMessage("ai", "");
    const history = [...messages, userMessage];
    setMessages([...history, aiMessage]);
    setError("");
    setIsStreaming(true);

    let fullResponse = "";
    try {
      await api.chat({ message: toBackendMessages(history) }, (chunk) => {
        fullResponse += chunk;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMessage.id ? { ...m, content: fullResponse } : m,
          ),
        );
      });

      const finalMessages = [
        ...history,
        { ...aiMessage, content: fullResponse },
      ];
      setMessages(finalMessages);
      saveSession(sessionName, finalMessages);
      setSessionNames(listSessionNames());
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (fullResponse) {
        // 已经收到部分内容：保留它，只提示中断原因
        const partialMessages = [
          ...history,
          { ...aiMessage, content: fullResponse },
        ];
        setMessages(partialMessages);
        saveSession(sessionName, partialMessages);
        setSessionNames(listSessionNames());
        setError(`响应中断: ${errorMessage}`);
      } else {
        setMessages(history);
        setError(`请求失败: ${errorMessage}`);
      }
    } finally {
      setIsStreaming(false);
    }
  };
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
        onLoad={handleLoadSession}
        onDelete={handleDeleteSession}
      />
      <main className="flex min-w-0 flex-1 flex-col pb-10">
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
