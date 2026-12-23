import { Navigate, Outlet } from 'react-router'
import { homePath, type Role } from '@/domain'
import { useCurrentTeacher } from './useCurrentTeacher'

// The API refuses the wrong role with a 403 whatever this does (ADR-0027);
// this only spares a student the teacher's screens, and the other way round.
// Like RequireSession, it renders while the session loads, so the right role
// never waits for an extra round trip.
export function RequireRole({ allow }: { allow: Role }) {
  const { data } = useCurrentTeacher()
  if (data && data.role !== allow) return <Navigate to={homePath(data.role)} replace />
  return <Outlet />
}
