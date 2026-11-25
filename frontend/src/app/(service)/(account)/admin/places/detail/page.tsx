import { Suspense } from 'react';
import AdminPlaceDetailPage from './_components/AdminPlaceDetailPage';

export default function Page() {
  return (
    <Suspense fallback={<p role="status">장소 상세를 준비하고 있어요.</p>}>
      <AdminPlaceDetailPage />
    </Suspense>
  );
}
