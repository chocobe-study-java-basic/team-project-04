import { maxAdminPlacePage, readPositiveInteger } from '@/domains/admin/navigation/adminPlaceRoutes';

export function readNoticePlaceSearch(params: Pick<URLSearchParams, 'get'>) {
  const page = (readPositiveInteger(params.get('page')) ?? 1) - 1;
  return { query: params.get('query')?.trim().slice(0, 100) ?? '', page: page <= maxAdminPlacePage ? page : 0 };
}

export function noticePlaceHref({ query, page }: ReturnType<typeof readNoticePlaceSearch>, placeId?: number) {
  const params = new URLSearchParams();
  if (placeId !== undefined) params.set('id', String(placeId));
  if (query) params.set('query', query);
  if (page > 0) params.set('page', String(page + 1));
  const path = placeId === undefined ? '/admin/notices/' : '/admin/notices/place/';
  return params.size ? `${path}?${params}` : path;
}
