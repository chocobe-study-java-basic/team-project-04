'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import AdminPlaceEditForm from '@/domains/admin/components/AdminPlaceReview/AdminPlaceEditForm';
import AdminPlaceSources from '@/domains/admin/components/AdminPlaceReview/AdminPlaceSources';
import { placePanel, placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { adminPlaceHref, readAdminPlaceFilters, readPositiveInteger } from '@/domains/admin/navigation/adminPlaceRoutes';
import { adminPlaceDetailQuery } from '@/domains/admin/queries/adminPlacesQuery';
import { ApiError } from '@/shared/lib/http/apiError';

function EditDraft({ placeId, detailHref }: { placeId: number; detailHref: string }) {
  const router = useRouter();
  const detail = useQuery(adminPlaceDetailQuery(placeId));
  const place = detail.data;
  if (place?.status === 'DRAFT') {
    return (
      <div className="space-y-6">
        <AdminPlaceEditForm place={place} onClose={() => router.replace(detailHref)}
          onSaved={() => router.replace(detailHref)} />
        <AdminPlaceSources placeId={placeId} sources={place.sources} />
      </div>
    );
  }
  const notFound = detail.error instanceof ApiError && detail.error.details.kind === 'http'
    && detail.error.details.status === 404;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">장소 초안 수정</h1>
      {detail.isPending && <p role="status">장소 정보를 불러오고 있어요.</p>}
      {detail.isSuccess && <p role="alert">초안 상태의 장소만 수정할 수 있어요.</p>}
      {detail.isError && (
        <>
          <p role="alert">{notFound ? '존재하지 않는 장소예요.' : '장소 정보를 불러오지 못했어요.'}</p>
          {!notFound && (
            <button type="button" className={placeSecondaryButton} disabled={detail.isFetching} onClick={() => void detail.refetch()}>
              다시 시도
            </button>
          )}
        </>
      )}
      <Link href={detailHref} className={placeSecondaryButton}>상세로 돌아가기</Link>
    </div>
  );
}

export default function EditAdminPlace() {
  const params = useSearchParams();
  const placeId = readPositiveInteger(params.get('id'));
  const filters = readAdminPlaceFilters(params);

  return (
    <div className={placePanel}>
      {placeId === null ? (
        <div className="space-y-4">
          <h1 className="text-2xl font-extrabold tracking-tight">장소 초안 수정</h1>
          <p role="alert">장소 주소를 확인해 주세요.</p>
          <Link href={adminPlaceHref(filters)} className={placeSecondaryButton}>목록으로</Link>
        </div>
      ) : <EditDraft key={placeId} placeId={placeId} detailHref={adminPlaceHref(filters, placeId)} />}
    </div>
  );
}
