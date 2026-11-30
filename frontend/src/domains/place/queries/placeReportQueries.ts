import { queryOptions } from '@tanstack/react-query';
import { getMyPlaceReport, getMyPlaceReports } from '../api/placeReportApi';

export const myPlaceReportsKey = (memberId: number) => ['member', memberId, 'place-reports'] as const;

export function myPlaceReportsQuery(memberId: number, page: number) {
  return queryOptions({
    queryKey: [...myPlaceReportsKey(memberId), 'list', page],
    queryFn: ({ signal }) => getMyPlaceReports(page, signal),
    refetchOnMount: 'always',
  });
}

export function myPlaceReportQuery(memberId: number, reportId: number) {
  return queryOptions({
    queryKey: [...myPlaceReportsKey(memberId), 'detail', reportId],
    queryFn: ({ signal }) => getMyPlaceReport(reportId, signal),
    refetchOnMount: 'always',
  });
}
