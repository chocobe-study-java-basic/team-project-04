import type { AdminPlaceDetail, AdminPlaceEditOptions } from '../../types/adminPlace.type';
import { placeField, placeFieldLabel } from '../adminPlaceStyles';

type Props = {
  place?: AdminPlaceDetail;
  regions: AdminPlaceEditOptions['regions'];
  regionId: string;
  onRegionChange: (regionId: string) => void;
};

export default function AdminPlaceBasicFields({ place, regions, regionId, onRegionChange }: Props) {
  const creating = place === undefined;

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4">
      <legend className="px-1 text-sm font-bold">기본 정보</legend>
      <label className={placeFieldLabel}>
        지역
        <select className={placeField} value={regionId} required onChange={event => onRegionChange(event.target.value)}>
          {creating && <option value="" disabled>지역 선택</option>}
          {place && !regions.some(region => region.id === place.regionId)
            && <option value={place.regionId}>{place.regionName ?? `지역 #${place.regionId}`}</option>}
          {regions.map(region => <option key={region.id} value={region.id}>
            {region.parentName ? `${region.parentName} ${region.name}` : region.name}
          </option>)}
        </select>
      </label>
      <label className={placeFieldLabel}>
        장소명
        <input className={placeField} name="name" required={creating} maxLength={50} defaultValue={place?.name ?? ''} />
      </label>
      {place && (
        <label className={placeFieldLabel}>
          별칭
          <input className={placeField} name="nameAlias" maxLength={50} defaultValue={place.nameAlias ?? ''} />
        </label>
      )}
      <label className={placeFieldLabel}>
        주소
        <input className={placeField} name="address" required={creating} maxLength={100} defaultValue={place?.address ?? ''} />
      </label>
      {place && (
        <label className={placeFieldLabel}>
          공식 홈페이지
          <input className={placeField} name="homepage" type="url" maxLength={100} defaultValue={place.homepage ?? ''} />
        </label>
      )}
      <label className={placeFieldLabel}>
        소개
        <textarea className={placeField} name="description" maxLength={2000} rows={4} defaultValue={place?.description ?? ''} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={placeFieldLabel}>
          위도
          <input className={placeField} name="latitude" required={creating} type="number" min="-90" max="90"
            step={creating ? 'any' : '0.0000001'} defaultValue={place?.latitude ?? ''} />
        </label>
        <label className={placeFieldLabel}>
          경도
          <input className={placeField} name="longitude" required={creating} type="number" min="-180" max="180"
            step={creating ? 'any' : '0.0000001'} defaultValue={place?.longitude ?? ''} />
        </label>
      </div>
    </fieldset>
  );
}
