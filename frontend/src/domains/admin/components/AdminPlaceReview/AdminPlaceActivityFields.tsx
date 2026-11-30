import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { environmentCodes, seasonCodes } from '@/domains/place/api/placeApi';
import type { AdminPlaceDetail, AdminPlaceEditOptions } from '../../types/adminPlace.type';
import { placeField, placeFieldLabel, placeSecondaryButton } from '../adminPlaceStyles';

const environments = { ...environmentCodes, '실내·실외': 'MIXED' };
export type EditableActivity = Omit<AdminPlaceDetail['activities'][number], 'placeActivityId'>;

export function activityValues(activities: EditableActivity[]) {
  return activities.map(({ activityTypeId, environmentType, seasons }) => ({
    activityTypeId, environmentType, seasons: [...seasons].sort(),
  }));
}

export default function AdminPlaceActivityFields({ activities, setActivities, options }: {
  activities: EditableActivity[];
  setActivities: Dispatch<SetStateAction<EditableActivity[]>>;
  options: AdminPlaceEditOptions['activities'];
}) {
  const [activityToAdd, setActivityToAdd] = useState('');
  const addable = options.filter(option => !activities.some(activity => activity.activityTypeId === option.id));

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

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4">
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
  );
}
