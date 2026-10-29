import SessionList from "./SessionList";
import type { SessionListProps } from "./SessionList";

interface SidebarProps extends SessionListProps {
  onNew: () => void;
}

const Sidebar = ({
  sessionNames,
  currentSession,
  disabled,
  onNew,
  onLoad,
  onDelete,
}: SidebarProps) => (
  <aside className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-canvas p-6">
    <button
      type="button"
      onClick={onNew}
      disabled={disabled}
      className="w-full rounded-lg border border-line-strong bg-white px-4 py-2 text-sm font-medium text-ink transition hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
    >
      新建会话
    </button>

    <div>
      <p className="mb-2 text-sm text-muted">历史会话</p>
      <SessionList
        sessionNames={sessionNames}
        currentSession={currentSession}
        disabled={disabled}
        onLoad={onLoad}
        onDelete={onDelete}
      />
    </div>
  </aside>
);

export default Sidebar;
