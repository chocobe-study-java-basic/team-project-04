import type { PlaceSelection } from '../types/placeApi.type';
import type { PlaceMapBounds } from '../types/kakaoMap.type';

const listKey = ['places', 'list'] as const;

export const placeQueryKeys = {
  catalog: ['places', 'filters'] as const,
  lists: listKey,
  list: (filters: Omit<PlaceSelection, 'sort'>, bounds: PlaceMapBounds | null) => [...listKey, filters, bounds] as const,
  detail: (id: number) => ['places', 'detail', id] as const,
};
