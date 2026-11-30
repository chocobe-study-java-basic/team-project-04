// @vitest-environment jsdom

import '../../../../../../../../tests/setup-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { ReadonlyURLSearchParams, useRouter, useSearchParams } from 'next/navigation';
import { expect, it, vi } from 'vitest';
import { createQueryClient } from '@/shared/lib/query/queryClient';
import type { AdminNotice, AdminNoticeSource } from '@/domains/admin/types/adminNotice.type';
import { server } from '../../../../../../../../tests/mocks/server';
import NoticeListPage from '../../page';
import NoticePage from '../../place/page';
import NoticeCreatePage from '../../place/new/page';

vi.mock('next/navigation', async importOriginal => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useSearchParams: vi.fn(),
  useRouter: vi.fn(),
}));

function renderNoticePages(initialHref = '/admin/notices/') {
  const client = createQueryClient();
  function page(href: string) {
    const url = new URL(href, 'https://outpick.test');
    vi.mocked(useSearchParams).mockReturnValue(new ReadonlyURLSearchParams(url.searchParams));
    const segments = url.pathname.split('/');
    const Page = segments.includes('new') ? NoticeCreatePage : segments.includes('place') ? NoticePage : NoticeListPage;
    return <QueryClientProvider client={client}><Page /></QueryClientProvider>;
  }
  const { rerender } = render(page(initialHref));
  return {
    follow(link: HTMLElement) {
      const href = link.getAttribute('href');
      if (!href) throw new Error('링크 주소가 없습니다.');
      rerender(page(href));
    },
    visit(href: string) { rerender(page(href)); },
  };
}

const push = vi.fn<(href: string) => void>();
const replace = vi.fn<(href: string) => void>();
vi.mocked(useRouter).mockReturnValue({
  push, replace, back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), bfcacheId: 'test',
});

const api = 'https://api.outpick.test/api/v1';
const place = { id: 9, name: '눈마루 리조트', address: '평창군', latitude: 37.37, longitude: 128.39 };
const existingSource: AdminNoticeSource = {
  sourceRecordId: 51,
  url: 'https://example.com/place',
  type: 'OFFICIAL',
  verifiedFields: 'address',
  originUpdatedAt: null,
  verifiedAt: '2026-11-21T00:00:00',
};

