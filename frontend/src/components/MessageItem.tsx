import AIMessage from "./AIMessage";
import UserMessage from "./UserMessage";
import type { ChatMessage } from "../types";

interface MessageItemProps {
  message: ChatMessage;
}

const MessageItem = ({ message }: MessageItemProps) => {
  return (
    <div>
      <div
        className={`flex ${message.isUser ? "justify-end" : "justify-start"}`}
      >
        {message.isUser ? (
          <UserMessage content={message.content} />
        ) : (
          <AIMessage message={message} />
        )}
      </div>
    </div>
  );
};

export default MessageItem;
