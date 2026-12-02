import { queryOptions } from '@tanstack/react-query';
import { getAdminPlaceDetail, getAdminPlaceEditOptions, getAdminPlaces } from '../api/adminApi';
import type { AdminPlaceFilters } from '../types/adminPlace.type';

export const adminPlacesKey = ['admin', 'places', 'list'];

export const adminPlaceEditOptionsQuery = queryOptions({
  queryKey: ['admin', 'places', 'edit-options'],
  queryFn: ({ signal }) => getAdminPlaceEditOptions(signal),
});

export function adminPlacesQuery(filters: AdminPlaceFilters) {
  return queryOptions({
    queryKey: [...adminPlacesKey, filters],
    queryFn: ({ signal }) => getAdminPlaces(filters, signal),
  });
}

export function adminPlaceDetailQuery(placeId: number) {
  return queryOptions({
    queryKey: ['admin', 'places', 'detail', placeId],
    queryFn: ({ signal }) => getAdminPlaceDetail(placeId, signal),
  });
}
