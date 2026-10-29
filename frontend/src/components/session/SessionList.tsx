export interface SessionListProps {
  sessionNames: string[];
  currentSession: string;
  disabled: boolean;
  onLoad: (name: string) => void;
  onDelete: (name: string) => void;
}

const SessionList = ({
  sessionNames,
  currentSession,
  disabled,
  onLoad,
  onDelete,
}: SessionListProps) => {
  if (!sessionNames.length) {
    return <p className="text-xs text-faint">暂无历史会话</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {sessionNames.map((name) => (
        <div
          key={name}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={() => onLoad(name)}
            disabled={disabled}
            className={`min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
              name === currentSession
                ? "border border-brand bg-brand text-white"
                : "border border-line-strong bg-white text-ink hover:border-brand hover:text-brand"
            }`}
          >
            {name}
          </button>
          <button
            type="button"
            onClick={() => onDelete(name)}
            disabled={disabled}
            className="rounded-lg border border-line-strong bg-white px-3 py-2 text-sm text-ink transition hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            删
          </button>
        </div>
      ))}
    </div>
  );
};

export default SessionList;
