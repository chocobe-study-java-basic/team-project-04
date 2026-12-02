import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/lib/http/apiError';
import { deletePlaceVerificationSource, updatePlaceVerificationSource } from '../../api/adminApi';
import { adminPlaceDetailQuery } from '../../queries/adminPlacesQuery';
import type { AdminPlaceSource, PlaceVerificationInput } from '../../types/adminPlace.type';
import { placePanel, placeSecondaryButton } from '../adminPlaceStyles';
import PlaceVerificationFields from './PlaceVerificationFieldsForm';
import { placeVerificationFields, readPlaceVerification } from './placeVerificationFields';

type SourceAction = { type: 'edit'; input: PlaceVerificationInput } | { type: 'delete' };

function SourceEditor({ placeId, source }: { placeId: number; source: AdminPlaceSource }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [message, setMessage] = useState('');
  const queryClient = useQueryClient();
  const mutation = useMutation({
    scope: { id: `admin-place:${placeId}` },
    mutationFn: (action: SourceAction) => action.type === 'edit'
      ? updatePlaceVerificationSource(placeId, source.sourceRecordId, action.input)
      : deletePlaceVerificationSource(placeId, source.sourceRecordId),
    onSuccess: async detail => {
      const { queryKey } = adminPlaceDetailQuery(placeId);
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData(queryKey, detail);
      setMode('view');
    },
  });

  function changeMode(next: typeof mode) {
    mutation.reset();
    setMessage('');
    setMode(next);
  }

  function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) return;
    mutation.reset();
    setMessage('');
    const input = readPlaceVerification(new FormData(event.currentTarget));
    if (typeof input === 'string') {
      setMessage(input);
      return;
    }
    mutation.mutate({ type: 'edit', input });
  }

  const error = mutation.error instanceof ApiError ? mutation.error.message : '출처 변경을 저장하지 못했어요.';
  const restriction = source.management === 'NOTICE_LINKED'
    ? '공지에 연결된 출처는 변경할 수 없어요.'
    : source.management !== 'EDITABLE' && '장소 검수에서 직접 등록한 출처만 변경할 수 있어요.';

  return (
    <li className="space-y-3 rounded-lg border border-slate-200 p-4 text-sm">
      <p className="font-medium wrap-anywhere">{source.url ?? 'URL 없음'}</p>
      <p className="wrap-anywhere text-slate-600">
        확인 항목 {source.verifiedFields?.split(',').map(field => placeVerificationFields.get(field) ?? (field === 'notice' ? '공지' : field)).join(', ') || '미확인'}
      </p>
      <p className="text-slate-600">확인일 {source.verifiedAt?.slice(0, 10) ?? '미확인'}</p>
      {restriction ? <p className="text-slate-600">{restriction}</p> : (
        <>
          {mode === 'view' && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={placeSecondaryButton} onClick={() => changeMode('edit')}>출처 수정</button>
              <button type="button" className={placeSecondaryButton} onClick={() => changeMode('delete')}>출처 삭제</button>
            </div>
          )}
          {mode === 'edit' && (
            <form aria-label="저장된 확인 출처 수정" onSubmit={update}>
              <fieldset disabled={mutation.isPending} className="min-w-0 space-y-3">
                <PlaceVerificationFields source={source} />
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={placeSecondaryButton}>출처 수정 저장</button>
                  <button type="button" className={placeSecondaryButton} onClick={() => changeMode('view')}>취소</button>
                </div>
              </fieldset>
            </form>
          )}
          {mode === 'delete' && (
            <div className="space-y-2" role="group" aria-label="출처 삭제 확인">
              <p>위 출처를 삭제할까요?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={placeSecondaryButton} disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ type: 'delete' })}>출처 삭제 확인</button>
                <button type="button" className={placeSecondaryButton} disabled={mutation.isPending}
                  onClick={() => changeMode('view')}>취소</button>
              </div>
            </div>
          )}
        </>
      )}
      {mutation.isPending && <p role="status">출처 변경을 저장하고 있어요.</p>}
      {mutation.isSuccess && mode === 'view' && <p role="status">출처를 수정했어요.</p>}
      {(message || mutation.isError) && <p role="alert" className="text-red-700">{message || error}</p>}
    </li>
  );
}

export default function AdminPlaceSources({ placeId, sources }: { placeId: number; sources: AdminPlaceSource[] }) {
  return (
    <section className={`${placePanel} space-y-3`} aria-labelledby="stored-place-sources">
      <h2 id="stored-place-sources" className="text-base font-bold">저장된 확인 출처</h2>
      {sources.length === 0 ? <p className="text-sm text-slate-600">등록된 출처가 없어요.</p> : (
        <ul className="space-y-3">
          {sources.map(source => <SourceEditor key={source.sourceRecordId} placeId={placeId} source={source} />)}
        </ul>
      )}
    </section>
  );
}
