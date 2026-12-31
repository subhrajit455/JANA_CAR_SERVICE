import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoadingSpinner } from '@/components/ui/Primitives';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { AppLayout } from '@/layouts/AppLayout';
import { AdminBookingsPage } from '@/pages/admin/AdminBookingsPage';
import { AdminCustomerDetailPage } from '@/pages/admin/AdminCustomerDetailPage';
import { AdminCustomersPage } from '@/pages/admin/AdminCustomersPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { AdminDriverDetailPage } from '@/pages/admin/AdminDriverDetailPage';
import { AdminDriversPage } from '@/pages/admin/AdminDriversPage';
import { AdminLiveDriversPage } from '@/pages/admin/AdminLiveDriversPage';
import { AdminPaymentsPage } from '@/pages/admin/AdminPaymentsPage';
import { AdminSettingsPage } from '@/pages/admin/AdminSettingsPage';
import { AdminSettlementsPage } from '@/pages/admin/AdminSettlementsPage';
import { AdminToolsPage } from '@/pages/admin/AdminToolsPage';
import { CustomerBookingDetailPage } from '@/pages/customer/CustomerBookingDetailPage';
import { CustomerBookingsPage } from '@/pages/customer/CustomerBookingsPage';
import { CustomerCarsPage } from '@/pages/customer/CustomerCarsPage';
import { CustomerDriverDetailPage } from '@/pages/customer/CustomerDriverDetailPage';
import { CustomerProfilePage } from '@/pages/customer/CustomerProfilePage';
import { CustomerSavedPlacesPage } from '@/pages/customer/CustomerSavedPlacesPage';
import { PlanYourRidePage } from '@/pages/customer/PlanYourRidePage';
import { SearchDriversPage } from '@/pages/customer/SearchDriversPage';
import { SelectCarPage } from '@/pages/customer/SelectCarPage';
import { DriverDashboardPage } from '@/pages/driver/DriverDashboardPage';
import { DriverLedgerPage } from '@/pages/driver/DriverLedgerPage';
import { DriverProfilePage } from '@/pages/driver/DriverProfilePage';
import { DriverTripDetailPage } from '@/pages/driver/DriverTripDetailPage';
import { CustomerRegisterPage } from '@/pages/public/CustomerRegisterPage';
import { DriverRegisterPage } from '@/pages/public/DriverRegisterPage';
import { DriverStatusPage } from '@/pages/public/DriverStatusPage';
import { LandingPage } from '@/pages/public/LandingPage';
import { LoginPage } from '@/pages/public/LoginPage';
import { TermsPage } from '@/pages/public/TermsPage';
import { NotificationsPage } from '@/pages/shared/NotificationsPage';
import { ProtectedRoute } from '@/routes/ProtectedRoute';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RootRoute() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner label="Loading Jana Car Service..." />;
  if (!user) return <LandingPage />;
  if (user.role === 'admin') return <Navigate to="/admin/dashboard" replace />;
  if (user.role === 'driver') return <Navigate to="/driver/dashboard" replace />;
  return <Navigate to="/customer/search" replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<RootRoute />} />
              <Route path="/landing" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register/customer" element={<CustomerRegisterPage />} />
              <Route path="/register/driver" element={<DriverRegisterPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/terms/:audience" element={<TermsPage />} />

              {/* Full-bleed mobile-first customer flow routes */}
              <Route
                path="/customer/plan-ride"
                element={
                  <ProtectedRoute allowedRoles={['customer']}>
                    <PlanYourRidePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/customer/select-car"
                element={
                  <ProtectedRoute allowedRoles={['customer']}>
                    <SelectCarPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/customer/drivers/:driverId"
                element={
                  <ProtectedRoute allowedRoles={['customer']}>
                    <CustomerDriverDetailPage />
                  </ProtectedRoute>
                }
              />

              {/* Customer routes */}
              <Route
                path="/customer/*"
                element={
                  <ProtectedRoute allowedRoles={['customer']}>
                    <AppLayout>
                      <Routes>
                        <Route path="search" element={<SearchDriversPage />} />
                        <Route path="bookings" element={<CustomerBookingsPage />} />
                        <Route path="bookings/:bookingId" element={<CustomerBookingDetailPage />} />
                        <Route path="cars" element={<CustomerCarsPage />} />
                        <Route path="places" element={<CustomerSavedPlacesPage />} />
                        <Route path="notifications" element={<NotificationsPage />} />
                        <Route path="profile" element={<CustomerProfilePage />} />
                        <Route path="*" element={<Navigate to="search" replace />} />
                      </Routes>
                    </AppLayout>
                  </ProtectedRoute>
                }
              />

              {/* Driver routes */}
              <Route
                path="/driver/*"
                element={
                  <ProtectedRoute allowedRoles={['driver']}>
                    <AppLayout>
                      <Routes>
                        <Route path="dashboard" element={<DriverDashboardPage />} />
                        <Route path="status" element={<DriverStatusPage />} />
                        <Route path="ledger" element={<DriverLedgerPage />} />
                        <Route path="trips/:bookingId" element={<DriverTripDetailPage />} />
                        <Route path="notifications" element={<NotificationsPage />} />
                        <Route path="profile" element={<DriverProfilePage />} />
                        <Route path="*" element={<Navigate to="dashboard" replace />} />
                      </Routes>
                    </AppLayout>
                  </ProtectedRoute>
                }
              />

              {/* Admin routes */}
              <Route
                path="/admin/*"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AppLayout>
                      <Routes>
                        <Route path="dashboard" element={<AdminDashboardPage />} />
                        <Route path="drivers" element={<AdminDriversPage />} />
                        <Route path="live-drivers" element={<AdminLiveDriversPage />} />
                        <Route path="drivers/:driverId" element={<AdminDriverDetailPage />} />
                        <Route path="customers" element={<AdminCustomersPage />} />
                        <Route path="customers/:customerId" element={<AdminCustomerDetailPage />} />
                        <Route path="bookings" element={<AdminBookingsPage />} />
                        <Route path="payments" element={<AdminPaymentsPage />} />
                        <Route path="settlements" element={<AdminSettlementsPage />} />
                        <Route path="settings" element={<AdminSettingsPage />} />
                        <Route path="tools" element={<AdminToolsPage />} />
                        <Route path="notifications" element={<NotificationsPage />} />
                        <Route path="*" element={<Navigate to="dashboard" replace />} />
                      </Routes>
                    </AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
