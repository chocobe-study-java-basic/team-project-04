// @vitest-environment jsdom
import '../../../../../../tests/setup-dom';
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import CompactPriceTable,{parseCompactPrices} from './CompactPriceTable';
const item=(label:string,text:string)=>({label,text,sourceUrl:'',checkedAt:'',status:'NEEDS_REVIEW'});
it('압축된 실제 스키 요금을 시간 행·요일 열로 풀고 동일 금액을 중복하지 않는다',()=>{
  render(<CompactPriceTable items={[item('평일 요금','리프트 2/4/6시간 69000/81000/87000원'),item('주말 요금','리프트 2/4/6시간 83000/96000/105000원'),item('시간별 요금','2/4/6시간 정상가 주중 69000/81000/87000원, 주말 83000/96000/105000원; 모바일 추가 1/2시간 주중 9000/14000원, 주말 12000/18000원')]}/>);
  const table=screen.getByRole('table',{name:'리프트 이용권 시간별·요일별 요금'});
  const row=within(table).getByRole('rowheader',{name:'2시간'}).closest('tr')!;
  expect(within(row).getByText('69,000원')).toBeTruthy();
  expect(within(row).getByText('83,000원')).toBeTruthy();
  expect(within(table).getAllByText('69,000원')).toHaveLength(1);
  expect(screen.getByRole('table',{name:'모바일 추가 시간 시간별·요일별 요금'})).toBeTruthy();
});
it('시간과 금액 개수가 다르면 임의 연결하지 않는다',()=>{
  expect(parseCompactPrices(item('요금','2/4/6시간 69000/81000원'))).toBeNull();
});
it('비발디 대인·소인 시간권을 평일·주말 금액으로 분리한다',()=>{
  const rows=parseCompactPrices(item('평일 요금','리프트 5/6/7시간 대인 75000/79000/83,000원, 소인 68000/71000/75,000원 정상가 표기'));
  expect(rows).toHaveLength(6);
  expect(rows).toContainEqual({group:'리프트 이용권 · 대인',unit:'5시간',day:'평일',amount:75000});
  expect(rows).toContainEqual({group:'리프트 이용권 · 소인',unit:'7시간',day:'평일',amount:75000});
});
it('오투 반일과 주간 요금을 대인 평일·주말로 나눈다',()=>{
  expect(parseCompactPrices(item('성인 요금','리프트 대인 중학생 이상 만13세 이상: 반일 주중/주말 55000/65000원, 주간 72000/82000원'))).toEqual([
    {group:'리프트 이용권 · 대인',unit:'반일',day:'평일',amount:55000},{group:'리프트 이용권 · 대인',unit:'반일',day:'주말',amount:65000},
    {group:'리프트 이용권 · 대인',unit:'주간',day:'평일',amount:72000},{group:'리프트 이용권 · 대인',unit:'주간',day:'주말',amount:82000}]);
});
