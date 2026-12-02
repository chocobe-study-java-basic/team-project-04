'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useCurrentMember } from '@/domains/member/hooks/useCurrentMember';
import { submitPlaceReport } from '@/domains/place/api/placeReportApi';
import { myPlaceReportsKey } from '@/domains/place/queries/placeReportQueries';

const button = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50';

export default function PlaceReportForm({ placeId }: { placeId: number }) {
  const member = useCurrentMember();
  if (member.isPending || member.isError) return null;
  if (!member.data) return <Link href="/login/" className={button}>로그인하고 오류 제보</Link>;
  if (member.data.role !== 'USER') return null;
  return <MemberPlaceReportForm key={`${member.data.id}:${placeId}`} memberId={member.data.id} placeId={placeId} />;
}

function MemberPlaceReportForm({ memberId, placeId }: { memberId: number; placeId: number }) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const report = useMutation({
    mutationFn: (value: string) => submitPlaceReport(placeId, value),
    onSuccess: () => {
      setReason('');
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: myPlaceReportsKey(memberId) });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim() && !report.isPending) report.mutate(reason.trim());
  }

  return (
    <div className="mt-4 space-y-3">
      {!open && <button type="button" className={button} onClick={() => {
        report.reset();
        setOpen(true);
      }}>장소 정보 오류 제보</button>}
      {open && (
        <form onSubmit={submit} className="space-y-2">
          <label htmlFor={inputId} className="block text-sm font-semibold">오류 사유</label>
          <textarea id={inputId} className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            value={reason} onChange={event => setReason(event.target.value)} maxLength={2000}
            required rows={4} disabled={report.isPending} />
          <div className="flex gap-2">
            <button type="submit" className={button} disabled={!reason.trim() || report.isPending}>
              {report.isPending ? '제출 중…' : '제보 제출'}
            </button>
            <button type="button" className={button} disabled={report.isPending} onClick={() => setOpen(false)}>취소</button>
          </div>
          {report.isError && <p role="alert" className="text-sm text-red-700">제보를 접수하지 못했어요. 다시 시도해 주세요.</p>}
        </form>
      )}
      {report.data && <p role="status" className="text-sm">제보가 접수됐어요.{' '}
        <Link className="underline" href={`/mypage/place-reports/?id=${report.data.id}`}>제보 상태 보기</Link>
      </p>}
    </div>
  );
}
