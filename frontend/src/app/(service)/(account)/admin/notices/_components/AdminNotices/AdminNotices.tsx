'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, type FormEvent } from 'react';
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { placeField, placePanel, placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { noticePlaceSearchQuery } from '@/domains/admin/queries/adminNoticeQueries';
import type { PlacePage, PlaceSummary } from '@/domains/place/types/placeApi.type';
import DataTable from '@/shared/components/DataTable';
import { noticePlaceHref, readNoticePlaceSearch } from '../../noticePlaceRoutes';
import NoticePagination from '../NoticePagination';

export default function AdminNotices() {
  const router = useRouter();
  const search = readNoticePlaceSearch(useSearchParams());
  const places = useQuery(noticePlaceSearchQuery(search.query, search.page));

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get('query');
    if (typeof query === 'string') router.push(noticePlaceHref({ query: query.trim().slice(0, 100), page: 0 }));
  }

  return (
    <div>
      <h1 className="mb-5 text-3xl font-extrabold tracking-tight">공지 관리</h1>
      <section className={placePanel} aria-labelledby="notice-place-heading">
        <h2 id="notice-place-heading" className="text-base font-bold">장소 선택</h2>
        <form onSubmit={submitSearch} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-1 basis-44 flex-col gap-1 text-sm font-medium">
            장소명
            <input key={search.query} name="query" type="search" maxLength={100} defaultValue={search.query} className={placeField} />
          </label>
          <button type="submit" className={placeSecondaryButton}><Search size={16} aria-hidden /> 검색</button>
        </form>
        {places.isPending && <p role="status" className="mt-4 text-sm text-slate-600">장소를 검색하고 있어요.</p>}
        {places.isError && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-red-700">장소를 불러오지 못했어요.</p>
            <button type="button" className={placeSecondaryButton} onClick={() => void places.refetch()}>다시 검색</button>
          </div>
        )}
        {places.data && (
          <>
            <div className="mt-4">
              <NoticePlaceTable data={places.data} query={search.query} page={search.page} />
            </div>
            <NoticePagination label="장소 검색 결과 페이지" page={search.page} size={places.data.size} total={places.data.totalElements}
              onPageChange={page => router.push(noticePlaceHref({ ...search, page }))} />
          </>
        )}
      </section>
    </div>
  );
}

function NoticePlaceTable({ data, query, page }: {
  data: PlacePage;
  query: string;
  page: number;
}) {
  'use no memo';

  const columns = useMemo<ColumnDef<PlaceSummary>[]>(() => [
    {
      accessorKey: 'name',
      header: '장소명',
      cell: ({ row: { original } }) => (
        <span className="block min-w-24 font-semibold wrap-anywhere">{original.name || '이름 미확인'}</span>
      ),
    },
    {
      accessorKey: 'address',
      header: '주소',
      cell: ({ row: { original } }) => (
        <span className="block min-w-32 wrap-anywhere">{original.address || `장소 ID ${original.id}`}</span>
      ),
    },
    {
      id: 'manage',
      header: '관리',
      cell: ({ row: { original } }) => (
        <Link href={noticePlaceHref({ query, page }, original.id)} className={`${placeSecondaryButton} whitespace-nowrap`}
          aria-label={`${original.name || '이름 미확인'} 공지 관리`}>
          공지 관리
        </Link>
      ),
    },
  ], [query, page]);
  const table = useReactTable({
    columns,
    data: data.items,
    getRowId: place => String(place.id),
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: data.totalElements,
    state: { pagination: { pageIndex: page, pageSize: data.size } },
  });

  return <DataTable table={table} label="공지 관리 대상 장소" emptyMessage="검색 결과가 없어요." />;
}
