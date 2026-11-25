import { Suspense } from 'react';
import NewAdminPlace from './_components/NewAdminPlace';

export default function Page() {
  return (
    <Suspense fallback={<p role="status">장소 초안 등록 화면을 준비하고 있어요.</p>}>
      <NewAdminPlace />
    </Suspense>
  );
}
