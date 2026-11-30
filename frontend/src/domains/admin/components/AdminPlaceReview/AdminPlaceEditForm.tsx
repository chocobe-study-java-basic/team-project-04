import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/lib/http/apiError';
import { updatePlaceDraft } from '../../api/adminApi';
import { adminPlaceDetailQuery, adminPlaceEditOptionsQuery, adminPlacesKey } from '../../queries/adminPlacesQuery';
import type { AdminPlaceDetail, PlaceDraftUpdateInput } from '../../types/adminPlace.type';
import { placeSecondaryButton } from '../adminPlaceStyles';
import AdminPlaceActivityFields, { activityValues } from './AdminPlaceActivityFields';
import type { EditableActivity } from './AdminPlaceActivityFields';
import AdminPlaceBasicFields from './AdminPlaceBasicFields';
import PlaceVerificationFields from './PlaceVerificationFieldsForm';
import { readPlaceVerification } from './placeVerificationFields';

function focusHeading(heading: HTMLHeadingElement | null) {
  heading?.focus();
}

export default function AdminPlaceEditForm({ place: initialPlace, onClose, onSaved }: {
  place: AdminPlaceDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const options = useQuery(adminPlaceEditOptionsQuery);
  const queryClient = useQueryClient();
  const [place] = useState(initialPlace);
  const [regionId, setRegionId] = useState(String(place.regionId));
  const [activities, setActivities] = useState<EditableActivity[]>(place.activities);
  const [message, setMessage] = useState('');
  const [addingSource, setAddingSource] = useState(false);
  const sourceFieldsId = useId();
  const save = useMutation({
    scope: { id: `admin-place:${place.id}` },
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
  const error = save.error instanceof ApiError
    ? (save.error.details.kind === 'http' ? save.error.details.fieldErrors[0]?.message : undefined) ?? save.error.message
    : '초안을 저장하지 못했어요. 다시 시도해 주세요.';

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
      regionId: Number(regionId),
      name: field('name'),
      nameAlias: field('nameAlias'),
      address: field('address'),
      description: field('description'),
      latitude: latitude === null ? null : Number(latitude),
      longitude: longitude === null ? null : Number(longitude),
      homepage: field('homepage'),
    };
    const updatedActivities = activityValues(activities);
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
    if (addingSource) {
      const source = readPlaceVerification(form);
      if (typeof source === 'string') {
        setMessage(source);
        return;
      }
      input.source = source;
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
        <AdminPlaceBasicFields place={place} regions={regions} regionId={regionId} onRegionChange={setRegionId} />
        <AdminPlaceActivityFields activities={activities} setActivities={setActivities}
          options={options.data?.activities ?? []} />
        <fieldset className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4">
          <legend className="text-sm font-bold">새 확인 출처 (선택)</legend>
          <button type="button" className={placeSecondaryButton} aria-expanded={addingSource} aria-controls={sourceFieldsId}
            onClick={() => {
              setAddingSource(!addingSource);
              setMessage('');
            }}>
            {addingSource ? '출처 추가 취소' : '확인 출처 추가'}
          </button>
          <div id={sourceFieldsId} hidden={!addingSource}>
            {addingSource && <PlaceVerificationFields />}
          </div>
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
