import type { AuthUser } from "../api";

interface HeaderProps {
  user: AuthUser;
}

const Header = ({ user }: HeaderProps) => {
  // 优先用后端返回的头像，缺失时按用户名生成一致的占位头像
  const avatarUrl =
    user.avatar ||
    `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(user.username)}`;

  return (
    <header className="flex items-center justify-end gap-3 border-b border-line px-8 py-3">
      <div className="min-w-0 text-right leading-tight">
        <p className="truncate text-sm font-medium text-ink">{user.username}</p>
        <p className="truncate text-xs text-muted">{user.email}</p>
      </div>
      <img
        src={avatarUrl}
        alt={`${user.username} 的头像`}
        className="h-9 w-9 shrink-0 rounded-full border border-line bg-white object-cover"
      />
    </header>
  );
};

export default Header;
