'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import AdminPlaceDetail from '@/domains/admin/components/AdminPlaceReview/AdminPlaceDetail';
import { placePanel, placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { adminPlaceHref, readAdminPlaceFilters, readPositiveInteger } from '@/domains/admin/navigation/adminPlaceRoutes';

export default function AdminPlaceDetailPage() {
  const params = useSearchParams();
  const placeId = readPositiveInteger(params.get('id'));
  const listHref = adminPlaceHref(readAdminPlaceFilters(params));

  return (
    <div>
      <Link href={listHref} className={`${placeSecondaryButton} mb-4`}>
        <ChevronLeft size={16} aria-hidden /> 목록으로
      </Link>
      <div className={placePanel}>
        {placeId === null ? (
          <>
            <h1 className="text-2xl font-extrabold tracking-tight">장소 상세</h1>
            <p role="alert" className="mt-4 text-sm text-red-700">장소 주소를 확인해 주세요.</p>
          </>
        ) : <AdminPlaceDetail key={placeId} placeId={placeId} />}
      </div>
    </div>
  );
}
