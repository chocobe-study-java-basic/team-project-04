import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, type FormEvent } from 'react';
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { adminPlaceHref, adminPlaceStatuses, maxAdminPlacePage, readAdminPlaceStatus } from '../../navigation/adminPlaceRoutes';
import { adminPlacesQuery } from '../../queries/adminPlacesQuery';
import DataTable from '@/shared/components/DataTable';
import type { AdminPlace, AdminPlaceFilters, AdminPlacePage } from '../../types/adminPlace.type';
import AdminPlaceStatusBadge from './AdminPlaceStatusBadge';
import { placeField, placePanel, placeSecondaryButton } from '../adminPlaceStyles';

export default function AdminPlaceReview({ filters }: { filters: AdminPlaceFilters }) {
  const router = useRouter();
  const places = useQuery(adminPlacesQuery(filters));
  const result = places.data;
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
      {places.isSuccess && result && <AdminPlaceTable result={result} filters={filters} />}
    </section>
  );
}

function AdminPlaceTable({ result, filters }: { result: AdminPlacePage; filters: AdminPlaceFilters }) {
  'use no memo';

  const { query, status, page } = filters;
  const columns = useMemo<ColumnDef<AdminPlace>[]>(() => [
    {
      accessorKey: 'name',
      header: '장소명',
      cell: ({ row }) => <span className="block min-w-24 font-semibold wrap-anywhere">{row.original.name ?? '이름 없음'}</span>,
    },
    {
      accessorKey: 'regionName',
      header: '지역',
      cell: ({ row }) => <span className="block min-w-20 wrap-anywhere">{row.original.regionName ?? '지역 미확인'}</span>,
    },
    {
      accessorKey: 'address',
      header: '주소',
      cell: ({ row }) => <span className="block min-w-32 wrap-anywhere">{row.original.address ?? '주소 없음'}</span>,
    },
    {
      accessorKey: 'status',
      header: '공개 상태',
      cell: ({ row }) => <AdminPlaceStatusBadge status={row.original.status} />,
    },
    {
      id: 'detail',
      header: '관리',
      cell: ({ row }) => (
        <Link href={adminPlaceHref({ query, status, page }, row.original.id)}
          className={`${placeSecondaryButton} whitespace-nowrap`}
          aria-label={`${row.original.name ?? `장소 #${row.original.id}`} 상세 보기`}>
          상세 보기
        </Link>
      ),
    },
  ], [query, status, page]);
  const table = useReactTable({
    columns,
    data: result.items,
    getRowId: place => String(place.id),
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: result.totalElements,
    state: { pagination: { pageIndex: result.page, pageSize: result.size } },
  });
  const hasPrevious = table.getCanPreviousPage();
  const hasNext = result.page < maxAdminPlacePage && table.getCanNextPage();

  return (
    <div className="mt-4">
      <DataTable table={table} label="장소 목록"
        emptyMessage={query || status ? '조건에 맞는 장소가 없어요.' : '등록된 장소가 없어요.'} />
      {(hasPrevious || hasNext) && (
        <nav aria-label="장소 목록 페이지" className="mt-4 flex flex-wrap items-center justify-between gap-2">
          {hasPrevious ? (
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
    </div>
  );
}
