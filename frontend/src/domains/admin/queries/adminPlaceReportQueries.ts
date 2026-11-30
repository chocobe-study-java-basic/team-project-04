import { queryOptions } from '@tanstack/react-query';
import type { PlaceReport } from '@/domains/place/api/placeReportApi';
import { getAdminPlaceReport, getAdminPlaceReports } from '../api/adminPlaceReportApi';

export const adminPlaceReportListKey = ['admin', 'place-reports', 'list'] as const;

export function adminPlaceReportListQuery(page: number, status: PlaceReport['status'] | '') {
  return queryOptions({
    queryKey: [...adminPlaceReportListKey, page, status],
    queryFn: ({ signal }) => getAdminPlaceReports(page, status, signal),
  });
}

export function adminPlaceReportDetailQuery(id: number) {
  return queryOptions({
    queryKey: ['admin', 'place-reports', 'detail', id],
    queryFn: ({ signal }) => getAdminPlaceReport(id, signal),
  });
}
