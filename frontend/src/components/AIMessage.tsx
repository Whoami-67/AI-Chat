import MarkdownRenderer from "./MarkdownRenderer";
import type { ChatMessage } from "../types";

interface AIMessageProps {
  message: ChatMessage;
}

const AIMessage = ({ message }: AIMessageProps) => {
  return (
    <div className="min-w-0 max-w-full px-4 py-3 text-ink wrap-break-words">
      <MarkdownRenderer content={message.content} />
    </div>
  );
};

export default AIMessage;
