import { Suspense } from 'react';
import EditAdminPlace from './_components/EditAdminPlace';

export default function Page() {
  return (
    <Suspense fallback={<p role="status">장소 초안 수정 화면을 준비하고 있어요.</p>}>
      <EditAdminPlace />
    </Suspense>
  );
}
