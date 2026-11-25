import type { AdminPlace, AdminPlaceFilters } from '../types/adminPlace.type';

export const adminPlaceStatuses = [
  { value: 'DRAFT', label: '초안' },
  { value: 'PUBLISHED', label: '공개' },
  { value: 'HIDDEN', label: '비공개' },
] as const satisfies readonly { value: AdminPlace['status']; label: string }[];

export const maxAdminPlacePage = 1_000_000;

export function readAdminPlaceStatus(value: string | null) {
  return adminPlaceStatuses.find(status => status.value === value)?.value ?? null;
}

export function readPositiveInteger(value: string | null) {
  if (value === null || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export function readAdminPlaceFilters(params: Pick<URLSearchParams, 'get'>): AdminPlaceFilters {
  const page = (readPositiveInteger(params.get('page')) ?? 1) - 1;
  return {
    query: params.get('query')?.trim().slice(0, 100) ?? '',
    status: readAdminPlaceStatus(params.get('status')),
    page: page <= maxAdminPlacePage ? page : 0,
  };
}

function placeHref(path: string, { query, status, page }: AdminPlaceFilters, placeId?: number) {
  const params = new URLSearchParams();
  if (placeId !== undefined) params.set('id', String(placeId));
  if (query) params.set('query', query);
  if (status) params.set('status', status);
  if (page > 0) params.set('page', String(page + 1));
  return params.size ? `${path}?${params}` : path;
}

export function adminPlaceHref(filters: AdminPlaceFilters, placeId?: number) {
  return placeHref(placeId === undefined ? '/admin/places/' : '/admin/places/detail/', filters, placeId);
}

export function adminPlaceNewHref(filters: AdminPlaceFilters) {
  return placeHref('/admin/places/new/', filters);
}

export function adminPlaceEditHref(filters: AdminPlaceFilters, placeId: number) {
  return placeHref('/admin/places/edit/', filters, placeId);
}
