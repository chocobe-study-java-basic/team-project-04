'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { readPositiveInteger } from '@/domains/admin/navigation/adminPlaceRoutes';
import { usePlaceDetail } from '@/domains/place/hooks/usePlaces';
import { ApiError } from '@/shared/lib/http/apiError';
import NoticeWorkspace from './NoticeWorkspace';
import { noticeCreateHref, noticePlaceHref, readNoticePlaceSearch } from '../../noticePlaceRoutes';

export default function NoticePlacePage() {
  const params = useSearchParams();
  const placeId = readPositiveInteger(params.get('id'));
  const search = readNoticePlaceSearch(params);
  const created = params.get('created');
  const feedback = created === 'draft' ? '공지 초안을 저장했어요.' : created === 'published' ? '공지를 공개했어요.' : '';

  return (
    <div>
      <Link href={noticePlaceHref(search)} className={placeSecondaryButton}>
        <ChevronLeft size={16} aria-hidden /> 장소 목록으로
      </Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight">장소별 공지 관리</h1>
      {placeId === null ? <p role="alert" className="mt-4 text-sm text-red-700">장소 주소를 확인해 주세요.</p>
        : <PlaceNotices key={placeId} placeId={placeId} createHref={noticeCreateHref(search, placeId)} initialFeedback={feedback} />}
    </div>
  );
}

function PlaceNotices({ placeId, createHref, initialFeedback }: { placeId: number; createHref: string; initialFeedback: string }) {
  const detail = usePlaceDetail(placeId);
  const missing = detail.error instanceof ApiError && detail.error.details.kind === 'http' && detail.error.details.status === 404;

  if (detail.isPending) return <p role="status" className="mt-4 text-sm text-slate-600">장소를 불러오고 있어요.</p>;
  if (missing) return <p role="alert" className="mt-4 text-sm text-red-700">공개된 장소를 찾을 수 없어요.</p>;
  if (!detail.data) return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm text-red-700">장소를 불러오지 못했어요.</p>
      <button type="button" className={placeSecondaryButton} onClick={() => void detail.refetch()}>다시 조회</button>
    </div>
  );
  return <NoticeWorkspace place={detail.data} createHref={createHref} initialFeedback={initialFeedback} />;
}
