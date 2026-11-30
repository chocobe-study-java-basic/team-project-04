// @vitest-environment jsdom
import '../../../../../../tests/setup-dom';
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import OperatingScheduleTable, { readOperatingSchedule } from './OperatingScheduleTable';
const text='- 평일 09:00~18:00- 주말 및 공휴일 9:00~18:30※ 평일 출발(6회) : 10:00 / 11:30 / 13:30 / 15:00 / 16:30 / 18:00※ 주말 및 공휴일 출발 (7회): 09:00 / 10:30 / 12:00 / 14:00 / 15:30 / 17:00 / 18:30';
it('실제 API 원문을 평일·주말 열과 운영시간·회차 행으로 비교한다',()=>{
  render(<OperatingScheduleTable items={[{label:'운영시간',text,sourceUrl:'',checkedAt:'',status:'NEEDS_REVIEW'},{label:'휴무일',text:'연중무휴',sourceUrl:'',checkedAt:'',status:'NEEDS_REVIEW'}]}/>);
  const table=screen.getByRole('table');
  expect(within(table).getByRole('columnheader',{name:'평일'})).toBeTruthy();
  expect(within(table).getByRole('columnheader',{name:'주말·공휴일'})).toBeTruthy();
  const seventh=screen.getByRole('rowheader',{name:'7회차'}).closest('tr')!;
  expect(within(seventh).getByText('18:30')).toBeTruthy();
  expect(screen.getByText('하루 6회')).toBeTruthy();
  expect(screen.getByText('하루 7회')).toBeTruthy();
  expect(screen.queryByText(/미확인/)).toBeNull();
});
it('원문 회차 수와 시간이 맞지 않으면 임의로 회차를 생성하지 않는다',()=>{
  expect(readOperatingSchedule(text.replace('출발(6회)','출발(9회)'))).toBeNull();
});
