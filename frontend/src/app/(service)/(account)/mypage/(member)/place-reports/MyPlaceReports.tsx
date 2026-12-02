'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useCurrentMember } from '@/domains/member/hooks/useCurrentMember';
import type { PlaceReport } from '@/domains/place/api/placeReportApi';
import { myPlaceReportQuery, myPlaceReportsQuery } from '@/domains/place/queries/placeReportQueries';
import { ApiError } from '@/shared/lib/http/apiError';

const path = '/mypage/place-reports/';
const labels = { PENDING: '접수', APPROVED: '반영', REJECTED: '반려' } satisfies Record<PlaceReport['status'], string>;
const cardClassName = 'min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-4';
const linkClassName = 'font-bold text-[#5147d9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5147ff]';
const buttonClassName = `${linkClassName} inline-flex items-center gap-1 rounded-lg border border-[#ddd9ff] px-3 py-2 text-sm hover:bg-[#f3f1ff]`;

export default function MyPlaceReports() {
  const member = useCurrentMember();
  const params = useSearchParams();
  if (!member.data) return null;

  const page = Number(params.get('page') ?? 0);
  const pageIndex = Number.isInteger(page) && page >= 0 && page <= 1_000_000 ? page : 0;
  const rawId = params.get('id');
  const reportId = Number(rawId);
  if (rawId === null) return <ReportList memberId={member.data.id} page={pageIndex} />;
  if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(reportId)) {
    return <p role="alert" className="text-sm text-red-700">제보 주소를 확인해 주세요.</p>;
  }
  return <ReportDetail memberId={member.data.id} reportId={reportId} page={pageIndex} />;
}

function ReportList({ memberId, page }: { memberId: number; page: number }) {
  const reports = useQuery(myPlaceReportsQuery(memberId, page));
  if (reports.isPending) return <p role="status" className="text-sm text-slate-600">제보를 불러오고 있어요.</p>;
  if (reports.isError) return <p role="alert" className="text-sm text-red-700">제보를 불러오지 못했어요.{' '}
    <button className={linkClassName} type="button" onClick={() => void reports.refetch()}>다시 시도</button>
  </p>;

  const { items, size, totalElements } = reports.data;
  const hasNextPage = (page + 1) * size < totalElements;
  return (
    <>
      {items.length > 0 ? (
        <ul className="grid gap-4">
          {items.map(report => {
            const name = report.placeName ?? '이름 미확인 장소';
            return (
              <li key={report.id} className={cardClassName}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <h2 className="text-base font-bold wrap-anywhere">{name}</h2>
                    <ReportMetadata report={report} />
                    <p className="mt-2 line-clamp-2 text-sm wrap-anywhere text-slate-600">{report.reason}</p>
                  </div>
                  <Link href={`${path}?id=${report.id}&page=${page}`} aria-label={`${name} 제보 상세 보기`}
                    className={`${linkClassName} inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#f3f1ff] px-3 py-2 text-sm hover:bg-[#eae6ff]`}>
                    상세 보기 <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm text-slate-600">{page > 0 ? '이 페이지에 표시할 제보가 없어요.' : '등록한 제보가 없어요.'}</p>}
      {(page > 0 || hasNextPage) && <nav aria-label="제보 페이지" className="mt-6 flex items-center gap-3">
        {page > 0 && <Link className={buttonClassName} href={`${path}?page=${page - 1}`}>이전</Link>}
        <span className="text-sm text-slate-600">{page + 1}페이지</span>
        {hasNextPage && <Link className={buttonClassName} href={`${path}?page=${page + 1}`}>다음</Link>}
      </nav>}
    </>
  );
}

function ReportMetadata({ report }: { report: PlaceReport }) {
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
      <span className={report.status === 'PENDING' ? linkClassName : 'font-semibold'}>{labels[report.status]}</span>
      <time dateTime={report.createdAt}>{report.createdAt.slice(0, 10)}</time>
    </p>
  );
}

function ReportDetail({ memberId, reportId, page }: { memberId: number; reportId: number; page: number }) {
  const report = useQuery(myPlaceReportQuery(memberId, reportId));
  const missing = report.error instanceof ApiError && report.error.details.kind === 'http' && report.error.details.status === 404;
  return (
    <div className="space-y-4">
      <Link className={buttonClassName} href={`${path}?page=${page}`}><span aria-hidden="true">←</span> 제보 목록으로</Link>
      {report.isPending && <p role="status" className="text-sm text-slate-600">제보를 불러오고 있어요.</p>}
      {report.isError && <p role="alert" className="text-sm text-red-700">{missing ? '제보를 찾을 수 없어요.' : '제보를 불러오지 못했어요.'}{' '}
        {!missing && <button className={linkClassName} type="button" onClick={() => void report.refetch()}>다시 시도</button>}
      </p>}
      {report.isSuccess && <article className={cardClassName}>
        <header>
          <h2 className="text-lg font-bold wrap-anywhere">{report.data.placeName ?? '이름 미확인 장소'}</h2>
          <ReportMetadata report={report.data} />
        </header>
        <section className="mt-4 border-t border-[#e9edf3] pt-4">
          <h3 className="text-sm font-semibold">오류 사유</h3>
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-slate-700">{report.data.reason}</p>
        </section>
        {report.data.resolutionReason && <section className="mt-4 border-t border-[#e9edf3] pt-4">
          <h3 className="text-sm font-semibold">처리 사유</h3>
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-slate-700">{report.data.resolutionReason}</p>
        </section>}
      </article>}
    </div>
  );
}
