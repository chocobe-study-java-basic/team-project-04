import { Suspense } from 'react';
import AdminPlaces from '@/domains/admin/components/AdminPlaces';

export default function Page() {
  return (
    <Suspense fallback={<p role="status">장소 목록을 준비하고 있어요.</p>}>
      <AdminPlaces />
    </Suspense>
  );
}
