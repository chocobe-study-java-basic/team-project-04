// @vitest-environment jsdom

import '../../../../../tests/setup-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { currentMemberQuery, setCurrentMember } from '@/domains/member/queries/currentMemberQuery';
import { createQueryClient } from '@/shared/lib/query/queryClient';
import { server } from '../../../../../tests/mocks/server';
import { notificationUnreadStatusQuery } from '../../queries/notificationQueries';
import NotificationStream from './NotificationStream';

const api = 'https://api.outpick.test/api/v1';
const member = { id: 42, role: 'USER', email: 'member@example.test', nickname: '회원' };

class TestEventSource extends EventTarget {
  static CONNECTING = 0;
  static CLOSED = 2;
  static instances: TestEventSource[] = [];
  readyState = TestEventSource.CONNECTING;
  onerror: (() => void) | null = null;

  constructor(readonly url: string, readonly options: EventSourceInit) {
    super();
    TestEventSource.instances.push(this);
  }

  close() {
    this.readyState = TestEventSource.CLOSED;
  }

  fail(state: number) {
    this.readyState = state;
    this.onerror?.();
  }

  emit(type: string, lastEventId: string, data = {}) {
    this.dispatchEvent(new MessageEvent(type, { lastEventId, data: JSON.stringify(data) }));
  }
}

let visibility: DocumentVisibilityState;

beforeEach(() => {
  TestEventSource.instances = [];
  visibility = 'visible';
  vi.stubGlobal('EventSource', TestEventSource);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mountStream() {
  const client = createQueryClient();
  client.setQueryData(currentMemberQuery.queryKey, member);
  render(<QueryClientProvider client={client}><NotificationStream /></QueryClientProvider>);
  return client;
}

function changeVisibility(value: DocumentVisibilityState) {
  act(() => {
    visibility = value;
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

it('첫 기준점에서는 빨간 점 조회만 갱신하고 화면에 보이는 동안 새 알림에는 토스트를 띄운다', () => {
  const client = mountStream();
  const unread = notificationUnreadStatusQuery(member.id);
  client.setQueryData(unread.queryKey, false);
  const [stream] = TestEventSource.instances;
  expect(stream.url).toBe(`${api}/members/me/notifications/stream`);
  expect(stream.options.withCredentials).toBe(true);

  act(() => stream.emit('ready', '9007199254740992'));
  expect(client.getQueryState(unread.queryKey)?.isInvalidated).toBe(true);
  expect(screen.queryByRole('status')).toBeNull();

  client.setQueryData(unread.queryKey, false);
  act(() => stream.emit('notification', '9007199254740993'));
  expect(screen.getByRole('status').textContent).toBe('새 알림 1개가 있어요');
  expect(client.getQueryState(unread.queryKey)?.isInvalidated).toBe(true);
});

it('숨겨진 탭의 실시간 알림과 재시도 중 받은 복구분을 중복 없이 한 번 표시한다', () => {
  mountStream();
  const [stream] = TestEventSource.instances;
  act(() => stream.emit('ready', '100'));
  changeVisibility('hidden');

  act(() => {
    stream.emit('notification', '101');
    stream.fail(TestEventSource.CONNECTING);
    stream.emit('notification-replay', '102', { notificationIds: ['101', '102'] });
    stream.fail(TestEventSource.CONNECTING);
    stream.emit('notification-replay', '103', { notificationIds: ['102', '103'] });
  });
  expect(TestEventSource.instances).toHaveLength(1);
  expect(screen.queryByRole('status')).toBeNull();
  changeVisibility('visible');
  expect(screen.queryByRole('status')).toBeNull();

  act(() => stream.emit('ready', '103'));
  expect(screen.getByRole('status').textContent).toBe('새 알림 3개가 있어요');
  act(() => screen.getByRole('button', { name: '알림 닫기' }).click());

  changeVisibility('hidden');
  act(() => stream.emit('notification', '104'));
  expect(screen.queryByRole('status')).toBeNull();
  changeVisibility('visible');
  expect(screen.getByRole('status').textContent).toBe('새 알림 1개가 있어요');
});

it('자동 재시도가 종료되면 회원 조회에서 갱신한 뒤 같은 탭의 마지막 ID로 새 연결을 연다', async () => {
  let refreshed = false;
  const refresh = vi.fn(() => {
    refreshed = true;
    return new HttpResponse(null, { status: 204 });
  });
  server.use(
    http.get(`${api}/members/me`, () => refreshed ? HttpResponse.json(member) : new HttpResponse(null, { status: 401 })),
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })),
    http.post(`${api}/auth/refresh`, refresh)
  );
  mountStream();
  const [oldStream] = TestEventSource.instances;
  act(() => {
    oldStream.emit('ready', '108');
    oldStream.fail(TestEventSource.CLOSED);
    oldStream.fail(TestEventSource.CLOSED);
  });

  await waitFor(() => expect(TestEventSource.instances).toHaveLength(2));
  expect(refresh).toHaveBeenCalledTimes(1);
  const [, newStream] = TestEventSource.instances;
  expect(new URL(newStream.url).searchParams.get('afterId')).toBe('108');
  act(() => {
    newStream.emit('notification-replay', '110', { notificationIds: ['110'] });
    newStream.emit('ready', '110');
  });
  expect(screen.getByRole('status').textContent).toBe('새 알림 1개가 있어요');
});

it('토큰 갱신이 거절되면 연결을 다시 열지 않는다', async () => {
  server.use(
    http.get(`${api}/members/me`, () => new HttpResponse(null, { status: 401 })),
    http.get(`${api}/auth/csrf`, () => HttpResponse.json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })),
    http.post(`${api}/auth/refresh`, () => new HttpResponse(null, { status: 401 }))
  );
  const client = mountStream();
  const [stream] = TestEventSource.instances;
  const close = vi.spyOn(stream, 'close');
  act(() => stream.fail(TestEventSource.CLOSED));

  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(client.getQueryData(currentMemberQuery.queryKey)).toBeNull();
  expect(TestEventSource.instances).toHaveLength(1);
});

it('회원이 바뀌면 이전 연결을 닫고 다른 회원의 커서와 숨은 알림을 이어받지 않는다', async () => {
  const client = mountStream();
  const [oldStream] = TestEventSource.instances;
  changeVisibility('hidden');
  act(() => {
    oldStream.emit('ready', '108');
    oldStream.emit('notification', '110');
  });
  await act(() => setCurrentMember(client, { ...member, id: 43 }));
  await waitFor(() => expect(oldStream.readyState).toBe(TestEventSource.CLOSED));

  const [, newStream] = TestEventSource.instances;
  expect(newStream.url).toBe(`${api}/members/me/notifications/stream`);
  act(() => newStream.emit('ready', '20'));
  changeVisibility('visible');
  expect(screen.queryByRole('status')).toBeNull();
});
