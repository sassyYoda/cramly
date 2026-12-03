import { Navigate, Outlet, useLocation } from "react-router-dom";
import { PageLoading } from "@/components/PageState";
import { useAuth } from "@/context/auth-context";

export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoading />;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}
