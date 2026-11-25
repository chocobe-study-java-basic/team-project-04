import { queryOptions } from '@tanstack/react-query';
import { getAdminPlaceDetail, getAdminPlaceEditOptions, getDraftPlaces } from '../api/adminApi';

export const adminDraftPlacesKey = ['admin', 'places', 'drafts'];

export const adminPlaceEditOptionsQuery = queryOptions({
  queryKey: ['admin', 'places', 'edit-options'],
  queryFn: ({ signal }) => getAdminPlaceEditOptions(signal),
});

export function adminDraftPlacesQuery(filters: { page: number; query: string; status?: 'DRAFT' | 'PUBLISHED' | 'HIDDEN' }) {
  return queryOptions({
    queryKey: [...adminDraftPlacesKey, filters],
    queryFn: ({ signal }) => getDraftPlaces(filters, signal),
  });
}

export function adminPlaceDetailQuery(placeId: number) {
  return queryOptions({
    queryKey: ['admin', 'places', 'detail', placeId],
    queryFn: ({ signal }) => getAdminPlaceDetail(placeId, signal),
  });
}
