// @vitest-environment jsdom

import '../../../../../tests/setup-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { ReadonlyURLSearchParams, useSearchParams } from 'next/navigation';
import { beforeEach, expect, it, vi } from 'vitest';
import { getQueryClient } from '@/shared/lib/query/queryClient';
import { server } from '../../../../../tests/mocks/server';
import type { AdminPlace, AdminPlaceDetail } from '../../types/adminPlace.type';
import AdminPlaceListPage from '@/app/(service)/(account)/admin/places/page';
import AdminPlaceDetailPage from '@/app/(service)/(account)/admin/places/detail/page';

import NewAdminPlacePage from '@/app/(service)/(account)/admin/places/new/page';
import EditAdminPlacePage from '@/app/(service)/(account)/admin/places/edit/page';

const { push } = vi.hoisted(() => ({ push: vi.fn<(href: string) => void>() }));
vi.mock('next/navigation', async importOriginal => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useSearchParams: vi.fn(),
  useRouter: () => ({ push, replace: push }),
}));

const api = 'https://api.outpick.test/api/v1';
const placesUrl = `${api}/admin/places`;
const capturedPlace: AdminPlace = { id: 9, name: '눈마루 리조트', address: '평창군', status: 'DRAFT' };
const manualPlace: AdminPlace = { id: 10, name: '수동 등록 장소', address: '테스트 주소', status: 'DRAFT' };
const publishedPlace: AdminPlace = { id: 11, name: '눈마루 공개 장소', address: '평창군', status: 'PUBLISHED' };
const hiddenPlace: AdminPlace = { id: 12, name: '눈마루 비공개 장소', address: '평창군', status: 'HIDDEN' };
const sharedDetail = {
  regionId: 3, regionName: '강원특별자치도', nameAlias: null, latitude: 37.5, longitude: 127.1,
  description: '운영자 확인용 소개', homepage: null, activities: [], sources: [],
};
const regions = http.get(`${api}/places/filters`, () => HttpResponse.json({
  regions: [{ id: 3, name: '강원특별자치도' }], categories: [],
}));

beforeEach(() => server.use(
  http.get(`${api}/admin/place-candidates/snorkeling`, () => HttpResponse.json({ items: [], page: 0, size: 20, totalElements: 0 })),
  http.get(`${api}/admin/places/:placeId/evidence`, () => HttpResponse.json({ prices: [], facts: [] }))
));

function renderPlaces(initialHref = '/admin/places/') {
  const user = userEvent.setup();
  const client = getQueryClient();
  function page(href: string) {
    const url = new URL(href, 'https://outpick.test');
    vi.mocked(useSearchParams).mockReturnValue(new ReadonlyURLSearchParams(url.searchParams));
    const route = url.pathname.replace(/\/$/, '').split('/').pop();
    const Page = {
      detail: AdminPlaceDetailPage,
      new: NewAdminPlacePage,
      edit: EditAdminPlacePage,
      places: AdminPlaceListPage,
    }[route === 'detail' || route === 'new' || route === 'edit' ? route : 'places'];
    return <QueryClientProvider client={client}><Page /></QueryClientProvider>;
  }
  const { rerender } = render(page(initialHref));
  const visit = (href: string) => rerender(page(href));
  push.mockReset();
  push.mockImplementation(visit);
  function follow(link: HTMLElement) {
    const href = link.getAttribute('href');
    if (href === null) throw new Error('이동할 링크 주소가 없어요.');
    visit(href);
  }
  return { user, follow, visit };
}

