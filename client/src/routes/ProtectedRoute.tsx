import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { LoadingSpinner } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import type { UserRole } from '@/types/api.types';

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { user, loading, needsTermsAcceptance } = useAuth();

  if (loading) return <LoadingSpinner label="Checking session..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) {
    const fallback =
      user.role === 'admin'
        ? '/admin/dashboard'
        : user.role === 'driver'
          ? '/driver/dashboard'
          : '/customer/search';
    return <Navigate to={fallback} replace />;
  }
  if (needsTermsAcceptance && (user.role === 'customer' || user.role === 'driver')) {
    return <Navigate to="/terms" replace />;
  }
  return <>{children}</>;
}
