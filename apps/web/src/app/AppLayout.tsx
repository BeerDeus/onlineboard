import { Download, LogOut, Search } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { UploadPanel } from '@/features/assets/UploadPanel';
import { logout, useAuth } from '@/features/auth/store';
import { CommandPalette, useCommandPalette } from '@/features/command/CommandPalette';
import { cn } from '@/lib/cn';
import { usePwa } from '@/lib/pwa';
import { Avatar } from '@/ui/Avatar';
import { Logo } from '@/ui/Logo';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/ui/Menu';

export function AppLayout() {
  const user = useAuth((s) => s.user);
  const openPalette = useCommandPalette((s) => s.setOpen);
  const canInstall = usePwa((s) => !!s.prompt && !s.installed);
  const install = usePwa((s) => s.install);
  const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-40 bg-night-950/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[88rem] items-center gap-6 px-4 sm:px-8">
          <Link to="/app" aria-label="Accueil OnlineBoard">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 sm:flex">
            <NavLink
              to="/app"
              end
              className={({ isActive }) =>
                cn(
                  'px-3 py-1.5 text-sm transition-colors',
                  isActive
                    ? 'text-vellum-50 shadow-[inset_0_-2px_0_var(--color-wax-400)]'
                    : 'text-vellum-400 hover:text-vellum-100',
                )
              }
            >
              Campagnes
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <button
              type="button"
              onClick={() => openPalette(true)}
              className="hidden h-9 w-64 items-center gap-2 bg-night-900 px-3 text-sm text-vellum-400 shadow-[inset_0_-1px_0_var(--color-night-600)] transition-colors hover:text-vellum-100 md:flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="flex-1 text-left">Aller à…</span>
              <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
            </button>
            <button
              type="button"
              onClick={() => openPalette(true)}
              aria-label="Rechercher"
              className="p-2 text-vellum-300 md:hidden"
            >
              <Search className="h-4 w-4" />
            </button>
            {user && (
              <Menu>
                <MenuTrigger className="flex items-center gap-3" aria-label="Menu du compte">
                  <span className="hidden text-right sm:block">
                    <span className="block text-sm leading-tight text-vellum-100">{user.displayName}</span>
                    <span className="label-mono block text-[10px]">Aventurier</span>
                  </span>
                  <Avatar
                    name={user.displayName}
                    src={user.photoURL}
                    size={36}
                    color="var(--color-wax-500)"
                  />
                </MenuTrigger>
                <MenuContent>
                  <MenuLabel>{user.email}</MenuLabel>
                  <MenuSeparator />
                  {canInstall && (
                    <MenuItem icon={<Download />} onSelect={() => void install()}>
                      Installer l’application
                    </MenuItem>
                  )}
                  <MenuItem icon={<LogOut />} onSelect={() => logout()}>
                    Se déconnecter
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </div>
        </div>
        <div className="rule-double" />
      </header>
      <main className="mx-auto w-full max-w-[88rem] flex-1 px-4 py-10 sm:px-8">
        <Outlet />
      </main>
      <footer className="mx-auto flex w-full max-w-[88rem] items-center justify-between px-4 py-6 sm:px-8">
        <span className="label-mono">OnlineBoard — table de jeu de rôle</span>
        <span className="label-mono">build {import.meta.env.VITE_BUILD_SHA?.slice(0, 7) ?? 'dev'}</span>
      </footer>
      <UploadPanel />
      <CommandPalette />
    </div>
  );
}
