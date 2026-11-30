// @vitest-environment jsdom

import '../../../../../../tests/setup-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { ReadonlyURLSearchParams, useSearchParams } from 'next/navigation';
import { expect, it, vi } from 'vitest';
import { server } from '../../../../../../tests/mocks/server';
import AdminPlaceReports from './AdminPlaceReports';

vi.mock('next/navigation', async importOriginal => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useSearchParams: vi.fn(),
}));

it('서버가 반환한 두 번째 페이지를 표시하고 상세 링크에 필터와 페이지를 유지한다', async () => {
  vi.mocked(useSearchParams).mockReturnValue(new ReadonlyURLSearchParams('page=1&status=APPROVED'));
  server.use(http.get('https://api.outpick.test/api/v1/admin/place-reports', ({ request }) => {
    const params = new URL(request.url).searchParams;
    expect(params.get('page')).toBe('1');
    expect(params.get('status')).toBe('APPROVED');
    return HttpResponse.json({
      page: 1,
      size: 20,
      totalElements: 21,
      items: [{
        id: 21, placeId: 4, placeName: '눈마루 리조트', reason: '주소 오류',
        status: 'APPROVED', resolutionReason: '주소 반영', createdAt: '2026-11-30T10:00:00',
      }],
    });
  }));

  render(<QueryClientProvider client={new QueryClient()}><AdminPlaceReports /></QueryClientProvider>);

  const table = within(await screen.findByRole('table', { name: '오류 제보 목록' }));
  expect(table.getByRole('columnheader', { name: '처리 상태' })).toBeTruthy();
  expect(table.getByRole('cell', { name: '반영' })).toBeTruthy();
  expect(table.getByRole('link', { name: '눈마루 리조트 제보 상세 보기' }).getAttribute('href'))
    .toMatch(/^\/admin\/place-reports\/?\?page=1&status=APPROVED&id=21$/);
  const pagination = within(screen.getByRole('navigation', { name: '제보 목록 페이지' }));
  expect(pagination.getByRole('link', { name: '이전' }).getAttribute('href'))
    .toMatch(/^\/admin\/place-reports\/?\?page=0&status=APPROVED$/);
  expect(pagination.queryByRole('link', { name: '다음' })).toBeNull();
});