it('전체 목록을 상태별로 좁히고 상세에서 돌아오면 검색어·상태·페이지가 복원된다', async () => {
  const capturedDetail: AdminPlaceDetail = {
    ...capturedPlace,
    ...sharedDetail,
    activities: [{ placeActivityId: 1, activityTypeId: 5, activityTypeName: '스키', environmentType: 'OUTDOOR', seasons: ['WINTER'] }],
    sources: [{ sourceRecordId: 3, type: 'TOUR_API', url: 'https://example.com/imported', verifiedFields: null, originUpdatedAt: null, verifiedAt: null, management: 'NOT_PLACE_VERIFICATION' }],
  };
  let detailRequests = 0;
  server.use(
    regions,
    http.get(placesUrl, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const page = Number(params.get('page'));
      const query = params.get('query');
      const status = params.get('status');
      const size = status === 'DRAFT' ? 1 : 20;
      const matching = [manualPlace, capturedPlace, publishedPlace, hiddenPlace].filter(place => {
        const alias = place.status === 'DRAFT' ? '검수 별칭' : '';
        return (!status || place.status === status) && (!query || place.name?.includes(query) || alias.includes(query));
      });
      return HttpResponse.json({ items: matching.slice(page * size, (page + 1) * size), page, size, totalElements: matching.length });
    }),
    http.get(`${placesUrl}/9`, () => ++detailRequests === 1
      ? new HttpResponse(null, { status: 500 })
      : HttpResponse.json(capturedDetail))
  );
  const { user, follow } = renderPlaces();
  const table = within(await screen.findByRole('table', { name: '장소 목록' }));
  expect(table.getByRole('columnheader', { name: '지역' })).toBeTruthy();
  await table.findByRole('link', { name: '눈마루 비공개 장소 상세 보기' });
  expect(table.getByRole('cell', { name: '비공개' })).toBeTruthy();
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '상태' }).value).toBe('');
  await user.selectOptions(screen.getByRole('combobox', { name: '상태' }), 'PUBLISHED');
  await screen.findByRole('link', { name: '눈마루 공개 장소 상세 보기' });
  expect(screen.queryByRole('link', { name: '눈마루 리조트 상세 보기' })).toBeNull();

  await user.selectOptions(screen.getByRole('combobox', { name: '상태' }), 'DRAFT');
  await user.type(screen.getByRole('searchbox'), '검수 별칭');
  await user.click(screen.getByRole('button', { name: '검색' }));
  await screen.findByRole('link', { name: '다음' });
  follow(screen.getByRole('link', { name: '다음' }));
  await screen.findByText('2페이지');
  follow(screen.getByRole('link', { name: '눈마루 리조트 상세 보기' }));
  await screen.findByRole('alert');
  await user.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByText('눈마루 리조트');
  expect(screen.getByText('스키')).toBeTruthy();
  expect(screen.getByText('겨울')).toBeTruthy();
  expect(screen.getByText('https://example.com/imported')).toBeTruthy();
  expect(screen.getByText('확인일 미확인')).toBeTruthy();
  follow(screen.getByRole('link', { name: '목록으로' }));
  await screen.findByText('2페이지');
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '상태' }).value).toBe('DRAFT');
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('검수 별칭');
  await user.selectOptions(screen.getByRole('combobox', { name: '상태' }), 'HIDDEN');
  await screen.findByText('조건에 맞는 장소가 없어요.');
  expect(push).toHaveBeenLastCalledWith('/admin/places/?query=%EA%B2%80%EC%88%98+%EB%B3%84%EC%B9%AD&status=HIDDEN');
  await user.clear(screen.getByRole('searchbox'));
  await user.click(screen.getByRole('button', { name: '검색' }));
  await screen.findByRole('link', { name: '눈마루 비공개 장소 상세 보기' });
  expect(screen.queryByText('2페이지')).toBeNull();
});

it('상세 주소에서 비공개 장소를 읽고 잘못된 ID나 없는 장소에서 목록으로 돌아갈 수 있다', async () => {
  server.use(
    http.get(`${placesUrl}/12`, () => HttpResponse.json({ ...hiddenPlace, ...sharedDetail })),
    http.get(`${placesUrl}/999`, () => new HttpResponse(null, { status: 404 }))
  );
  const { follow, visit } = renderPlaces('/admin/places/detail/?id=12');
  await screen.findByText('눈마루 비공개 장소');
  expect(screen.getByText('비공개')).toBeTruthy();
  expect(screen.queryByRole('link', { name: '수정' })).toBeNull();

  visit('/admin/places/edit/?id=12&status=HIDDEN');
  await screen.findByText('초안 상태의 장소만 수정할 수 있어요.');
  expect(screen.queryByRole('form', { name: '장소 초안 수정' })).toBeNull();
  follow(screen.getByRole('link', { name: '상세로 돌아가기' }));
  await screen.findByText('눈마루 비공개 장소');

  visit('/admin/places/detail/?id=999&status=HIDDEN');
  expect((await screen.findByRole('alert')).textContent).toBe('존재하지 않는 장소예요.');
  expect(screen.getByRole('link', { name: '목록으로' }).getAttribute('href')).toMatch(/^\/admin\/places\/?\?status=HIDDEN$/);

  visit('/admin/places/detail/?id=0');
  expect(screen.getByRole('alert').textContent).toBe('장소 주소를 확인해 주세요.');
  expect(screen.getByRole('link', { name: '목록으로' }).getAttribute('href')).toMatch(/^\/admin\/places\/?$/);
});

