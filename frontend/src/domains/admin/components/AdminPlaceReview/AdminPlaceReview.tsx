import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { adminPlaceHref, adminPlaceStatuses, maxAdminPlacePage, readAdminPlaceStatus } from '../../navigation/adminPlaceRoutes';
import { adminPlacesQuery } from '../../queries/adminPlacesQuery';
import type { AdminPlaceFilters } from '../../types/adminPlace.type';
import { placeField, placePanel, placeSecondaryButton } from '../adminPlaceStyles';

export default function AdminPlaceReview({ filters }: { filters: AdminPlaceFilters }) {
  const router = useRouter();
  const places = useQuery(adminPlacesQuery(filters));
  const result = places.data;
  const hasNext = result !== undefined && result.page < maxAdminPlacePage
    && (result.page + 1) * result.size < result.totalElements;

  function searchPlaces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get('query');
    if (typeof query === 'string') {
      router.push(adminPlaceHref({ ...filters, query: query.trim(), page: 0 }));
    }
  }

  return (
    <section className={placePanel} aria-labelledby="admin-places-heading">
      <h2 id="admin-places-heading" className="text-base font-bold">장소 목록</h2>
      <form onSubmit={searchPlaces} role="search" aria-label="장소 검색" className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 basis-44 flex-col gap-1 text-sm font-medium">
          장소명 또는 별칭
          <input key={filters.query} name="query" type="search" maxLength={100} defaultValue={filters.query} className={placeField} />
        </label>
        <button type="submit" className={placeSecondaryButton}><Search size={16} aria-hidden /> 검색</button>
        <label className="flex w-full flex-col gap-1 text-sm font-medium sm:w-auto">
          상태
          <select className={placeField} value={filters.status ?? ''} onChange={event => {
            const status = readAdminPlaceStatus(event.target.value);
            router.push(adminPlaceHref({ ...filters, status, page: 0 }));
          }}>
            <option value="">전체</option>
            {adminPlaceStatuses.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </form>

      {places.isPending && <p className="mt-4 text-sm text-slate-600" role="status">장소 목록을 불러오고 있어요.</p>}
      {places.isError && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-700">장소 목록을 불러오지 못했어요.</p>
          <button type="button" className={placeSecondaryButton} disabled={places.isFetching} onClick={() => void places.refetch()}>
            다시 시도
          </button>
        </div>
      )}
      {places.isSuccess && result && (
        <>
          {result.items.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">
              {filters.query || filters.status ? '조건에 맞는 장소가 없어요.' : '등록된 장소가 없어요.'}
            </p>
          ) : (
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {result.items.map(place => (
                <li key={place.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 p-3 text-sm wrap-anywhere">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 font-semibold">{place.name ?? '이름 없음'}</h3>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                      {adminPlaceStatuses.find(status => status.value === place.status)?.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">#{place.id} · {place.address ?? '주소 없음'}</p>
                  <Link href={adminPlaceHref(filters, place.id)} className={`${placeSecondaryButton} mt-auto self-start`}
                    aria-label={`${place.name ?? `장소 #${place.id}`} 상세 보기`}>
                    상세 보기
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {(result.page > 0 || hasNext) && (
            <nav aria-label="장소 목록 페이지" className="mt-4 flex flex-wrap items-center justify-between gap-2">
              {result.page > 0 ? (
                <Link className={placeSecondaryButton} href={adminPlaceHref({ ...filters, page: result.page - 1 })}>
                  <ChevronLeft size={16} aria-hidden /> 이전
                </Link>
              ) : <span />}
              <span className="text-sm text-slate-600" aria-current="page">{result.page + 1}페이지</span>
              {hasNext ? (
                <Link className={placeSecondaryButton} href={adminPlaceHref({ ...filters, page: result.page + 1 })}>
                  다음 <ChevronRight size={16} aria-hidden />
                </Link>
              ) : <span />}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
