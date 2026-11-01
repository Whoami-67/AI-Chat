import { useState } from "react";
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
}: SidebarProps) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`flex shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-line bg-canvas transition-[width,padding] duration-200 ${
        collapsed ? "w-14 items-center gap-4 px-2 py-6" : "w-80 gap-4 p-6"
      }`}
    >
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
        title={collapsed ? "展开侧边栏" : "收起侧边栏"}
        className={`flex items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-lg py-2 text-sm text-muted transition-colors hover:bg-white hover:text-brand ${
          collapsed ? "h-9 w-9" : "w-full"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`h-4 w-4 transition-transform duration-200 ${
            collapsed ? "rotate-180" : ""
          }`}
        >
          <path d="M15 19l-7-7 7-7" />
        </svg>
        {!collapsed && <span className="whitespace-nowrap">收起</span>}
      </button>

      {!collapsed && (
        <>
          <button
            type="button"
            onClick={onNew}
            disabled={disabled}
            className="w-full overflow-hidden whitespace-nowrap rounded-lg border border-line-strong bg-white px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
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
        </>
      )}
    </aside>
  );
};

export default Sidebar;