it('장소 초안을 저장하면 목록을 갱신하고 종목과 출처가 비어 있는 상세를 열 수 있다', async () => {
  let created = false;
  let attempts = 0;
  server.use(
    http.get(`${placesUrl}/edit-options`, () => HttpResponse.json({
      regions: [{ id: 3, name: '강원특별자치도', parentName: null }], activities: [],
    })),
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ headerName: 'X-CSRF-TOKEN', token: 'place-test-token' })),
    http.get(placesUrl, () => HttpResponse.json({ items: created ? [manualPlace] : [], page: 0, size: 20, totalElements: Number(created) })),
    http.post(placesUrl, async ({ request }) => {
      expect(request.headers.get('X-CSRF-TOKEN')).toBe('place-test-token');
      expect(await request.json()).toEqual({
        regionId: 3, name: manualPlace.name, address: manualPlace.address,
        description: sharedDetail.description, latitude: 37.5, longitude: 127.1,
      });
      if (++attempts === 1) return new HttpResponse(null, { status: 400 });
      created = true;
      return HttpResponse.json(manualPlace, { status: 201 });
    }),
    http.get(`${placesUrl}/10`, () => HttpResponse.json({ ...manualPlace, ...sharedDetail }))
  );
  const { user, follow } = renderPlaces('/admin/places/?status=DRAFT');
  await screen.findByText('조건에 맞는 장소가 없어요.');
  follow(screen.getByRole('link', { name: '새 장소 등록' }));
  expect(screen.getByRole('link', { name: '취소' }).getAttribute('href')).toMatch(/^\/admin\/places\/?\?status=DRAFT$/);
  follow(screen.getByRole('link', { name: '취소' }));
  await screen.findByText('조건에 맞는 장소가 없어요.');
  follow(screen.getByRole('link', { name: '새 장소 등록' }));
  const form = within(screen.getByRole('form', { name: '장소 초안 등록' }));
  await user.type(form.getByRole('textbox', { name: '장소명' }), manualPlace.name ?? '');
  await user.type(form.getByRole('textbox', { name: '주소' }), manualPlace.address ?? '');
  await user.type(form.getByRole('textbox', { name: '소개' }), sharedDetail.description);
  await user.type(form.getByRole('spinbutton', { name: '위도' }), '37.5');
  await user.type(form.getByRole('spinbutton', { name: '경도' }), '127.1');
  await user.click(form.getByRole('button', { name: '초안 저장' }));
  await form.findByRole('alert');
  expect(form.getByRole<HTMLInputElement>('textbox', { name: '장소명' }).value).toBe(manualPlace.name);
  await user.click(form.getByRole('button', { name: '초안 저장' }));
  await screen.findByText(sharedDetail.description);
  expect(screen.getByText('등록된 종목이 없어요.')).toBeTruthy();
  expect(screen.getByText('등록된 출처가 없어요.')).toBeTruthy();
  follow(screen.getByRole('link', { name: '목록으로' }));
  await screen.findByRole('link', { name: '수동 등록 장소 상세 보기' });
});

it('스노클링 후보를 입수 미확인 검수 대기로 표시하고 공개 추천으로 안내하지 않는다', async () => {
  server.use(
    regions,
    http.get(placesUrl, () => HttpResponse.json({ items: [], page: 0, size: 20, totalElements: 0 })),
    http.get(`${api}/admin/place-candidates/snorkeling`, () => HttpResponse.json({
      items: [{ candidateId: 'candidate-1', facilityName: '검수 대기 해변', reviewStatus: 'PENDING',
        recommendable: false, existingPlaceId: null }], page: 0, size: 20, totalElements: 1,
    }))
  );
  renderPlaces();
  const review = within(screen.getByRole('region', { name: '스노클링 조사 후보' }));
  expect(await review.findByText('검수 대기 해변')).toBeTruthy();
  expect(review.getByText('입수 미확인 · 검수 대기')).toBeTruthy();
  expect(review.getByText(/공개 추천에 표시되지 않습니다/)).toBeTruthy();
});

