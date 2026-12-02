import { csrfHeader } from '@/domains/member/api/memberApi';
import { apiClient } from '@/shared/lib/http/apiClient';

export type PlaceReport = {
  id: number;
  placeId: number;
  placeName: string | null;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  resolutionReason: string | null;
  createdAt: string;
};

export type PlaceReportPage = { items: PlaceReport[]; page: number; size: number; totalElements: number };

const reportsUrl = '/api/v1/members/me/place-reports';

export async function submitPlaceReport(placeId: number, reason: string) {
  return (await apiClient.post<PlaceReport>(`/api/v1/places/${placeId}/reports`, { reason },
    { headers: await csrfHeader() })).data;
}

export async function getMyPlaceReports(page: number, signal: AbortSignal) {
  return (await apiClient.get<PlaceReportPage>(reportsUrl, { params: { page, size: 10 }, signal })).data;
}

export async function getMyPlaceReport(reportId: number, signal: AbortSignal) {
  return (await apiClient.get<PlaceReport>(`${reportsUrl}/${reportId}`, { signal })).data;
}
