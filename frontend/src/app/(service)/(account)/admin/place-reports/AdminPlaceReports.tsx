'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { resolvePlaceReport, type AdminPlaceReportDetail, type ReportChanges, type ReportResolution } from '@/domains/admin/api/adminPlaceReportApi';
import { placeField, placeFieldLabel, placePanel, placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { adminPlaceDetailQuery, adminPlacesKey } from '@/domains/admin/queries/adminPlacesQuery';
import { adminPlaceReportDetailQuery, adminPlaceReportListKey, adminPlaceReportListQuery } from '@/domains/admin/queries/adminPlaceReportQueries';
import { placeQueryKeys } from '@/domains/place/queries/placeQueryKeys';
import type { PlaceReport, PlaceReportPage } from '@/domains/place/api/placeReportApi';
import DataTable from '@/shared/components/DataTable';
import StatusBadge, { type StatusBadgeTone } from '@/shared/components/StatusBadge';
import { ApiError } from '@/shared/lib/http/apiError';

const path = '/admin/place-reports/';
const statuses = {
  PENDING: { label: '접수', tone: 'neutral' },
  APPROVED: { label: '반영', tone: 'success' },
  REJECTED: { label: '반려', tone: 'danger' },
} satisfies Record<PlaceReport['status'], { label: string; tone: StatusBadgeTone }>;

function ReportStatus({ status }: { status: PlaceReport['status'] }) {
  const { label, tone } = statuses[status];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

function reportListHref(page: number, status: keyof typeof statuses | '') {
  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set('status', status);
  return `${path}?${params}`;
}

export default function AdminPlaceReports() {
  const params = useSearchParams();
  const pageValue = Number(params.get('page') ?? 0);
  const page = Number.isInteger(pageValue) && pageValue >= 0 && pageValue <= 1_000_000 ? pageValue : 0;
  const statusValue = params.get('status');
  const status = statusValue === 'PENDING' || statusValue === 'APPROVED' || statusValue === 'REJECTED' ? statusValue : '';
  const id = params.get('id');
  if (id === null) return <ReportList page={page} status={status} />;
  const reportId = Number(id);
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(reportId)) return <p role="alert">제보 주소를 확인해 주세요.</p>;
  return <ReportDetail key={reportId} reportId={reportId} listHref={reportListHref(page, status)} />;
}

function ReportList({ page, status }: { page: number; status: keyof typeof statuses | '' }) {
  const reports = useQuery(adminPlaceReportListQuery(page, status));
  return (
    <div className="space-y-4">
      <nav aria-label="제보 상태 필터" className="flex flex-wrap gap-2">
        {(['', 'PENDING', 'APPROVED', 'REJECTED'] as const).map(filter => (
          <Link key={filter} className={`${placeSecondaryButton} aria-[current=true]:border-indigo-600 aria-[current=true]:text-indigo-700`}
            aria-current={status === filter ? 'true' : undefined}
            href={reportListHref(0, filter)}>
            {filter ? statuses[filter].label : '전체'}
          </Link>
        ))}
      </nav>
      {reports.isPending && <p role="status">제보를 불러오고 있어요.</p>}
      {reports.isError && <p role="alert" className="text-sm text-red-700">제보를 불러오지 못했어요.{' '}
        <button type="button" className="underline" onClick={() => void reports.refetch()}>다시 시도</button></p>}
      {reports.isSuccess && <ReportTable data={reports.data} page={page} status={status} />}
    </div>
  );
}

function ReportTable({ data, page, status }: { data: PlaceReportPage; page: number; status: PlaceReport['status'] | '' }) {
  'use no memo';

  const listHref = reportListHref(page, status);
  const columns = useMemo<ColumnDef<PlaceReport>[]>(() => [
    {
      accessorKey: 'placeName',
      header: '대상 장소',
      cell: ({ row }) => <span className="block min-w-24 max-w-56 font-semibold wrap-anywhere">
        {row.original.placeName ?? '이름 미확인 장소'}
      </span>,
    },
    {
      accessorKey: 'reason',
      header: '제보 사유',
      cell: ({ row }) => <span className="line-clamp-2 min-w-36 max-w-md wrap-anywhere">{row.original.reason}</span>,
    },
    {
      accessorKey: 'status',
      header: '처리 상태',
      cell: ({ row }) => <ReportStatus status={row.original.status} />,
    },
    {
      accessorKey: 'createdAt',
      header: '접수일',
      cell: ({ row }) => <time className="whitespace-nowrap" dateTime={row.original.createdAt}>
        {row.original.createdAt.slice(0, 10)}
      </time>,
    },
    {
      id: 'detail',
      header: '관리',
      cell: ({ row }) => (
        <Link className={`${placeSecondaryButton} whitespace-nowrap`}
          href={`${listHref}&id=${row.original.id}`}
          aria-label={`${row.original.placeName ?? '이름 미확인 장소'} 제보 상세 보기`}>
          상세 보기
        </Link>
      ),
    },
  ], [listHref]);
  const table = useReactTable({
    columns,
    data: data.items,
    getRowId: report => String(report.id),
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: data.totalElements,
    state: { pagination: { pageIndex: page, pageSize: data.size } },
  });
  const next = table.getCanNextPage();
  const previous = table.getCanPreviousPage();

  return (
    <>
      <DataTable table={table} label="오류 제보 목록" emptyMessage="표시할 제보가 없어요." />
      {(previous || next) && <nav aria-label="제보 목록 페이지" className="flex items-center gap-3">
        {previous && <Link className={placeSecondaryButton} href={reportListHref(page - 1, status)}>이전</Link>}
        <span className="text-sm">{page + 1}페이지</span>
        {next && <Link className={placeSecondaryButton} href={reportListHref(page + 1, status)}>다음</Link>}
      </nav>}
    </>
  );
}

function ReportDetail({ reportId, listHref }: { reportId: number; listHref: string }) {
  const detail = useQuery(adminPlaceReportDetailQuery(reportId));
  return (
    <div className="space-y-4">
      <Link className={placeSecondaryButton} href={listHref}>← 제보 목록으로</Link>
      {detail.isPending && <p role="status">제보를 불러오고 있어요.</p>}
      {detail.isError && <p role="alert" className="text-sm text-red-700">제보를 불러오지 못했어요.{' '}
        <button type="button" className="underline" onClick={() => void detail.refetch()}>다시 시도</button></p>}
      {detail.isSuccess && <ReportContent detail={detail.data} />}
    </div>
  );
}

function ReportContent({ detail }: { detail: AdminPlaceReportDetail }) {
  const { report, address, description, processorId } = detail;
  return (
    <article className={`${placePanel} space-y-4`}>
      <header>
        <h2 className="text-xl font-bold wrap-anywhere">{report.placeName ?? '이름 미확인 장소'}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <ReportStatus status={report.status} />
          <time dateTime={report.createdAt}>{report.createdAt.slice(0, 10)}</time>
        </div>
      </header>
      <dl className="space-y-1 text-sm text-slate-700">
        <dt className="font-semibold">현재 주소</dt><dd className="wrap-anywhere">{address ?? '주소 없음'}</dd>
        <dt className="font-semibold">현재 소개</dt><dd className="whitespace-pre-wrap wrap-anywhere">{description ?? '소개 없음'}</dd>
      </dl>
      <section className="border-t border-slate-200 pt-4">
        <h3 className="font-semibold">제보 사유</h3>
        <p className="mt-2 text-sm whitespace-pre-wrap wrap-anywhere">{report.reason}</p>
      </section>
      {report.status === 'PENDING' ? <ResolutionForm detail={detail} /> : (
        <section className="border-t border-slate-200 pt-4">
          <h3 className="font-semibold">처리 사유</h3>
          <p className="mt-2 text-sm whitespace-pre-wrap wrap-anywhere">{report.resolutionReason}</p>
          {processorId !== null && <p className="mt-2 text-sm text-slate-600">처리자 ID {processorId}</p>}
        </section>
      )}
    </article>
  );
}

function ResolutionForm({ detail }: { detail: AdminPlaceReportDetail }) {
  const { report, address, description } = detail;
  const client = useQueryClient();
  const [result, setResult] = useState<ReportResolution['result']>('APPROVED');
  const [message, setMessage] = useState('');
  const resolution = useMutation({
    mutationFn: (input: ReportResolution) => resolvePlaceReport(report.id, input),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: adminPlaceReportDetailQuery(report.id).queryKey }),
        client.invalidateQueries({ queryKey: adminPlaceReportListKey }),
      ]);
    },
    onSettled: async (updated, error) => {
      if (error instanceof ApiError && error.details.kind === 'http' && error.details.status === 409) {
        await client.invalidateQueries({ queryKey: adminPlaceReportDetailQuery(report.id).queryKey });
      }
      if (updated?.status === 'APPROVED') {
        const search = { queryKey: placeQueryKeys.lists };
        client.removeQueries({ ...search, type: 'inactive' });
        await Promise.all([
          client.invalidateQueries(search),
          client.invalidateQueries({ queryKey: placeQueryKeys.detail(report.placeId) }),
          client.invalidateQueries({ queryKey: adminPlaceDetailQuery(report.placeId).queryKey }),
          client.invalidateQueries({ queryKey: adminPlacesKey }),
        ]);
      }
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (resolution.isPending || resolution.isSuccess) return;
    setMessage('');
    resolution.reset();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const reason = field('reason');
    if (!reason) {
      setMessage('처리 사유를 입력해 주세요.');
      return;
    }
    if (result === 'REJECTED') {
      resolution.mutate({ result, reason });
      return;
    }
    const changes: ReportChanges = {};
    const name = field('name');
    const nextAddress = field('address');
    const nextDescription = field('description');
    if (name !== (report.placeName ?? '')) changes.name = name;
    if (nextAddress !== (address ?? '')) changes.address = nextAddress;
    if (nextDescription !== (description ?? '')) changes.description = nextDescription;
    if (!Object.keys(changes).length || changes.name === '' || changes.address === '') {
      setMessage('변경할 항목을 입력해 주세요. 장소명과 주소는 비워서 반영할 수 없어요.');
      return;
    }
    resolution.mutate({ result, reason, changes });
  }

  return (
    <form className="space-y-3 border-t border-slate-200 pt-4" onSubmit={submit}>
      <fieldset disabled={resolution.isPending || resolution.isSuccess} className="min-w-0 space-y-3">
        <legend className="mb-2 font-semibold">제보 처리</legend>
        <div className="flex gap-4 text-sm">
          <label className="flex gap-1"><input type="radio" name="result" checked={result === 'APPROVED'}
            onChange={() => setResult('APPROVED')} />반영</label>
          <label className="flex gap-1"><input type="radio" name="result" checked={result === 'REJECTED'}
            onChange={() => setResult('REJECTED')} />반려</label>
        </div>
        <div hidden={result === 'REJECTED'} className="space-y-3">
          <label className={placeFieldLabel}>장소명 <input className={placeField} name="name" defaultValue={report.placeName ?? ''} maxLength={50} /></label>
          <label className={placeFieldLabel}>주소 <input className={placeField} name="address" defaultValue={address ?? ''} maxLength={100} /></label>
          <label className={placeFieldLabel}>소개 <textarea className={placeField} name="description" defaultValue={description ?? ''} maxLength={2000} rows={3} /></label>
        </div>
        <label className={placeFieldLabel}>처리 사유 <textarea className={placeField} name="reason" required maxLength={2000} rows={3} /></label>
        <button type="submit" className={placeSecondaryButton}>{result === 'APPROVED' ? '반영 확정' : '반려 확정'}</button>
      </fieldset>
      {resolution.isPending && <p role="status" className="text-sm">제보를 처리하고 있어요.</p>}
      {(message || resolution.isError) && <p role="alert" className="text-sm text-red-700">
        {message || (resolution.error instanceof ApiError ? resolution.error.message : '제보를 처리하지 못했어요.')}
      </p>}
    </form>
  );
}
