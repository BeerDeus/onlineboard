import { LogOut, Swords } from 'lucide-react';
import { Link, Outlet } from 'react-router';
import { UploadPanel } from '@/features/assets/UploadPanel';
import { logout, useAuth } from '@/features/auth/store';
import { Avatar } from '@/ui/Avatar';
import { Logo } from '@/ui/Logo';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/ui/Menu';

export function AppLayout() {
  const user = useAuth((s) => s.user);
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-40 border-b border-ink-700/60 bg-ink-950/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/app" className="rounded-md">
            <Logo />
          </Link>
          <nav className="flex items-center gap-2">
            <Link
              to="/app"
              className="hidden items-center gap-2 rounded-md px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 sm:inline-flex"
            >
              <Swords className="h-4 w-4" /> Mes campagnes
            </Link>
            {user && (
              <Menu>
                <MenuTrigger className="rounded-full" aria-label="Menu du compte">
                  <Avatar name={user.displayName} src={user.photoURL} size={34} />
                </MenuTrigger>
                <MenuContent>
                  <MenuLabel>
                    <span className="block text-sm text-ink-100">{user.displayName}</span>
                    {user.email && <span className="block">{user.email}</span>}
                  </MenuLabel>
                  <MenuSeparator />
                  <MenuItem icon={<LogOut />} onSelect={() => logout()}>
                    Se déconnecter
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>
      <footer className="border-t border-ink-800 py-4 text-center text-xs text-ink-400/70">
        OnlineBoard · build {import.meta.env.VITE_BUILD_SHA?.slice(0, 7) ?? 'dev'}
      </footer>
      <UploadPanel />
    </div>
  );
}
