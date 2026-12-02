'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { readPositiveInteger } from '@/domains/admin/navigation/adminPlaceRoutes';
import { usePlaceDetail } from '@/domains/place/hooks/usePlaces';
import { ApiError } from '@/shared/lib/http/apiError';
import { noticePlaceHref, readNoticePlaceSearch } from '../../../noticePlaceRoutes';
import NoticeForm from '../../_components/NoticeForm';

export default function NoticeCreatePage() {
  const router = useRouter();
  const params = useSearchParams();
  const placeId = readPositiveInteger(params.get('id'));
  const search = readNoticePlaceSearch(params);
  const listHref = noticePlaceHref(search, placeId ?? undefined);
  const place = usePlaceDetail(placeId ?? NaN);
  const missing = place.error instanceof ApiError && place.error.details.kind === 'http' && place.error.details.status === 404;

  return (
    <div className="space-y-4">
      <Link href={listHref} className={placeSecondaryButton}>
        <ChevronLeft size={16} aria-hidden /> {placeId === null ? '장소 목록으로' : '공지 목록으로'}
      </Link>
      <h1 className="text-3xl font-extrabold tracking-tight">공지 작성</h1>
      {placeId === null || missing ? (
        <p role="alert" className="text-sm text-red-700">{missing ? '공개된 장소를 찾을 수 없어요.' : '장소 주소를 확인해 주세요.'}</p>
      ) : place.data ? (
        <>
          <p className="text-sm font-semibold wrap-anywhere">{place.data.name || '이름 미확인'}</p>
          <NoticeForm key={placeId} placeId={placeId} onCancel={() => router.replace(listHref)}
            onSaved={published => router.replace(noticePlaceHref(search, placeId, published ? 'published' : 'draft'))} />
        </>
      ) : place.isPending ? (
        <p role="status" className="text-sm text-slate-600">장소를 불러오고 있어요.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-700">장소를 불러오지 못했어요.</p>
          <button type="button" className={placeSecondaryButton} onClick={() => void place.refetch()}>다시 조회</button>
        </div>
      )}
    </div>
  );
}
