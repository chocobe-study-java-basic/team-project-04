// @vitest-environment jsdom
import '../../../../../../tests/setup-dom';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EvidenceSources } from './ResearchEvidencePanel';
import CategoryPlaceDetails, { type PlaceEvidence } from './CategoryPlaceDetails';
const evidence = (label:string,text:string):PlaceEvidence => ({label,text,sourceUrl:'https://example.com/rules',checkedAt:'',status:'NEEDS_REVIEW'});
afterEach(cleanup);
describe('종목별 방문 정보',()=>{
  it.each([['스키','스키장 운영 안내'],['워터파크','워터파크 운영 안내'],['눈썰매','눈썰매장 운영 안내'],['아이스스케이팅','자유 스케이팅 및 정빙 시간'],['해수욕장','운영 정보']])('%s의 운영정보만 실제 값으로 표시한다',(name,title)=>{
    render(<CategoryPlaceDetails activities={[name]} items={[evidence('운영시간','10:00~18:00')]}/>);
    expect(screen.getByRole('heading',{name:title})).toBeTruthy();
    expect(screen.queryByRole('heading',{name:'주차 및 편의시설'})).toBeNull();
  });
  it('레일바이크 인승별·차량 요금 원문을 유지한다',()=>{
    render(<CategoryPlaceDetails activities={['레일바이크']} items={[evidence('차량·인원별 요금','2인승 차량 30,000원 / 4인승 차량 40,000원')]}/>);
    expect(screen.getByRole('heading',{name:'차량·탑승 인원별 요금'})).toBeTruthy();
    const table=screen.getByRole('table',{name:'차량·탑승 인원별 요금 항목별 안내'});
    const rows=within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByRole('rowheader',{name:'2인승'})).toBeTruthy();
    expect(within(rows[1]).getByRole('cell',{name:'30,000원'})).toBeTruthy();
    expect(within(rows[2]).getByRole('cell',{name:'40,000원'})).toBeTruthy();
  });
  it.each(['해수욕장','스노클링'])('%s에는 가격 미확인과 요금표를 만들지 않는다',name=>{
    render(<CategoryPlaceDetails activities={[name]} items={[evidence('입장료','미확인')]}/>);
    expect(screen.queryByText('미확인')).toBeNull();
  });
  it('확인된 위험정보와 출처를 보존하고 검수 상태를 승격하지 않는다',()=>{
    render(<CategoryPlaceDetails activities={['스노클링']} items={[evidence('현장 위험정보','출입 금지 구역 포함')]}/>);
    expect(screen.getByText('출입 금지 구역 포함')).toBeTruthy();
    expect(screen.queryByText('출처와 확인 상태')).toBeNull();
    render(<EvidenceSources items={[evidence('현장 위험정보','출입 금지 구역 포함')]}/>);
    expect(screen.getByText('방문 전 현재 적용 여부를 확인해 주세요.')).toBeTruthy();
    expect(screen.getByRole('link',{name:/원문 안내/}).getAttribute('href')).toBe('https://example.com/rules');
  });
  it('편의시설 유무는 O·X로 표시하고 미확인은 숨기며 이용 조건을 보존한다',()=>{
    render(<CategoryPlaceDetails activities={['해수욕장']} items={[evidence('주차 안내','가능 · 유료 3,000원'),evidence('화장실','없음'),evidence('샤워장','미확인'),evidence('편의시설','샤워장 운영 여부 확인 필요')]}/>);
    expect(screen.getByText('O')).toBeTruthy();
    expect(screen.getByText('X')).toBeTruthy();
    expect(screen.getByText('유료 3,000원')).toBeTruthy();
    expect(screen.queryByText('샤워장',{exact:true})).toBeNull();
    expect(screen.getByText('샤워장 운영 여부 확인 필요')).toBeTruthy();
  });

  it('해수욕장 운영 카드의 문구만 바꾸고 실제 값과 다른 종목의 시즌 의미를 유지한다',()=>{
    const items=[evidence('운영시간','상시 개방10:00~19:00 * 7~8월 해수욕장 개장 기간'),evidence('운영 시즌','2026-07-16 ~ 2026-08-17')];
    const view=render(<CategoryPlaceDetails activities={['해수욕장']} items={items}/>);
    expect(screen.getByRole('heading',{name:'운영 정보'})).toBeTruthy();
    expect(screen.getByText('이용 시간')).toBeTruthy();
    expect(screen.getByText('개장 기간')).toBeTruthy();
    expect(screen.getByText('상시 개방')).toBeTruthy();
    expect(screen.getByText('10:00~19:00')).toBeTruthy();
    expect(screen.getByText('7~8월 해수욕장 개장 기간')).toBeTruthy();
    expect(screen.getByText(items[1].text)).toBeTruthy();
    view.rerender(<CategoryPlaceDetails activities={['스키']} items={items}/>);
    expect(screen.getByText('운영 시즌')).toBeTruthy();
  });

  it('평일·주말 이용시간과 시간권 금액을 각각 별도 행으로 표시한다',()=>{
    render(<CategoryPlaceDetails activities={['스키']} items={[evidence('운영시간','평일 10:00~18:00 / 주말 09:00~20:00'),evidence('리프트 요금','4시간권 50,000원 / 8시간권 80,000원')]}/>);
    const schedule=screen.getByRole('table',{name:'요일별 운영시간 및 출발 회차 비교'});
    expect(within(schedule).getByRole('columnheader',{name:'평일'})).toBeTruthy();
    expect(within(schedule).getByText('10:00~18:00')).toBeTruthy();
    const ticket=screen.getByRole('rowheader',{name:'4시간'}).closest('tr')!;
    expect(within(ticket).getByText('50,000원')).toBeTruthy();
  });

});

it('성인 요금 자료는 성인과 금액으로 분리하고 빈 비고를 표시하지 않는다',()=>{
  render(<CategoryPlaceDetails activities={['아이스스케이팅']} items={[evidence('성인 요금 자료','15000원'),evidence('어린이 요금 자료','10000원')]}/>);
  const row=screen.getByRole('rowheader',{name:'성인'}).closest('tr')!;
  expect(within(row).getByRole('cell',{name:'15,000원'})).toBeTruthy();
  expect(screen.queryByText('비고')).toBeNull();
  expect(screen.queryByText('성인 요금 자료')).toBeNull();
});
it('차량 원본과 개별 요금이 중복되어도 인승별 한 행만 표시한다',()=>{
  render(<CategoryPlaceDetails activities={['레일바이크']} items={[evidence('정상 요금 조사 자료','unit: VEHICLE / 금액(원): 40000 / capacity: 2 · unit: VEHICLE / 금액(원): 56000 / capacity: 4'),evidence('2인승 요금','40000원'),evidence('4인승 요금','56000원')]}/>);
  expect(screen.queryByText(/unit:/)).toBeNull();
  expect(screen.getAllByText('40,000원')).toHaveLength(1);
  expect(screen.getAllByText('56,000원')).toHaveLength(1);
});
it('월별 운영시간을 나란히 비교하고 단독 출발시간도 회차별 행으로 표시한다',()=>{
  render(<CategoryPlaceDetails activities={['레일바이크']} items={[evidence('운영시간','11월~4월 09:00~17:30 - 5월~10월 09:00~18:30'),evidence('출발 시간','09:00 · 10:00 · 11:00')]}/>);
  expect(screen.getByRole('columnheader',{name:'11월~4월'})).toBeTruthy();
  expect(screen.getByRole('columnheader',{name:'5월~10월'})).toBeTruthy();
  expect(screen.getByRole('rowheader',{name:'3회차'})).toBeTruthy();
});
