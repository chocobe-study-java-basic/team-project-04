'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createPlaceDraft } from '@/domains/admin/api/adminApi';
import AdminPlaceBasicFields from '@/domains/admin/components/AdminPlaceReview/AdminPlaceBasicFields';
import { placePanel, placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';
import { adminPlaceHref, readAdminPlaceFilters } from '@/domains/admin/navigation/adminPlaceRoutes';
import { adminPlacesKey } from '@/domains/admin/queries/adminPlacesQuery';
import { adminSummaryQuery } from '@/domains/admin/queries/adminSummaryQuery';
import { usePlaceCatalog } from '@/domains/place/hooks/usePlaces';

export default function NewAdminPlace() {
  const router = useRouter();
  const filters = readAdminPlaceFilters(useSearchParams());
  const queryClient = useQueryClient();
  const catalog = usePlaceCatalog();
  const [selectedRegionId, setSelectedRegionId] = useState('');
  const draft = useMutation({
    mutationFn: createPlaceDraft,
    onSuccess: place => {
      void queryClient.invalidateQueries({ queryKey: adminPlacesKey });
      void queryClient.invalidateQueries({ queryKey: adminSummaryQuery.queryKey, exact: true });
      router.replace(adminPlaceHref(filters, place.id));
    },
  });
  const regions = (catalog.data?.regions ?? []).map(region => ({ ...region, parentName: null }));
  const regionId = regions.some(region => String(region.id) === selectedRegionId)
    ? selectedRegionId
    : String(regions[0]?.id ?? '');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.isPending || !regionId) return;
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    draft.mutate({
      regionId: Number(regionId),
      name: field('name'),
      address: field('address'),
      description: field('description'),
      latitude: Number(field('latitude')),
      longitude: Number(field('longitude')),
    });
  }

  return (
    <form className={`${placePanel} space-y-4`} aria-labelledby="new-place-heading" onSubmit={submit}>
      <h1 id="new-place-heading" className="text-2xl font-extrabold tracking-tight">장소 초안 등록</h1>
      {catalog.isPending && <p role="status" className="text-sm text-slate-600">지역을 불러오고 있어요.</p>}
      {catalog.isError && <p role="alert" className="text-sm text-red-700">지역을 불러오지 못했어요.</p>}
      {catalog.isSuccess && regions.length === 0 && <p className="text-sm text-slate-600">등록된 지역이 없어요.</p>}
      <fieldset disabled={draft.isPending} className="min-w-0">
        <AdminPlaceBasicFields regions={regions} regionId={regionId} onRegionChange={setSelectedRegionId} />
      </fieldset>
      <p className="text-sm text-slate-600">좌표를 확인한 뒤 입력해 주세요. 장소는 초안으로 저장됩니다.</p>
      {draft.isError && <p role="alert" className="text-sm text-red-700">장소 초안을 저장하지 못했어요. 입력값을 확인한 뒤 다시 시도해 주세요.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={draft.isPending || !regionId} type="submit">
          {draft.isPending ? '저장 중…' : '초안 저장'}
        </button>
        {!draft.isPending && <Link href={adminPlaceHref(filters)} className={placeSecondaryButton}>취소</Link>}
      </div>
    </form>
  );
}
