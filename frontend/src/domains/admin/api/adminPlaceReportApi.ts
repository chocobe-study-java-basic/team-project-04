import { csrfHeader } from '@/domains/member/api/memberApi';
import type { PlaceReport, PlaceReportPage } from '@/domains/place/api/placeReportApi';
import { apiClient } from '@/shared/lib/http/apiClient';

export type AdminPlaceReportDetail = {
  report: PlaceReport;
  address: string | null;
  description: string | null;
  processorId: number | null;
};

export type ReportChanges = { name?: string; address?: string; description?: string };
export type ReportResolution =
  | { result: 'APPROVED'; reason: string; changes: ReportChanges }
  | { result: 'REJECTED'; reason: string };

const path = '/api/v1/admin/place-reports';

export async function getAdminPlaceReports(page: number, status: PlaceReport['status'] | '', signal: AbortSignal) {
  return (await apiClient.get<PlaceReportPage>(path, { params: { page, size: 10, status: status || undefined }, signal })).data;
}

export async function getAdminPlaceReport(id: number, signal: AbortSignal) {
  return (await apiClient.get<AdminPlaceReportDetail>(`${path}/${id}`, { signal })).data;
}

export async function resolvePlaceReport(id: number, input: ReportResolution) {
  return (await apiClient.patch<PlaceReport>(`${path}/${id}/resolution`, input, { headers: await csrfHeader() })).data;
}