it('검색한 장소에 새 출처로 초안을 등록하고 기존 출처로 바꾼 뒤 목록에서 확인한다', async () => {
  const noticeUrl = `${api}/admin/places/9/notices`;
  const noticeFields = {
    title: '휴무 안내',
    content: '정비로 쉬어갑니다.',
    validFrom: '2026-11-23T09:00:00',
    validUntil: null,
  };
  const createPayload = {
    ...noticeFields,
    source: { url: 'https://example.com/holiday', verifiedAt: '2026-11-22T00:00:00' },
  };
  const draftSource: AdminNoticeSource = {
    ...existingSource,
    ...createPayload.source,
    sourceRecordId: 52,
    verifiedFields: 'notice',
  };
  let notice: AdminNotice = { ...noticeFields, placeNoticeId: 7, publishStatus: 'DRAFT', source: draftSource };
  let created = false;
  let posted: unknown;
  let patched: unknown;
  server.use(
    http.get(`${api}/places`, ({ request }) => {
      const matches = new URL(request.url).searchParams.get('query') === '눈마루';
      return HttpResponse.json({ items: matches ? [place] : [], page: 0, size: 8, totalElements: Number(matches) });
    }),
    http.get(`${api}/places/9`, () => HttpResponse.json({ ...place, sources: [existingSource] })),
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ headerName: 'X-CSRF-TOKEN', token: 'notice-test-token' })),
    http.get(noticeUrl, () => HttpResponse.json({
      items: created ? [notice] : [],
      page: 0,
      size: 20,
      totalElements: Number(created),
    })),
    http.post(noticeUrl, async ({ request }) => {
      expect(request.headers.get('X-CSRF-TOKEN')).toBe('notice-test-token');
      posted = await request.json();
      created = true;
      return HttpResponse.json(notice, { status: 201 });
    }),
    http.patch(`${noticeUrl}/7`, async ({ request }) => {
      expect(request.headers.get('X-CSRF-TOKEN')).toBe('notice-test-token');
      patched = await request.json();
      notice = { ...notice, title: '수정한 휴무 안내', source: existingSource };
      return HttpResponse.json(notice);
    })
  );
  const user = userEvent.setup();
  const { follow, visit } = renderNoticePages();

  await user.type(screen.getByRole('searchbox', { name: '장소명' }), '눈마루');
  await user.click(screen.getByRole('button', { name: '검색' }));
  expect(push).toHaveBeenLastCalledWith('/admin/notices/?query=%EB%88%88%EB%A7%88%EB%A3%A8');
  visit('/admin/notices/?query=눈마루');
  const placeTable = within(await screen.findByRole('table', { name: '공지 관리 대상 장소' }));
  expect(placeTable.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['장소명', '주소', '관리']);
  expect(placeTable.getByRole('cell', { name: '평창군' })).toBeTruthy();
  const link = placeTable.getByRole('link', { name: '눈마루 리조트 공지 관리' });
  expect(screen.queryByRole('table', { name: '장소별 공지 표' })).toBeNull();
  follow(link);
  await screen.findByText('등록된 공지가 없어요.');
  expect(screen.queryByRole('searchbox')).toBeNull();
  follow(screen.getByRole('link', { name: '공지 작성' }));
  expect(screen.queryByRole('table', { name: '장소별 공지 표' })).toBeNull();
  expect(await screen.findByText('눈마루 리조트')).toBeTruthy();
  const targetHref = screen.getByRole('link', { name: '공지 목록으로' }).getAttribute('href');
  await user.click(screen.getByRole('button', { name: '취소' }));
  expect(replace).toHaveBeenLastCalledWith(expect.stringMatching(/^\/admin\/notices\/place\/\?id=9&query=/));
  visit(replace.mock.lastCall?.[0] ?? '');
  expect(await screen.findByRole('link', { name: '공지 작성' })).toBeTruthy();
  expect(targetHref).toMatch(/^\/admin\/notices\/place\/?\?id=9&query=/);
  follow(screen.getByRole('link', { name: '공지 작성' }));

  const createForm = within(screen.getByRole('form', { name: '새 공지 작성' }));
  expect(document.activeElement).toBe(createForm.getByRole('heading', { name: '새 공지 작성' }));
  await user.type(createForm.getByRole('textbox', { name: '제목' }), createPayload.title);
  await user.type(createForm.getByRole('textbox', { name: '본문' }), createPayload.content);
  await user.type(createForm.getByRole('textbox', { name: '공식 출처 URL' }), createPayload.source.url);
  fireEvent.change(createForm.getByLabelText('확인일'), { target: { value: '2026-11-22' } });
  fireEvent.change(createForm.getByLabelText('시작 시각'), { target: { value: '2026-11-23T09:00' } });
  await user.click(createForm.getByRole('button', { name: '초안 저장' }));

  await vi.waitFor(() => expect(replace).toHaveBeenLastCalledWith(expect.stringContaining('created=draft')));
  visit(replace.mock.lastCall?.[0] ?? '');
  await screen.findByText('공지 초안을 저장했어요.');
  const edit = await screen.findByRole('button', { name: '휴무 안내 수정' });
  expect(posted).toEqual(createPayload);
  const list = within(screen.getByRole('region', { name: '공지 목록' }));
  const table = within(list.getByRole('table', { name: '장소별 공지 표' }));
  expect(table.getByRole('columnheader', { name: '공개 상태' })).toBeTruthy();
  expect(table.getByRole('cell', { name: '초안' })).toBeTruthy();
  const details = table.getByText(createPayload.title).closest('details');
  await user.click(table.getByText(createPayload.title));
  expect(details?.open).toBe(true);
  expect(list.getByText(createPayload.source.url)).toBeTruthy();
  expect(list.getByText('2026-11-22')).toBeTruthy();
  await user.click(edit);

  const editForm = within(screen.getByRole('form', { name: '공지 초안 수정' }));
  const title = editForm.getByRole('textbox', { name: '제목' });
  const source = editForm.getByRole('combobox', { name: '연결할 출처' });
  expect(source).toHaveProperty('value', '52');
  await user.clear(title);
  await user.type(title, '수정한 휴무 안내');
  await user.selectOptions(source, '51');
  await user.click(editForm.getByRole('button', { name: '초안 저장' }));

  expect(await list.findByText('수정한 휴무 안내')).toBeTruthy();
  expect(list.getByText(existingSource.url ?? '')).toBeTruthy();
  expect(patched).toEqual({ ...noticeFields, title: '수정한 휴무 안내', sourceRecordId: 51 });
});

