export type Role = "user" | "ai";

export interface ChatMessage {
  id: string;
  role: Role;
  isUser: boolean;
  content: string;
}

export interface BackendMessage {
  role: Role;
  content: string;
}

export interface StoredSession {
  messages: BackendMessage[];
  current_time: string;
}

export type SessionStore = Record<string, StoredSession>;
