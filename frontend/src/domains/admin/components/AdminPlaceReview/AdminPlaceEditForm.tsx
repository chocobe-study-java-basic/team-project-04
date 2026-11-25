import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { environmentCodes, seasonCodes } from '@/domains/place/api/placeApi';
import { ApiError } from '@/shared/lib/http/apiError';
import { updatePlaceDraft } from '../../api/adminApi';
import { adminPlaceDetailQuery, adminPlaceEditOptionsQuery, adminPlacesKey } from '../../queries/adminPlacesQuery';
import type { AdminPlaceDetail, PlaceDraftUpdateInput } from '../../types/adminPlace.type';
import { placeField, placeFieldLabel, placeSecondaryButton } from '../adminPlaceStyles';
import { placeVerificationFields } from './placeVerificationFields';

const environments = { ...environmentCodes, '실내·실외': 'MIXED' };
const basicTextFields = [
  { key: 'name', label: '장소명', maxLength: 50, type: 'text' },
  { key: 'nameAlias', label: '별칭', maxLength: 50, type: 'text' },
  { key: 'address', label: '주소', maxLength: 100, type: 'text' },
  { key: 'homepage', label: '공식 홈페이지', maxLength: 100, type: 'url' },
] as const;

type EditableActivity = Omit<AdminPlaceDetail['activities'][number], 'placeActivityId'>;

function focusHeading(heading: HTMLHeadingElement | null) {
  heading?.focus();
}

function activityValues(activities: EditableActivity[]) {
  return activities.map(({ activityTypeId, environmentType, seasons }) => ({
    activityTypeId, environmentType, seasons: [...seasons].sort(),
  }));
}