it('즉시 공개 재시도에 요청 ID를 재사용하고 같은 공지를 숨기고 다시 공개한다', async () => {
  const noticeUrl = `${api}/admin/places/9/notices`;
  let notice: AdminNotice | null = null;
  let originalRequestId: string | null = null;
  server.use(
    http.get(`${api}/places`, () => HttpResponse.json({ items: [place], page: 0, size: 8, totalElements: 1 })),
    http.get(`${api}/places/9`, () => HttpResponse.json({ ...place, sources: [existingSource] })),
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ headerName: 'X-CSRF-TOKEN', token: 'notice-test-token' })),
    http.get(noticeUrl, () => HttpResponse.json({
      items: notice ? [notice] : [],
      page: 0,
      size: 20,
      totalElements: Number(notice !== null),
    })),
    http.post(noticeUrl, async ({ request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get('publish')).toBe('true');
      const requestId = params.get('publicationRequestId');
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/i);
      expect(await request.json()).toMatchObject({ title: '운영시간 안내', sourceRecordId: 51 });
      if (!originalRequestId) {
        originalRequestId = requestId;
        return HttpResponse.error();
      }
      expect(requestId).toBe(originalRequestId);
      notice = {
        placeNoticeId: 7,
        title: '운영시간 안내',
        content: '오늘은 9시에 엽니다.',
        validFrom: null,
        validUntil: null,
        publishStatus: 'PUBLISHED',
        source: existingSource,
      };
      return HttpResponse.json(notice, { status: 201 });
    }),
    http.patch(`${noticeUrl}/7/visibility`, async ({ request }) => {
      const body: unknown = await request.json();
      if (!notice || typeof body !== 'object' || body === null || !('visible' in body) || typeof body.visible !== 'boolean') {
        return new HttpResponse(null, { status: 400 });
      }
      notice = { ...notice, publishStatus: body.visible ? 'PUBLISHED' : 'HIDDEN' };
      return HttpResponse.json(notice);
    })
  );
  const user = userEvent.setup();
  const { visit } = renderNoticePages('/admin/notices/place/new/?id=9');

  const form = within(await screen.findByRole('form', { name: '새 공지 작성' }));
  await user.type(form.getByRole('textbox', { name: '제목' }), '운영시간 안내');
  await user.type(form.getByRole('textbox', { name: '본문' }), '오늘은 9시에 엽니다.');
  await user.click(form.getByRole('radio', { name: '기존 출처' }));
  await user.selectOptions(await form.findByRole('combobox', { name: '연결할 출처' }), '51');
  await user.click(form.getByRole('button', { name: '저장 후 공개' }));
  await form.findByRole('alert');
  expect(form.getByRole('textbox', { name: '제목' })).toHaveProperty('value', '운영시간 안내');
  await user.click(form.getByRole('button', { name: '저장 후 공개' }));

  await vi.waitFor(() => expect(replace).toHaveBeenLastCalledWith('/admin/notices/place/?id=9&created=published'));
  visit(replace.mock.lastCall?.[0] ?? '');
  await screen.findByText('공지를 공개했어요.');
  await user.click(await screen.findByRole('button', { name: '운영시간 안내 숨기기' }));
  await screen.findByText('공지를 숨겼어요.');
  await user.click(screen.getByRole('button', { name: '운영시간 안내 재공개' }));
  await screen.findByText('공지를 공개했어요.');
  expect(screen.getByRole('button', { name: '운영시간 안내 숨기기' })).toBeTruthy();
});