it('새 장소 등록 화면에서 추가한 종목의 실내외 구분과 시즌을 함께 저장한다', async () => {
  const activity = {
    placeActivityId: 2, activityTypeId: 5, activityTypeName: '스키', environmentType: 'OUTDOOR', seasons: ['WINTER'],
  };
  server.use(
    http.get(`${placesUrl}/edit-options`, () => HttpResponse.json({
      regions: [{ id: 3, name: '강원특별자치도', parentName: null }],
      activities: [{ id: 5, name: '스키', categoryName: '겨울 스포츠' }],
    })),
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ headerName: 'X-CSRF-TOKEN', token: 'place-test-token' })),
    http.post(placesUrl, async ({ request }) => {
      expect(await request.json()).toMatchObject({
        regionId: 3,
        name: manualPlace.name,
        activities: [{ activityTypeId: 5, environmentType: 'OUTDOOR', seasons: ['WINTER'] }],
      });
      return HttpResponse.json(manualPlace, { status: 201 });
    }),
    http.get(`${placesUrl}/10`, () => HttpResponse.json({ ...manualPlace, ...sharedDetail, activities: [activity] }))
  );

  const { user } = renderPlaces('/admin/places/new/');
  const form = within(screen.getByRole('form', { name: '장소 초안 등록' }));
  await form.findByRole('option', { name: '겨울 스포츠 · 스키' });
  await user.selectOptions(form.getByRole('combobox', { name: '추가할 종목' }), '5');
  await user.click(form.getByRole('button', { name: '종목 추가' }));
  await user.selectOptions(form.getByRole('combobox', { name: '실내외 구분' }), 'OUTDOOR');
  await user.click(form.getByRole('checkbox', { name: '겨울' }));
  await user.type(form.getByRole('textbox', { name: '장소명' }), manualPlace.name ?? '');
  await user.type(form.getByRole('textbox', { name: '주소' }), manualPlace.address ?? '');
  await user.type(form.getByRole('spinbutton', { name: '위도' }), '37.5');
  await user.type(form.getByRole('spinbutton', { name: '경도' }), '127.1');
  await user.click(form.getByRole('button', { name: '초안 저장' }));
  await screen.findByText('스키');
  expect(screen.getByText('실외')).toBeTruthy();
  expect(screen.getByText('겨울')).toBeTruthy();
});

