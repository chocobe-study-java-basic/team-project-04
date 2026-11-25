import type { AdminPlaceSource } from '../../types/adminPlace.type';
import { placeField, placeFieldLabel } from '../adminPlaceStyles';
import { placeVerificationFields } from './placeVerificationFields';

export default function PlaceVerificationFields({ source }: { source?: AdminPlaceSource }) {
  const checked = source?.verifiedFields?.split(',') ?? [];
  return (
    <div className="space-y-3">
      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm text-slate-700">확인 항목 (필수, 하나 이상)</legend>
        <div className="flex flex-wrap gap-x-3 gap-y-2">
          {[...placeVerificationFields].map(([key, label]) => (
            <label key={key} className="inline-flex items-center gap-1.5 text-sm">
              <input type="checkbox" name="verifiedFields" value={key} defaultChecked={checked.includes(key)} />{label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={placeFieldLabel}>
        출처 URL (필수)
        <input className={placeField} name="sourceUrl" type="url" maxLength={100} required defaultValue={source?.url ?? ''} />
      </label>
      <label className={placeFieldLabel}>
        확인일 (필수)
        <input className={placeField} name="verifiedOn" type="date" min="1000-01-01" max="9999-12-31"
          required defaultValue={source?.verifiedAt?.slice(0, 10) ?? ''} />
      </label>
    </div>
  );
}