it('공지 표를 다음 페이지로 넘긴 뒤 장소를 바꾸면 새 장소의 첫 페이지를 표시한다', async () => {
  const otherPlace = { ...place, id: 10, name: '바다 전망대' };
  const notice: AdminNotice = {
    placeNoticeId: 7, title: '첫 페이지 공지', content: null, validFrom: null, validUntil: null,
    publishStatus: 'PUBLISHED', source: existingSource,
  };
  server.use(
    http.get(`${api}/places`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get('query')).toBe('리조트');
      expect(params.get('page')).toBe('1');
      return HttpResponse.json({ items: [place, otherPlace], totalElements: 10, page: 1, size: 8 });
    }),
    http.get(`${api}/places/9`, () => HttpResponse.json(place)),
    http.get(`${api}/places/10`, () => HttpResponse.json(otherPlace)),
    http.get(`${api}/admin/places/9/notices`, ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      const items = page === 0 ? [notice] : [{ ...notice, placeNoticeId: 8, title: '두 번째 페이지 공지' }];
      return HttpResponse.json({ items, page, size: 20, totalElements: 21 });
    }),
    http.get(`${api}/admin/places/10/notices`, ({ request }) => {
      expect(new URL(request.url).searchParams.get('page')).toBe('0');
      return HttpResponse.json({
        items: [{ ...notice, placeNoticeId: 9, title: '바다 전망대 공지' }], page: 0, size: 20, totalElements: 1,
      });
    })
  );
  const user = userEvent.setup();
  const { follow } = renderNoticePages('/admin/notices/?query=리조트&page=2');

  follow(await screen.findByRole('link', { name: '눈마루 리조트 공지 관리' }));
  await screen.findByText('첫 페이지 공지');
  await user.click(within(screen.getByRole('navigation', { name: '공지 목록 페이지' })).getByRole('button', { name: '다음' }));
  await screen.findByText('두 번째 페이지 공지');
  follow(screen.getByRole('link', { name: '장소 목록으로' }));
  expect(await screen.findByRole('searchbox', { name: '장소명' })).toHaveProperty('value', '리조트');
  expect(await screen.findByText('2 / 2 페이지')).toBeTruthy();
  follow(screen.getByRole('link', { name: '바다 전망대 공지 관리' }));
  const table = within(await screen.findByRole('table', { name: '장소별 공지 표' }));
  expect(table.getByText('바다 전망대 공지')).toBeTruthy();
  expect(table.queryByText('두 번째 페이지 공지')).toBeNull();
});

it('잘못된 장소 주소에서도 장소 목록으로 돌아갈 수 있다', async () => {
  server.use(http.get(`${api}/places/999`, () => new HttpResponse(null, { status: 404 })));
  const { visit } = renderNoticePages('/admin/notices/place/?id=0');
  expect(screen.getByRole('alert').textContent).toBe('장소 주소를 확인해 주세요.');
  visit('/admin/notices/place/?id=999&query=리조트');
  expect((await screen.findByRole('alert')).textContent).toBe('공개된 장소를 찾을 수 없어요.');
  expect(screen.getByRole('link', { name: '장소 목록으로' }).getAttribute('href'))
    .toMatch(/^\/admin\/notices\/?\?query=/);
});
