import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

interface ChatInputProps {
  onSend: (text: string) => void;
  disabled?: boolean;
}

const ChatInput = ({ onSend, disabled = false }: ChatInputProps) => {
  const [inputText, setInputText] = useState<string>("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const canSend = inputText.trim() !== "" && !disabled;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [inputText]);

  const submit = () => {
    if (!canSend) return;
    onSend(inputText.trim());
    setInputText("");
  };
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // 中文输入法选词时按 Enter 也会触发 keydown，此时不应发送消息
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };
  return (
    <div className="w-full px-6">
      <div className="relative mx-auto max-w-5xl">
        <textarea
          ref={textareaRef}
          value={inputText}
          className="w-full bg-gray-800 text-white font-gothic rounded-lg pl-4 pr-24 py-3 resize-none focus:outline-none"
          onChange={(e) => setInputText(e.target.value)}
          rows={2}
          onKeyDown={handleKeyDown}
          style={{ minHeight: "90px", maxHeight: "140px" }}
        ></textarea>
        <button
          onClick={submit}
          disabled={!canSend}
          className={`absolute right-2 bottom-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-all duration-200 ${
            !canSend
              ? "bg-gray-700 text-gray-500 cursor-not-allowed"
              : "bg-blue-600 text-white hover:bg-blue-700 active:scale-95"
          }`}
        >
          发送
        </button>
      </div>
    </div>
  );
};

export default ChatInput;
