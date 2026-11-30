'use client';

import { useCallback, useMemo, useState } from 'react';
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { changeNoticeVisibility } from '@/domains/admin/api/adminNoticeApi';
import { placePanel, placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { adminNoticeListQuery, refreshNoticeQueries } from '@/domains/admin/queries/adminNoticeQueries';
import type { AdminNotice, AdminNoticePage } from '@/domains/admin/types/adminNotice.type';
import type { PlaceSummary } from '@/domains/place/types/placeApi.type';
import DataTable from '@/shared/components/DataTable';
import StatusBadge from '@/shared/components/StatusBadge';
import { ApiError } from '@/shared/lib/http/apiError';
import NoticePagination from '../../_components/NoticePagination';
import NoticeForm from './NoticeForm';

const statusLabel = { DRAFT: '초안', PUBLISHED: '공개', HIDDEN: '숨김' } satisfies Record<AdminNotice['publishStatus'], string>;
const visibilityActionLabel = { DRAFT: '공개', PUBLISHED: '숨기기', HIDDEN: '재공개' } satisfies Record<AdminNotice['publishStatus'], string>;

type Editor = { kind: 'new' } | { kind: 'edit'; notice: AdminNotice };

function NoticeTable({ data, page, actionDisabled, changingNoticeId, onEdit, onVisibilityChange }: {
  data: AdminNoticePage;
  page: number;
  actionDisabled: boolean;
  changingNoticeId: number | undefined;
  onEdit: (editor: Editor) => void;
  onVisibilityChange: (notice: AdminNotice) => void;
}) {
  'use no memo';

  const columns = useMemo<ColumnDef<AdminNotice>[]>(() => [
    {
      accessorKey: 'title',
      header: '제목',
      cell: ({ row: { original: notice } }) => (
        <details className="min-w-40">
          <summary className="cursor-pointer font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-indigo-600">
            {notice.title || '제목 없음'}
          </summary>
          {notice.content && <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{notice.content}</p>}
          <dl className="mt-3 space-y-1 text-slate-600">
            <div><dt className="font-semibold">출처</dt><dd className="wrap-anywhere">{notice.source.url || 'URL 미등록'}</dd></div>
            <div><dt className="font-semibold">확인일</dt><dd>{notice.source.verifiedAt?.slice(0, 10) ?? '미확인'}</dd></div>
          </dl>
        </details>
      ),
    },
    {
      id: 'validity',
      header: '유효기간',
      cell: ({ row: { original: notice } }) => (
        <div className="space-y-1 whitespace-nowrap">
          <p>{notice.validFrom ? <>시작 <time dateTime={notice.validFrom}>{notice.validFrom.replace('T', ' ')}</time></> : '시작 제한 없음'}</p>
          <p>{notice.validUntil ? <>종료 <time dateTime={notice.validUntil}>{notice.validUntil.replace('T', ' ')}</time></> : '종료 제한 없음'}</p>
        </div>
      ),
    },
    {
      accessorKey: 'publishStatus',
      header: '공개 상태',
      cell: ({ row: { original: { publishStatus } } }) => (
        <StatusBadge tone={publishStatus === 'PUBLISHED' ? 'success' : 'neutral'}>{statusLabel[publishStatus]}</StatusBadge>
      ),
    },
    {
      id: 'actions',
      header: '관리',
      cell: ({ row: { original: notice } }) => {
        const title = notice.title || '제목 없음';
        const action = visibilityActionLabel[notice.publishStatus];
        return (
          <div className="flex gap-2 whitespace-nowrap">
            <button type="button" aria-label={`${title} 수정`} className={placeSecondaryButton}
              disabled={actionDisabled} onClick={() => onEdit({ kind: 'edit', notice })}>수정</button>
            <button type="button" aria-label={`${title} ${action}`} className={placeSecondaryButton}
              disabled={actionDisabled} onClick={() => onVisibilityChange(notice)}>
              {changingNoticeId === notice.placeNoticeId ? '변경 중…' : action}
            </button>
          </div>
        );
      },
    },
  ], [actionDisabled, changingNoticeId, onEdit, onVisibilityChange]);
  const table = useReactTable({
    columns,
    data: data.items,
    getRowId: notice => String(notice.placeNoticeId),
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: data.totalElements,
    state: { pagination: { pageIndex: page, pageSize: data.size } },
  });

  return <DataTable table={table} label="장소별 공지 표" emptyMessage="등록된 공지가 없어요." />;
}

export default function NoticeWorkspace({ place }: { place: Pick<PlaceSummary, 'id' | 'name' | 'address'> }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [feedback, setFeedback] = useState('');
  const list = useQuery(adminNoticeListQuery(place.id, page));
  const visibility = useMutation({
    mutationFn: ({ noticeId, visible }: { noticeId: number; visible: boolean }) =>
      changeNoticeVisibility({ placeId: place.id, noticeId, visible }),
    onSuccess: async (_, { visible }) => {
      await refreshNoticeQueries(queryClient, place.id, true);
      setFeedback(visible ? '공지를 공개했어요.' : '공지를 숨겼어요.');
    },
  });
  const actionDisabled = editor !== null || visibility.isPending;

  const { mutate, reset } = visibility;
  const openEditor = useCallback((next: Editor) => {
    setFeedback('');
    reset();
    setEditor(next);
  }, [reset]);

  const changeVisibility = useCallback((notice: AdminNotice) => {
    setFeedback('');
    mutate({ noticeId: notice.placeNoticeId, visible: notice.publishStatus !== 'PUBLISHED' });
  }, [mutate]);

  return (
    <section aria-label="선택한 장소의 공지" className="mt-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold break-words">{place.name || '이름 미확인'}</h2>
          {place.address ? <p className="mt-1 text-sm break-words text-slate-600">{place.address}</p> : null}
        </div>
        <button type="button" className={placeSecondaryButton} disabled={actionDisabled} onClick={() => openEditor({ kind: 'new' })}>
          공지 작성
        </button>
      </div>
      {feedback ? <p role="status" className="mb-4 text-sm font-semibold text-emerald-700">{feedback}</p> : null}
      {visibility.isError ? (
        <p role="alert" className="mb-4 text-sm text-red-700">
          {visibility.error instanceof ApiError ? visibility.error.message : '공지 공개 상태를 변경하지 못했어요.'}
        </p>
      ) : null}
      <div className="grid gap-4">
        <section aria-label="공지 목록" className={placePanel}>
          <h3 className="text-base font-bold">공지 목록</h3>
          {list.isPending ? <p role="status" className="mt-3 text-sm text-slate-600">공지를 불러오고 있어요.</p> : null}
          {list.isError ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-red-700">공지 목록을 불러오지 못했어요.</p>
              <button type="button" className={placeSecondaryButton} onClick={() => void list.refetch()}>다시 조회</button>
            </div>
          ) : null}
          {list.data ? (
            <>
              <div className="mt-3">
                <NoticeTable data={list.data} page={page} actionDisabled={actionDisabled}
                  changingNoticeId={visibility.isPending ? visibility.variables.noticeId : undefined}
                  onEdit={openEditor} onVisibilityChange={changeVisibility} />
              </div>
              <NoticePagination label="공지 목록 페이지" page={page} size={list.data.size} total={list.data.totalElements} onPageChange={setPage} />
            </>
          ) : null}
        </section>
        {editor ? (
          <NoticeForm
            placeId={place.id}
            notice={editor.kind === 'edit' ? editor.notice : undefined}
            onCancel={() => setEditor(null)}
            onSaved={published => {
              if (editor.kind === 'new') setPage(0);
              setEditor(null);
              setFeedback(published ? '공지를 공개했어요.'
                : editor.kind === 'new' || editor.notice.publishStatus === 'DRAFT'
                  ? '공지 초안을 저장했어요.'
                  : '공지 변경사항을 저장했어요.');
            }}
          />
        ) : null}
      </div>
    </section>
  );
}
