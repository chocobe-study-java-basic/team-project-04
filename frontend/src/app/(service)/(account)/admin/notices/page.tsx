import { Suspense } from 'react';
import AdminNotices from './_components/AdminNotices/AdminNotices';

export default function Page() {
  return <Suspense fallback={<p role="status">장소를 불러오고 있어요.</p>}><AdminNotices /></Suspense>;
}
