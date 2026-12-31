import { useQuery } from '@tanstack/react-query';
import {
  BellRing,
  Bookmark,
  Car,
  ClipboardList,
  CreditCard,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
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
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { api } from '@/services/api';
import type { Booking } from '@/types/api.types';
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
  const isMobile = useMediaQuery('(max-width: 767px)');

  const { data: driverBookings = [] } = useQuery({
    queryKey: ['driver-bookings'],
    enabled: user?.role === 'driver',
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking[] }>('/bookings');
      return res.data.data;
    },
    refetchInterval: 10000,
  });

  const incomingDriverRequests =
    user?.role === 'driver'
      ? driverBookings.filter((b) => b.status === 'CONFIRMED').length
      : 0;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems: NavItem[] =
    user?.role === 'customer'
      ? [
          {
            to: '/customer/search',
            label: 'Home',
            icon: <Home className="h-5 w-5" />,
          },
          { to: '/customer/bookings', label: 'Bookings', icon: <ClipboardList className="h-5 w-5" /> },
          { to: '/customer/cars', label: 'My Cars', icon: <Car className="h-5 w-5" /> },
          { to: '/customer/places', label: 'Places', icon: <Bookmark className="h-5 w-5" /> },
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
            { to: '/admin/live-drivers', label: 'Active Drivers', icon: <Radio className="h-5 w-5" /> },
            { to: '/admin/customers', label: 'Customers', icon: <Users className="h-5 w-5" /> },
            { to: '/admin/bookings', label: 'Bookings', icon: <ClipboardList className="h-5 w-5" /> },
            { to: '/admin/payments', label: 'Payments', icon: <CreditCard className="h-5 w-5" /> },
            { to: '/admin/settlements', label: 'Settlements', icon: <Wallet className="h-5 w-5" /> },
            { to: '/admin/settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
            { to: '/admin/tools', label: 'Terms & Reports', icon: <FileText className="h-5 w-5" /> },
          ];

  const isAdmin = user?.role === 'admin';

  if (isMobile && user?.role === 'customer' && location.pathname === '/customer/search') {
    return <>{children}</>;
  }

  if (isAdmin) {
    return (
      <div className="flex h-screen overflow-hidden bg-[#F6F7F9]">
        {/* Admin Docked Sidebar: collapsed icons at 768-1023px (md:w-16), full at 1024px+ (lg:w-64) */}
        <aside className="hidden h-screen shrink-0 border-r border-[#14213D] bg-[#14213D] text-white md:flex md:w-16 md:flex-col lg:w-64">
          <div className="flex h-16 items-center justify-center border-b border-white/10 px-3 lg:justify-start lg:px-5">
            <Link to="/admin/dashboard" className="flex items-center gap-3">
              <img
                src="/images/jana-logo.jpg"
                alt="Jana Car Service"
                className="h-9 w-9 shrink-0 rounded-[10px] border border-white/15 object-cover shadow-xs"
              />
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
                  <img
                    src="/images/jana-logo.jpg"
                    alt="Jana Car Service"
                    className="h-8 w-8 rounded-[8px] border border-white/15 object-cover"
                  />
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
    <div className="min-h-screen bg-[#F6F7F9] pb-20 lg:pb-0">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-gradient-to-r from-[#14213D] via-[#172748] to-[#1d315a] text-white shadow-sm">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-2.5">
          <Link to="/" className="group flex min-w-0 items-center gap-2.5">
            <img
              src="/images/jana-logo.jpg"
              alt="Jana Car Service logo"
              className="h-10 w-10 shrink-0 rounded-[10px] border border-white/20 object-cover shadow-xs transition group-hover:scale-[1.03]"
            />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold leading-tight tracking-tight text-white sm:text-base">
                Jana Car Service
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#F4B400]">
                {user?.role === 'driver' ? 'Driver Partner' : 'Verified Chauffeurs'}
              </p>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <nav className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'flex min-h-[40px] items-center gap-2 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
                    location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
                      ? 'bg-[#F4B400] font-semibold text-[#14213D]'
                      : 'text-white/85 hover:bg-white/10',
                  )}
                >
                  {item.icon}
                  {item.label}
                  {user?.role === 'driver' &&
                    item.to === '/driver/dashboard' &&
                    incomingDriverRequests > 0 && (
                      <span className="rounded-full bg-[#B3261E] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {incomingDriverRequests}
                      </span>
                    )}
                </Link>
              ))}
            </nav>

            <NotificationBell tone="dark" />

            <Link
              to={user?.role === 'driver' ? '/driver/profile' : '/customer/profile'}
              className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/10 py-1 pl-1 pr-3 transition hover:bg-white/20 sm:flex"
            >
              <Avatar name={user?.name} size="sm" />
              <span className="max-w-[120px] truncate text-xs font-semibold text-white">
                {user?.name}
              </span>
            </Link>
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

      {user?.role === 'driver' &&
        incomingDriverRequests > 0 &&
        location.pathname !== '/driver/dashboard' && (
          <Link
            to="/driver/dashboard"
            className="flex items-center justify-center gap-2 border-b border-[#F4B400] bg-[#FFF9E6] px-4 py-2 text-xs font-bold text-[#14213D]"
          >
            <BellRing className="h-4 w-4 animate-bounce text-[#B3261E]" />
            <span>
              {incomingDriverRequests === 1
                ? '1 new booking request waiting for acceptance'
                : `${incomingDriverRequests} new booking requests waiting for acceptance`}
            </span>
            <span className="underline">Open Trips &gt;</span>
          </Link>
        )}

      <div className="mx-auto max-w-[1200px] px-3 py-3 sm:px-4 sm:py-5">
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {/* Customer & Driver bottom navigation (< 1024px) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-stretch justify-around gap-1 border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur-sm lg:hidden">
        {navItems.map((item) => {
          const isActive =
            location.pathname === item.to ||
            location.pathname.startsWith(`${item.to}/`);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                'flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[12px] px-1 py-1.5 text-[10px] transition-colors sm:text-[11px]',
                isActive
                  ? 'bg-[#14213D]/[0.07] font-bold text-[#14213D]'
                  : 'font-medium text-slate-400 hover:bg-slate-50 hover:text-[#14213D]',
              )}
            >
              <span>{item.icon}</span>
              <span className="max-w-full truncate">{item.label}</span>
              {user?.role === 'driver' &&
                item.to === '/driver/dashboard' &&
                incomingDriverRequests > 0 && (
                  <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B3261E] px-1 text-[9px] font-bold text-white">
                    {incomingDriverRequests}
                  </span>
                )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
