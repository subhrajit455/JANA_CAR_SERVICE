import {
  Car,
  ClipboardList,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Settings,
  ShieldCheck,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { NotificationBell } from '@/components/shared/NotificationBell';
import { Avatar } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/utils/cn';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout, needsTermsAcceptance } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems: NavItem[] =
    user?.role === 'customer'
      ? [
          { to: '/customer/search', label: 'Book Driver', icon: <MapPin className="h-5 w-5" /> },
          { to: '/customer/bookings', label: 'Bookings', icon: <ClipboardList className="h-5 w-5" /> },
          { to: '/customer/cars', label: 'My Cars', icon: <Car className="h-5 w-5" /> },
          { to: '/customer/places', label: 'Places', icon: <MapPin className="h-5 w-5" /> },
          { to: '/customer/profile', label: 'Profile', icon: <User className="h-5 w-5" /> },
        ]
      : user?.role === 'driver'
        ? [
            { to: '/driver/dashboard', label: 'Trips', icon: <ClipboardList className="h-5 w-5" /> },
            { to: '/driver/ledger', label: 'Earnings', icon: <Wallet className="h-5 w-5" /> },
            { to: '/driver/profile', label: 'Profile', icon: <User className="h-5 w-5" /> },
          ]
        : [
            { to: '/admin/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-5 w-5" /> },
            { to: '/admin/drivers', label: 'Drivers', icon: <ShieldCheck className="h-5 w-5" /> },
            { to: '/admin/customers', label: 'Customers', icon: <Users className="h-5 w-5" /> },
            { to: '/admin/bookings', label: 'Bookings', icon: <ClipboardList className="h-5 w-5" /> },
            { to: '/admin/payments', label: 'Payments', icon: <CreditCard className="h-5 w-5" /> },
            { to: '/admin/settlements', label: 'Settlements', icon: <Wallet className="h-5 w-5" /> },
            { to: '/admin/settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
            { to: '/admin/tools', label: 'Terms & Reports', icon: <FileText className="h-5 w-5" /> },
          ];

  const isAdmin = user?.role === 'admin';

  if (isAdmin) {
    return (
      <div className="flex h-screen overflow-hidden bg-[#F6F7F9]">
        {/* Admin Docked Sidebar: collapsed icons at 768-1023px (md:w-16), full at 1024px+ (lg:w-64) */}
        <aside className="hidden h-screen shrink-0 border-r border-[#14213D] bg-[#14213D] text-white md:flex md:w-16 md:flex-col lg:w-64">
          <div className="flex h-16 items-center justify-center border-b border-white/10 px-3 lg:justify-start lg:px-5">
            <Link to="/admin/dashboard" className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[#F4B400] font-mono text-base font-bold text-[#14213D]">
                J
              </div>
              <div className="hidden lg:block">
                <p className="text-sm font-bold leading-tight text-white">Jana Car Service</p>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#F4B400]">
                  Admin Console
                </p>
              </div>
            </Link>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-2 lg:p-3">
            {navItems.map((item) => {
              const active = location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  className={cn(
                    'flex min-h-[44px] items-center justify-center gap-3 rounded-[8px] px-3 py-2 text-sm font-medium transition-colors lg:justify-start',
                    active
                      ? 'bg-[#F4B400] font-semibold text-[#14213D]'
                      : 'text-white/80 hover:bg-white/10 hover:text-white',
                  )}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="hidden truncate lg:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-white/10 p-2 lg:p-3">
            <div className="flex items-center justify-center gap-3 rounded-[8px] bg-white/5 p-2 lg:justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar name={user?.name} size="sm" className="border-white/20" />
                <div className="hidden min-w-0 lg:block">
                  <p className="truncate text-xs font-semibold text-white">{user?.name}</p>
                  <p className="truncate text-[11px] text-white/60">{user?.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                aria-label="Logout"
                className="hidden min-h-[36px] min-w-[36px] items-center justify-center rounded-[6px] text-white/80 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Logout"
              aria-label="Logout"
              className="mt-2 flex min-h-[40px] w-full items-center justify-center rounded-[8px] text-white/80 hover:bg-white/10 lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </aside>

        {/* Admin mobile drawer (360-767px) */}
        {adminDrawerOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-[#14213D]/60"
              onClick={() => setAdminDrawerOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-64 flex-col bg-[#14213D] text-white">
              <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#F4B400] font-mono text-sm font-bold text-[#14213D]">
                    J
                  </div>
                  <span className="text-sm font-bold">Jana Admin</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAdminDrawerOpen(false)}
                  aria-label="Close menu"
                  className="min-h-[40px] min-w-[40px] rounded-[8px] text-white/80 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                {navItems.map((item) => {
                  const active = location.pathname.startsWith(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setAdminDrawerOpen(false)}
                      className={cn(
                        'flex min-h-[44px] items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-medium',
                        active
                          ? 'bg-[#F4B400] font-semibold text-[#14213D]'
                          : 'text-white/85 hover:bg-white/10',
                      )}
                    >
                      {item.icon}
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
              <div className="border-t border-white/10 p-3">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Right column: fixed top bar + independently scrollable main content */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="z-30 flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setAdminDrawerOpen(true)}
                aria-label="Open menu"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#14213D] hover:bg-slate-100 md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="text-sm font-semibold text-[#14213D] md:text-base">
                {navItems.find((n) => location.pathname.startsWith(n.to))?.label ?? 'Admin Console'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <NotificationBell />
              <div className="hidden items-center gap-2 sm:flex">
                <Avatar name={user?.name} size="sm" />
                <span className="text-xs font-semibold text-[#14213D]">{user?.name}</span>
              </div>
            </div>
          </header>

          <main className="min-w-0 flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
        </div>
      </div>
    );
  }

  // Customer & Driver layout
  return (
    <div className="min-h-screen bg-[#F6F7F9] pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-[#14213D] bg-[#14213D] text-white">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-4 py-2.5">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#F4B400] font-mono text-base font-bold text-[#14213D]">
              J
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight sm:text-base">
                Jana Car Service
              </span>
              <span className="ml-2 hidden rounded bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white sm:inline-block">
                {user?.role}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <nav className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'flex min-h-[40px] items-center gap-2 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
                    location.pathname === item.to
                      ? 'bg-[#F4B400] font-semibold text-[#14213D]'
                      : 'text-white/85 hover:bg-white/10',
                  )}
                >
                  {item.icon}
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className="rounded-[8px] bg-white text-[#14213D]">
              <NotificationBell />
            </div>

            <div className="hidden items-center gap-2 sm:flex">
              <Avatar name={user?.name} size="sm" />
              <span className="text-xs font-medium text-white/90">{user?.name}</span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[40px] items-center gap-1.5 rounded-[8px] border border-white/20 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/10"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {user?.mustChangePassword && (
        <div className="border-b border-amber-300 bg-[#F4B400]/20 px-4 py-2 text-center text-xs font-medium text-[#14213D]">
          You are using a temporary password. Please update your password in your Profile.
        </div>
      )}

      {needsTermsAcceptance && location.pathname !== '/terms' && (
        <div className="border-b border-[#B3261E]/30 bg-[#B3261E]/10 px-4 py-2 text-center text-xs font-medium text-[#B3261E]">
          Updated Terms &amp; Conditions require your acceptance.{' '}
          <Link to="/terms" className="inline-flex items-center gap-1 font-bold underline">
            <FileText className="h-3.5 w-3.5" />
            Review &amp; Accept
          </Link>
        </div>
      )}

      <div className="mx-auto max-w-[1200px] px-4 py-5">
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {/* Customer & Driver bottom navigation (< 1024px) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-slate-200 bg-white py-1 lg:hidden">
        {navItems.slice(0, 4).map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={cn(
              'flex min-h-[44px] min-w-[60px] flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium',
              location.pathname === item.to ? 'font-bold text-[#14213D]' : 'text-slate-500',
            )}
          >
            <span
              className={cn(
                'rounded-[6px] px-2 py-0.5',
                location.pathname === item.to && 'bg-[#F4B400] text-[#14213D]',
              )}
            >
              {item.icon}
            </span>
            <span className="max-w-[72px] truncate">{item.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