it('초안을 편집할 때 하위 지역과 종목을 선택하고 입력을 유지한 채 저장을 다시 시도할 수 있다', async () => {
  const draft: AdminPlaceDetail = { ...capturedPlace, ...sharedDetail, regionId: 7, regionName: '평창군' };
  let saved = draft;
  let attempts = 0;
  server.use(
    regions,
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ headerName: 'X-CSRF-TOKEN', token: 'edit-test-token' })),
    http.get(placesUrl, () => HttpResponse.json({ items: [saved], page: 0, size: 20, totalElements: 1 })),
    http.get(`${placesUrl}/9`, () => HttpResponse.json(saved)),
    http.get(`${placesUrl}/edit-options`, () => HttpResponse.json({
      regions: [
        { id: 3, name: '강원특별자치도', parentName: null },
        { id: 7, name: '평창군', parentName: '강원특별자치도' },
        { id: 8, name: '정선군', parentName: '강원특별자치도' },
      ],
      activities: [{ id: 5, name: '스키', categoryName: '겨울 스포츠' }],
    })),
    http.patch(`${placesUrl}/9`, async ({ request }) => {
      expect(request.headers.get('X-CSRF-TOKEN')).toBe('edit-test-token');
      expect(await request.json()).toEqual({
        basicInfo: {
          regionId: 8, name: '눈마루 리조트', nameAlias: null, address: '변경한 주소',
          description: sharedDetail.description, latitude: 37.5, longitude: 127.1, homepage: null,
        },
        activities: [{ activityTypeId: 5, environmentType: 'OUTDOOR', seasons: ['WINTER'] }],
        source: { url: 'https://example.com/check', verifiedFields: ['address'], verifiedOn: '2020-01-02' },
      });
      attempts += 1;
      if (attempts === 1) return HttpResponse.json({
        detail: '입력을 확인해 주세요.',
        fieldErrors: [{ field: 'basicInfo.address', message: '주소를 다시 확인해 주세요.' }],
      }, { status: 400, headers: { 'Content-Type': 'application/problem+json' } });
      saved = {
        ...draft, regionId: 8, regionName: '정선군', address: '변경한 주소',
        activities: [{ placeActivityId: 2, activityTypeId: 5, activityTypeName: '스키', environmentType: 'OUTDOOR', seasons: ['WINTER'] }],
        sources: [{ sourceRecordId: 3, type: 'OFFICIAL', url: 'https://example.com/check', verifiedFields: 'address',
          originUpdatedAt: null, verifiedAt: '2020-01-02T00:00:00', management: 'EDITABLE' }],
      };
      return HttpResponse.json(saved);
    })
  );
  const { user, follow } = renderPlaces('/admin/places/detail/?id=9');
  follow(await screen.findByRole('link', { name: '수정' }));
  await user.click(await screen.findByRole('button', { name: '취소' }));
  follow(await screen.findByRole('link', { name: '수정' }));
  const form = within(screen.getByRole('form', { name: '장소 초안 수정' }));
  const region = form.getByRole<HTMLSelectElement>('combobox', { name: '지역' });
  await form.findByRole('option', { name: '강원특별자치도 평창군' });
  expect(region.value).toBe('7');
  await user.selectOptions(region, '8');
  const address = form.getByRole<HTMLInputElement>('textbox', { name: '주소' });
  expect(address.value).toBe('평창군');
  await user.clear(address);
  await user.type(address, '변경한 주소');
  await user.selectOptions(await form.findByRole('combobox', { name: '추가할 종목' }), '5');
  await user.click(form.getByRole('button', { name: '종목 추가' }));
  const activity = within(form.getByRole('group', { name: '스키' }));
  await user.selectOptions(activity.getByRole('combobox', { name: '실내외 구분' }), 'OUTDOOR');
  const winter = activity.getByRole<HTMLInputElement>('checkbox', { name: '겨울' });
  await user.click(winter);
  expect(form.queryByRole('textbox', { name: /출처 URL/ })).toBeNull();
  await user.click(form.getByRole('button', { name: '확인 출처 추가' }));
  const url = form.getByRole<HTMLInputElement>('textbox', { name: /출처 URL/ });
  const date = form.getByLabelText<HTMLInputElement>(/확인일/);
  expect(url.required && date.required).toBe(true);
  await user.type(url, 'https://example.com/check');
  await user.type(date, '2020-01-02');
  await user.click(form.getByRole('button', { name: '수정 저장' }));
  await form.findByText('출처를 기록하려면 확인 항목, URL과 확인일을 모두 입력해 주세요.');
  expect(attempts).toBe(0);
  await user.click(form.getByRole('checkbox', { name: '주소' }));
  await user.click(form.getByRole('button', { name: '수정 저장' }));

  await form.findByText('주소를 다시 확인해 주세요.');
  expect(address.value).toBe('변경한 주소');
  expect(url.value).toBe('https://example.com/check');
  expect(winter.checked).toBe(true);
  await user.click(form.getByRole('button', { name: '수정 저장' }));

  await screen.findByText('변경한 주소');
  expect(screen.getByText('스키')).toBeTruthy();
  expect(screen.getByText('확인 항목 주소')).toBeTruthy();
  expect(screen.getByText('확인일 2020-01-02')).toBeTruthy();
  follow(screen.getByRole('link', { name: '목록으로' }));
  await screen.findByText(/변경한 주소/);
});

