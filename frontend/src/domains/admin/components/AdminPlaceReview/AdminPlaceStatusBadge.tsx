import StatusBadge from '@/shared/components/StatusBadge';
import { adminPlaceStatuses } from '../../navigation/adminPlaceRoutes';
import type { AdminPlace } from '../../types/adminPlace.type';

export default function AdminPlaceStatusBadge({ status }: { status: AdminPlace['status'] }) {
  const label = adminPlaceStatuses.find(option => option.value === status)?.label;
  return <StatusBadge tone={status === 'PUBLISHED' ? 'success' : 'neutral'}>{label}</StatusBadge>;
}
