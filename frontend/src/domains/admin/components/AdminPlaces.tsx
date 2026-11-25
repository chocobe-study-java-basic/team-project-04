'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { adminPlaceNewHref, readAdminPlaceFilters } from '../navigation/adminPlaceRoutes';
import AdminPlaceReview from './AdminPlaceReview/AdminPlaceReview';
import { placeSecondaryButton } from './adminPlaceStyles';

export default function AdminPlaces() {
  const filters = readAdminPlaceFilters(useSearchParams());

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight">장소 관리</h1>
        <Link href={adminPlaceNewHref(filters)} className={placeSecondaryButton}>새 장소 등록</Link>
      </header>
      <AdminPlaceReview filters={filters} />
    </div>
  );
}
