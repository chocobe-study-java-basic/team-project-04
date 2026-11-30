import { Suspense } from 'react';
import NoticePlacePage from './_components/NoticePlacePage';

export default function Page() {
  return <Suspense fallback={<p role="status">장소를 불러오고 있어요.</p>}><NoticePlacePage /></Suspense>;
}
