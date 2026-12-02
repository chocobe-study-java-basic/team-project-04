import { Suspense } from 'react';
import AdminPlaceReports from './AdminPlaceReports';

export default function Page() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">오류 제보</h1>
      <Suspense fallback={<p role="status">제보를 불러오고 있어요.</p>}>
        <AdminPlaceReports />
      </Suspense>
    </>
  );
}
