import { maxAdminPlacePage, readPositiveInteger } from '@/domains/admin/navigation/adminPlaceRoutes';

export function readNoticePlaceSearch(params: Pick<URLSearchParams, 'get'>) {
  const page = (readPositiveInteger(params.get('page')) ?? 1) - 1;
  return { query: params.get('query')?.trim().slice(0, 100) ?? '', page: page <= maxAdminPlacePage ? page : 0 };
}

type NoticePlaceSearch = ReturnType<typeof readNoticePlaceSearch>;

function withSearch(path: string, { query, page }: NoticePlaceSearch, placeId?: number, created?: 'draft' | 'published') {
  const params = new URLSearchParams();
  if (placeId !== undefined) params.set('id', String(placeId));
  if (query) params.set('query', query);
  if (page > 0) params.set('page', String(page + 1));
  if (created) params.set('created', created);
  return params.size ? `${path}?${params}` : path;
}

export function noticePlaceHref(search: NoticePlaceSearch, placeId?: number, created?: 'draft' | 'published') {
  return withSearch(placeId === undefined ? '/admin/notices/' : '/admin/notices/place/', search, placeId, created);
}

export function noticeCreateHref(search: NoticePlaceSearch, placeId: number) {
  return withSearch('/admin/notices/place/new/', search, placeId);
}
