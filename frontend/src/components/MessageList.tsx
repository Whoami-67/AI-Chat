import MessageItem from "./MessageItem";
import ThinkingIndicator from "./ThinkingIndicator";
import type { ChatMessage } from "../types";

interface MessageListProps {
  messages: ChatMessage[];
  showThinking: boolean;
}

const MessageList = ({ messages, showThinking }: MessageListProps) => {
  return (
    <div>
      {messages.map((message) => (
        <MessageItem
          key={message.id}
          message={message}
        />
      ))}
      {showThinking && <ThinkingIndicator />}
    </div>
  );
};

export default MessageList;
