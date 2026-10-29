interface UserMessageProps {
  content: string;
}

const UserMessage = ({ content }: UserMessageProps) => {
  return (
    <div className="max-w-full rounded-lg bg-brand px-4 py-3 text-white">
      <p className="text-sm leading-relaxed wrap-break-words">{content}</p>
    </div>
  );
};

export default UserMessage;
