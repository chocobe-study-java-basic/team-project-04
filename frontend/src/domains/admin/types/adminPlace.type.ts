import type { PlaceDetailData, PlaceSummary } from '@/domains/place/types/placeApi.type';

export type AdminPlace = Pick<PlaceSummary, 'id' | 'name' | 'address'> & {
  status: 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
};

export type AdminPlacePage = {
  items: AdminPlace[];
  page: number;
  size: number;
  totalElements: number;
};

export type AdminPlaceFilters = {
  query: string;
  status: AdminPlace['status'] | null;
  page: number;
};

type AdminPlaceSource = Omit<PlaceDetailData['sources'][number], 'verifiedAt'> & {
  verifiedAt: string | null;
};

export type AdminPlaceDetail = AdminPlace &
  Pick<PlaceDetailData, 'nameAlias' | 'latitude' | 'longitude' | 'description' | 'homepage' | 'activities'> & {
    regionId: number;
    regionName: string | null;
    sources: AdminPlaceSource[];
  };

export type PlaceDraftInput = {
  regionId: number;
  name: string;
  address: string;
  description: string;
  latitude: number;
  longitude: number;
};

export type AdminPlaceEditOptions = {
  regions: { id: number; name: string; parentName: string | null }[];
  activities: { id: number; name: string; categoryName: string | null }[];
};

export type PlaceDraftUpdateInput = {
  basicInfo?: Pick<AdminPlaceDetail,
    'regionId' | 'name' | 'nameAlias' | 'address' | 'description' | 'latitude' | 'longitude' | 'homepage'>;
  activities?: Pick<AdminPlaceDetail['activities'][number], 'activityTypeId' | 'environmentType' | 'seasons'>[];
  source?: { url: string; verifiedFields: string[]; verifiedOn: string };
};