it('출처 추가를 취소한 뒤 종목 변경만 저장한다', async () => {
  const draft: AdminPlaceDetail = { ...capturedPlace, ...sharedDetail };
  const activity = {
    placeActivityId: 2, activityTypeId: 5, activityTypeName: '스키', environmentType: null, seasons: [],
  };
  server.use(
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ headerName: 'X-CSRF-TOKEN', token: 'edit-test-token' })),
    http.get(`${placesUrl}/9`, () => HttpResponse.json(draft)),
    http.get(`${placesUrl}/edit-options`, () => HttpResponse.json({
      regions: [{ id: 3, name: '강원특별자치도', parentName: null }],
      activities: [{ id: 5, name: '스키', categoryName: '겨울 스포츠' }],
    })),
    http.patch(`${placesUrl}/9`, async ({ request }) => {
      expect(await request.json()).toEqual({
        activities: [{ activityTypeId: 5, environmentType: null, seasons: [] }],
      });
      return HttpResponse.json({ ...draft, activities: [activity] });
    })
  );

  const { user } = renderPlaces('/admin/places/edit/?id=9&status=DRAFT&page=2');
  const form = within(await screen.findByRole('form', { name: '장소 초안 수정' }));
  await user.selectOptions(await form.findByRole('combobox', { name: '추가할 종목' }), '5');
  await user.click(form.getByRole('button', { name: '종목 추가' }));
  await user.click(form.getByRole('button', { name: '확인 출처 추가' }));
  await user.type(form.getByRole('textbox', { name: /출처 URL/ }), 'https://example.com');
  await user.click(form.getByRole('button', { name: '출처 추가 취소' }));
  expect(form.queryByRole('textbox', { name: /출처 URL/ })).toBeNull();
  await user.click(form.getByRole('button', { name: '수정 저장' }));

  await screen.findByText('스키');
  expect(push).toHaveBeenLastCalledWith('/admin/places/detail/?id=9&status=DRAFT&page=2');
  expect(screen.getByText('등록된 출처가 없어요.')).toBeTruthy();
});

it('저장된 검수 출처의 값을 정정하고 삭제하며 공지 출처는 조회만 한다', async () => {
  const editable = {
    sourceRecordId: 3, type: 'OFFICIAL', url: 'https://example.com/typo', verifiedFields: 'address',
    originUpdatedAt: null, verifiedAt: '2020-01-02T00:00:00', management: 'EDITABLE',
  };
  const linked = {
    ...editable, sourceRecordId: 4, url: 'https://example.com/notice', management: 'NOTICE_LINKED',
  };
  let stored = [editable, linked];
  let deletions = 0;
  const detail = () => HttpResponse.json({ ...capturedPlace, ...sharedDetail, sources: stored });
  server.use(
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ headerName: 'X-CSRF-TOKEN', token: 'source-test-token' })),
    http.get(`${placesUrl}/9`, detail),
    http.get(`${placesUrl}/edit-options`, () => HttpResponse.json({ regions: [], activities: [] })),
    http.patch(`${placesUrl}/9/sources/3`, async ({ request }) => {
      expect(await request.json()).toEqual({
        url: 'https://example.com/corrected', verifiedFields: ['address'], verifiedOn: '2020-01-02',
      });
      stored = [{ ...editable, url: 'https://example.com/corrected' }, linked];
      return detail();
    }),
    http.delete(`${placesUrl}/9/sources/3`, ({ request }) => {
      expect(request.headers.get('X-CSRF-TOKEN')).toBe('source-test-token');
      deletions += 1;
      stored = [linked];
      return detail();
    })
  );
  const { user } = renderPlaces('/admin/places/edit/?id=9');
  const section = within(await screen.findByRole('region', { name: '저장된 확인 출처' }));
  expect(section.getByText('공지에 연결된 출처는 변경할 수 없어요.')).toBeTruthy();
  await user.click(section.getByRole('button', { name: '출처 수정' }));
  const form = within(section.getByRole('form', { name: '저장된 확인 출처 수정' }));
  const url = form.getByRole<HTMLInputElement>('textbox', { name: /출처 URL/ });
  expect(url.value).toBe(editable.url);
  expect(form.getByLabelText<HTMLInputElement>(/확인일/).value).toBe('2020-01-02');
  expect(form.getByRole<HTMLInputElement>('checkbox', { name: '주소' }).checked).toBe(true);
  await user.clear(url);
  await user.type(url, 'https://example.com/corrected');
  await user.click(form.getByRole('button', { name: '출처 수정 저장' }));
  await section.findByText('https://example.com/corrected');

  await user.click(section.getByRole('button', { name: '출처 삭제' }));
  await user.click(section.getByRole('button', { name: '취소' }));
  expect(deletions).toBe(0);
  await user.click(section.getByRole('button', { name: '출처 삭제' }));
  await user.click(section.getByRole('button', { name: '출처 삭제 확인' }));
  await waitFor(() => expect(section.queryByText('https://example.com/corrected')).toBeNull());
  await user.click(screen.getByRole('button', { name: '취소' }));
  await screen.findByText('https://example.com/notice');
  expect(deletions).toBe(1);
  expect(screen.queryByText('https://example.com/corrected')).toBeNull();
});
