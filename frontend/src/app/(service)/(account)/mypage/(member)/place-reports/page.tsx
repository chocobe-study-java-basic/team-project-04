import { Suspense } from 'react';
import MyPlaceReports from './MyPlaceReports';

export default function Page() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">내 제보 상태</h1>
      <Suspense fallback={<p role="status" className="text-sm text-slate-600">제보를 불러오고 있어요.</p>}>
        <MyPlaceReports />
      </Suspense>
    </>
  );
}
