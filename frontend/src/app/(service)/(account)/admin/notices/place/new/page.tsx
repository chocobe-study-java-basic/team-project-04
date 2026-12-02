import { Suspense } from 'react';
import NoticeCreatePage from './_components/NoticeCreatePage';

export default function Page() {
  return <Suspense fallback={<p role="status">장소를 불러오고 있어요.</p>}><NoticeCreatePage /></Suspense>;
}