export default function AdminPlaceEditForm({ place: initialPlace, onClose, onSaved }: {
  place: AdminPlaceDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const options = useQuery(adminPlaceEditOptionsQuery);
  const queryClient = useQueryClient();
  const [place] = useState(initialPlace);
  const [regionId, setRegionId] = useState(place.regionId);
  const [activities, setActivities] = useState<EditableActivity[]>(place.activities);
  const [activityToAdd, setActivityToAdd] = useState('');
  const [message, setMessage] = useState('');
  const save = useMutation({
    mutationFn: (input: PlaceDraftUpdateInput) => updatePlaceDraft(place.id, input),
    onSuccess: async updated => {
      const { queryKey } = adminPlaceDetailQuery(place.id);
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: adminPlacesKey });
      onSaved();
    },
  });
  const regions = options.data?.regions ?? [];
  const addable = (options.data?.activities ?? []).filter(option =>
    !activities.some(activity => activity.activityTypeId === option.id));
  const error = save.error instanceof ApiError
    ? (save.error.details.kind === 'http' ? save.error.details.fieldErrors[0]?.message : undefined) ?? save.error.message
    : '초안을 저장하지 못했어요. 다시 시도해 주세요.';

  function addActivity() {
    const selected = addable.find(option => String(option.id) === activityToAdd);
    if (!selected) return;
    setActivities(current => [...current, {
      activityTypeId: selected.id, activityTypeName: selected.name, environmentType: null, seasons: [],
    }]);
    setActivityToAdd('');
  }

  function changeActivity(id: number, fields: Partial<Pick<EditableActivity, 'environmentType' | 'seasons'>>) {
    setActivities(current => current.map(activity => activity.activityTypeId === id ? { ...activity, ...fields } : activity));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    setMessage('');
    save.reset();

    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? '').trim() || null;
    const latitude = field('latitude');
    const longitude = field('longitude');
    const basicInfo = {
      regionId,
      name: field('name'),
      nameAlias: field('nameAlias'),
      address: field('address'),
      description: field('description'),
      latitude: latitude === null ? null : Number(latitude),
      longitude: longitude === null ? null : Number(longitude),
      homepage: field('homepage'),
    };
    const updatedActivities = activityValues(activities);
    const url = field('sourceUrl');
    const verifiedOn = field('verifiedOn');
    const checked = form.getAll('verifiedFields');
    const verifiedFields = [...placeVerificationFields.keys()].filter(key => checked.includes(key));
    const input: PlaceDraftUpdateInput = {};
    const originalFields = new Map(Object.entries(place));
    if (Object.entries(basicInfo).some(([key, value]) => {
      const original = originalFields.get(key);
      return (typeof original === 'string' ? original.trim() || null : original) !== value;
    })) {
      input.basicInfo = basicInfo;
    }
    if (JSON.stringify(updatedActivities) !== JSON.stringify(activityValues(place.activities))) {
      input.activities = updatedActivities;
    }
    if (url || verifiedOn || verifiedFields.length > 0) {
      if (!url || !verifiedOn || verifiedFields.length === 0) {
        setMessage('출처를 기록하려면 확인 항목, URL과 확인일을 모두 입력해 주세요.');
        return;
      }
      if (!/^https?:\/\//i.test(url)) {
        setMessage('출처 URL은 http:// 또는 https://로 시작해야 해요.');
        return;
      }
      if (verifiedFields.join(',').length > 50) {
        setMessage('한 출처에 저장할 수 있는 확인 항목 수를 초과했어요. 일부 항목을 해제해 주세요.');
        return;
      }
      input.source = { url, verifiedOn, verifiedFields };
    }
    if (!input.basicInfo && !input.activities && !input.source) {
      setMessage('수정할 정보나 확인한 출처를 입력해 주세요.');
      return;
    }
    save.mutate(input);
  }

  return (
    <form aria-labelledby="edit-place-heading" className="space-y-4" onSubmit={submit}>
      <h1 id="edit-place-heading" ref={focusHeading} tabIndex={-1} className="text-2xl font-extrabold tracking-tight">장소 초안 수정</h1>
      {options.isPending && <p role="status" className="text-sm text-slate-600">지역과 종목을 불러오고 있어요.</p>}
      {options.isError && <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm text-red-700">지역과 종목 목록을 불러오지 못했어요.</p>
        <button type="button" className={placeSecondaryButton} disabled={options.isFetching}
          onClick={() => void options.refetch()}>다시 시도</button>
      </div>}
      <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
        <label className={placeFieldLabel}>
          지역
          <select className={placeField} value={regionId} onChange={event => setRegionId(Number(event.target.value))}>
            {!regions.some(region => region.id === place.regionId)
              && <option value={place.regionId}>{place.regionName ?? `지역 #${place.regionId}`}</option>}
            {regions.map(region => <option key={region.id} value={region.id}>
              {region.parentName ? `${region.parentName} ${region.name}` : region.name}
            </option>)}
          </select>
        </label>
        {basicTextFields.map(({ key, label, maxLength, type }) => (
          <label key={key} className={placeFieldLabel}>
            {label}
            <input className={placeField} name={key} type={type} maxLength={maxLength} defaultValue={place[key] ?? ''} />
          </label>
        ))}
        <label className={placeFieldLabel}>
          소개
          <textarea className={placeField} name="description" maxLength={2000} rows={4} defaultValue={place.description ?? ''} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={placeFieldLabel}>
            위도
            <input className={placeField} name="latitude" type="number" min="-90" max="90" step="0.0000001"
              defaultValue={place.latitude ?? ''} />
          </label>
          <label className={placeFieldLabel}>
            경도
            <input className={placeField} name="longitude" type="number" min="-180" max="180" step="0.0000001"
              defaultValue={place.longitude ?? ''} />
          </label>
        </div>
        <fieldset className="min-w-0 space-y-3 border-t border-slate-200 pt-2">
          <legend className="text-sm font-bold">종목과 시즌</legend>
          {activities.map(activity => (
            <fieldset key={activity.activityTypeId} className="min-w-0 space-y-2 rounded-lg border border-slate-200 px-3 pb-3">
              <legend className="px-1 text-sm font-semibold">{activity.activityTypeName || '이름 없음'}</legend>
              <label className={placeFieldLabel}>
                실내외 구분
                <select className={placeField} value={activity.environmentType ?? ''}
                  onChange={event => changeActivity(activity.activityTypeId, { environmentType: event.target.value || null })}>
                  <option value="">미확인</option>
                  {Object.entries(environments).map(([label, value]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <fieldset className="min-w-0">
                <legend className="mb-1 text-sm text-slate-700">시즌</legend>
                <div className="flex flex-wrap gap-x-3 gap-y-2">
                  {Object.entries(seasonCodes).map(([label, code]) => (
                    <label key={code} className="inline-flex items-center gap-1.5 text-sm">
                      <input type="checkbox" checked={activity.seasons.includes(code)} onChange={event => {
                        const seasons = event.target.checked ? [...activity.seasons, code] : activity.seasons.filter(season => season !== code);
                        changeActivity(activity.activityTypeId, { seasons });
                      }} />{label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <button type="button" className={placeSecondaryButton}
                onClick={() => setActivities(current => current.filter(item => item.activityTypeId !== activity.activityTypeId))}
                aria-label={`${activity.activityTypeName || '종목'} 제거`}>제거</button>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <label className={`${placeFieldLabel} flex-1 basis-40`}>
              추가할 종목
              <select className={placeField} value={activityToAdd} onChange={event => setActivityToAdd(event.target.value)}
                disabled={!addable.length}>
                <option value="">종목 선택</option>
                {addable.map(option => <option key={option.id} value={option.id}>
                  {option.categoryName ? `${option.categoryName} · ${option.name}` : option.name}
                </option>)}
              </select>
            </label>
            <button type="button" className={placeSecondaryButton} onClick={addActivity} disabled={!activityToAdd}>종목 추가</button>
          </div>
        </fieldset>
        <fieldset className="min-w-0 space-y-3 border-t border-slate-200 pt-2">
          <legend className="text-sm font-bold">확인 출처 (선택)</legend>
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm text-slate-700">확인 항목</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-2">
              {[...placeVerificationFields].map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="verifiedFields" value={key} />{label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className={placeFieldLabel}>
            출처 URL
            <input className={placeField} name="sourceUrl" type="url" maxLength={100} />
          </label>
          <label className={placeFieldLabel}>
            확인일
            <input className={placeField} name="verifiedOn" type="date" min="1000-01-01" max="9999-12-31" />
          </label>
        </fieldset>
      </fieldset>
      {(message || save.isError) && <p role="alert" className="text-sm text-red-700">{message || error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
          type="submit" disabled={save.isPending}>{save.isPending ? '저장 중…' : '수정 저장'}</button>
        <button type="button" className={placeSecondaryButton} disabled={save.isPending} onClick={onClose}>취소</button>
      </div>
    </form>
  );
}
