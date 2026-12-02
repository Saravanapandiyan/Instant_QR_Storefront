import React from 'react';
import { Navigate } from 'react-router-dom';
import { usePermissions } from '../hooks/usePermissions';
import { useRestaurants } from '../features/restaurants/hooks/useRestaurants';

/**
 * Keeps staff off pages their role does not include, even when they type the address.
 * Waits for the restaurant list first, because that is how the app knows who owns what.
 */
export const PageGuard: React.FC<{ path: string; children: React.ReactElement }> = ({ path, children }) => {
  const { isLoading } = useRestaurants();
  const { hasPageAccess, getDefaultAccessibleRoute } = usePermissions();
  if (isLoading) return null;
  if (!hasPageAccess(path)) return <Navigate to={getDefaultAccessibleRoute()} replace />;
  return children;
};
