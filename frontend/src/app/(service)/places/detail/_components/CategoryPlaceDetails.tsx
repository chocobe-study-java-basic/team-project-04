// Lucian UX/UI Prompt #441 · MIT (c) 2026 Seokwoooo; see frontend/THIRD_PARTY_NOTICES.md.
import CompactPriceTable, { cleanPriceText, parseCompactPrices } from './CompactPriceTable';
import OperatingScheduleTable, { readOperatingSchedule } from './OperatingScheduleTable';
import { CarFront, Toilet, ShowerHead, ShieldCheck, Coffee, Accessibility, Trees, Info, CalendarDays, Clock3, CalendarOff } from 'lucide-react';

export type PlaceEvidence = { label: string; text: string; sourceUrl: string; checkedAt: string; status: string };
const panel = 'rounded-2xl border border-[#e5e3ef] bg-white p-5 sm:p-6';
const pricePattern = /요금|가격|입장료|이용료|대여|비용|금액|이용권/;
const amenityPattern = /편의시설|주차|화장실|샤워|안전시설|휴게실|매점|카페|휠체어/;
const operationPattern = /운영|개장|폐장|휴무|출발|운행|자유 스케이팅|정빙/;
function AmenityIcon({ label }: { label: string }) {
  const Icon = /주차/.test(label) ? CarFront : /화장실/.test(label) ? Toilet : /샤워/.test(label) ? ShowerHead : /안전/.test(label) ? ShieldCheck : /카페|매점|휴게/.test(label) ? Coffee : /장애|휠체어/.test(label) ? Accessibility : /야외|공원/.test(label) ? Trees : Info;
  return <Icon size={22} strokeWidth={1.7} aria-hidden="true"/>;
}
function amenityDisplay(text: string) {
  const value = text.trim();
  if (/^(미확인|확인 필요|정보 없음|알 수 없음|UNKNOWN|미등록)[.!]?$/i.test(value)) return { hidden: true, mark: null, detail: '' };
  const match = /^(가능|있음|있다|제공|설치|보유|이용 가능|주차 가능|불가능|불가|없음|없다|미제공|미설치|이용 불가)(?:[.!]|$|\s*[·,:/(-])/.exec(value);
  if (!match) return { hidden: false, mark: null, detail: value };
  const mark = /^(불가능|불가|없음|없다|미제공|미설치|이용 불가)$/.test(match[1]) ? 'X' : 'O';
  const detail = value.slice(match[1].length).replace(/^[\s·,:/.-]+/, '').trim();
  return { hidden: false, mark, detail };
}
function evidenceLabel(label: string, beach: boolean) {
  if (label === '운영시간') return '이용 시간';
  if (beach && label === '운영 시즌') return '개장 기간';
  return label;
}
function OperatingValue({ text }: { text: string }) {
  const normalized = text.trim().replace(/상시\s*개방\s*(?=\d{1,2}:)/g, '상시 개방\n').replace(/개장\s+기\s*간/g, '개장 기간');
  const [main, ...notes] = normalized.split(/\s*[※*]\s*/);
  const lines = main.split(/\n+/).map(line=>line.trim()).filter(Boolean);
  return <div className="space-y-1">{lines.map((line,index)=><p key={index} className="break-words">{line}{index===lines.length-1 && notes.length>0 && <span className="mt-1 block text-[13px] font-normal text-[#637188]">{notes.join(' · ')}</span>}</p>)}</div>;
}
function evidenceRows(item: PlaceEvidence, price: boolean) {
  const normalized = price ? item.text : item.text.replace(/상시\s*개방\s*(?=\d{1,2}:)/g, '상시 개방\n');
  const parts = normalized.split(/\s*(?:\/|;|\n|(?=\s*-\s*(?:성인|청소년|어린이)))\s*/).map(part=>part.replace(/^\s*-\s*/, '').trim()).filter(Boolean);
  if (price) {
    const agePattern=/(?:^|[\n\s-]+)(성인|청소년|어린이)\s*[:：]?\s*(\d[\d,]*\s*원)/g;
    const ageRows=[...normalized.matchAll(agePattern)];
    if(ageRows.length>1) {
      const note=normalized.replace(agePattern,'').replace(/^[\s-]+|[\s-]+$/g,'').trim();
      return ageRows.map((match,index)=>({label:match[1],value:match[2],note:index===ageRows.length-1?note:''}));
    }
    const parsed = parts.map(part => /^(\d+\s*인승)(?:\s*차량)?\s*[:：-]?\s*(\d[\d,]*\s*원)(.*)$/.exec(part));
    if (parsed.every(Boolean)) return parsed.map(match => ({label:match![1].replace(/\s/g,''),value:match![2],note:match![3].trim()}));
    const tickets = parts.map(part => /^(\d+\s*(?:시간권|회권|회)|성인|청소년|어린이|평일|주말|공휴일|종일권|오후권)\s*[:：-]?\s*(\d[\d,]*\s*원)(.*)$/.exec(part));
    if (tickets.every(Boolean)) return tickets.map(match => ({label:match![1],value:match![2],note:match![3].trim()}));
  } else if (parts.length > 1) {
    const schedules = parts.map(part => /^(평일|주말(?:·공휴일)?|공휴일|주간|야간)\s*[:：]?\s*(\d{1,2}:\d{2}\s*[~〜–-]\s*\d{1,2}:\d{2})(.*)$/.exec(part));
    if (schedules.every(Boolean)) return schedules.map(match => ({label:match![1],value:match![2],note:match![3].trim()}));
  }
  if (!price) {
    const [main,...notes]=normalized.split(/\s*[※*]\s*/);
    return main.split(/\n+/).filter(Boolean).map((value,index,lines)=>({label:lines.length>1&&value.trim()==='상시 개방'?'개방 안내':item.label,value:value.trim(),note:index===lines.length-1?notes.join(' · '):''}));
  }
  return [{label:item.label,value:item.text,note:''}];
}
function EvidenceSection({ title, items, beach = false }: { title: string; items: PlaceEvidence[]; beach?: boolean }) {
  const isAmenity = title === '주차 및 편의시설';
  const isOperation = items.length > 0 && items.every(item => operationPattern.test(item.label) && !pricePattern.test(item.label));
  const isPrice = items.length > 0 && items.every(item => pricePattern.test(item.label));
  const visibleItems = isAmenity ? items.filter(item => !amenityDisplay(item.text).hidden) : items;
  if (!visibleItems.length) return null;
  if (isOperation && items.some(item => readOperatingSchedule(item.text))) {
    const rest=items.filter(item=>item.label!=='휴무일'&&!readOperatingSchedule(item.text));
    return <><OperatingScheduleTable items={items}/>{rest.length>0&&<EvidenceSection title={title} items={rest} beach={beach}/>}</>;
  }
  if (isOperation || isPrice) return <section className={panel} aria-label={title}>
    <h3 className="mb-4 text-[17px] font-semibold text-[#182238]">{title}</h3>
    <table className="w-full table-fixed border-collapse text-left text-sm leading-6">
      <caption className="sr-only">{title} 항목별 안내</caption>
      <thead><tr className="bg-[#F5F6F8] text-xs text-[#637188]"><th scope="col" className="w-[27%] rounded-l-lg px-3 py-2.5 font-medium">구분</th><th scope="col" className="w-[38%] px-3 py-2.5 font-medium">{isPrice?'금액':'이용시간·기간'}</th><th scope="col" className="rounded-r-lg px-3 py-2.5 font-medium">비고</th></tr></thead>
      <tbody>{visibleItems.flatMap(item=>evidenceRows(item,isPrice).map(row=>({...item,...row}))).map((item,index)=>{
        const Icon=/휴무/.test(item.label)?CalendarOff:/시간|정빙|출발|운행/.test(item.label)?Clock3:CalendarDays;
        return <tr key={`${item.label}-${index}`} className="border-b border-[#E5E8EF] last:border-0">
          <th scope="row" className="px-3 py-3 align-top font-medium text-[#637188] [overflow-wrap:anywhere]"><span className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">{isOperation&&<Icon size={18} strokeWidth={1.6} className="shrink-0 text-[#5942FF]" aria-hidden="true"/>}{evidenceLabel(item.label,beach)}</span></th>
          <td className="px-3 py-3 align-top font-semibold text-[#182238] [overflow-wrap:anywhere]"><OperatingValue text={item.value}/></td><td className="px-3 py-3 align-top text-[13px] leading-6 text-[#637188] [overflow-wrap:anywhere]">{item.note}</td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
  return <section className={panel} aria-label={title}><h3 className="text-lg font-bold text-[#17172B]">{title}</h3>
    <dl className={title === '주차 및 편의시설' ? 'mt-4 grid gap-3 sm:grid-cols-2' : 'mt-3 divide-y divide-slate-100'}>{visibleItems.map((item, index) => {
      const display = isAmenity ? amenityDisplay(item.text) : null;
      const Icon = /휴무/.test(item.label) ? CalendarOff : /시간|정빙|출발|운행/.test(item.label) ? Clock3 : CalendarDays;
      return <div key={`${item.label}-${index}`} className={title === '주차 및 편의시설' ? 'min-w-0 rounded-xl bg-[#F5F6F8] p-4' : isOperation ? 'relative grid min-w-0 gap-1 py-3 pl-10' : 'grid gap-2 py-4 sm:grid-cols-[130px_minmax(0,1fr)]'}>
        <dt className={isOperation ? 'flex items-center text-[13px] font-medium text-[#637188]' : 'flex items-center gap-2.5 text-sm font-semibold text-slate-700'}>{isOperation && <span className="absolute top-4 left-0 text-[#5942FF]"><Icon size={23} strokeWidth={1.6} aria-hidden="true"/></span>}{title === '주차 및 편의시설' && <span className="text-[#5942FF]"><AmenityIcon label={item.label}/></span>}{evidenceLabel(item.label, beach)}{display?.mark && <span className={`ml-auto text-lg font-bold ${display.mark === 'O' ? 'text-[#5942FF]' : 'text-slate-500'}`}><span aria-hidden="true">{display.mark}</span><span className="sr-only">{display.mark === 'O' ? '있음' : '없음'}</span></span>}</dt>
        <dd className={title === '주차 및 편의시설' ? 'mt-3 min-w-0 text-sm leading-7 text-slate-600' : isOperation ? 'min-w-0 text-[15px] leading-[1.6] font-semibold text-[#182238] [overflow-wrap:anywhere]' : 'min-w-0 text-sm leading-7 text-slate-600'}>{isOperation ? <OperatingValue text={item.text}/> : (display ? display.detail : item.text) && <p className="whitespace-pre-line break-words">{display ? display.detail : item.text}</p>}

        </dd>
      </div>;
    })}</dl>
  </section>;
}
function ActivityInformation({ items, operations, prices, specialty, beach = false }: { items: PlaceEvidence[]; operations: string; prices: string; specialty: string; beach?: boolean }) {
  const uniqueItems = [...new Map(items.map(item=>{const text=cleanPriceText(item.text);return [item.label+'|'+text,{...item,text}];})).values()];
  const meaningful = uniqueItems.filter(item => item.text?.trim() && !/^(미확인|정보 없음|UNKNOWN|미등록|확인 필요)[.!]?$/i.test(item.text.trim()) && !['수집일', '검수일', '공식 안내 대조일', '주소', '문의전화'].includes(item.label));
  const operationItems = meaningful.filter(item => operationPattern.test(item.label) && !pricePattern.test(item.label));
  const allPriceItems = meaningful.filter(item => pricePattern.test(item.label));
  const compactPriceItems=allPriceItems.filter(item=>parseCompactPrices(item));
  const priceItems=allPriceItems.filter(item=>!compactPriceItems.includes(item));
  const amenities = meaningful.filter(item => amenityPattern.test(item.label) && !pricePattern.test(item.label));
  const remaining = meaningful.filter(item => !operationItems.includes(item) && !allPriceItems.includes(item) && !amenities.includes(item));
  return <div className="space-y-5"><EvidenceSection title={operations} items={operationItems} beach={beach}/><CompactPriceTable items={compactPriceItems}/><EvidenceSection title={prices} items={priceItems}/><EvidenceSection title={specialty} items={remaining}/><EvidenceSection title="주차 및 편의시설" items={amenities}/></div>;
}
export function SkiDetail({ items }: { items: PlaceEvidence[] }) { return <ActivityInformation items={items} operations="스키장 운영 안내" prices="리프트권 및 장비 대여 안내" specialty="스키 이용 안내"/>; }
export function LugeRailbikeDetail({ items, railbike }: { items: PlaceEvidence[]; railbike: boolean }) { return <ActivityInformation items={items} operations={railbike ? '운행 시간표' : '운영시간'} prices={railbike ? '차량·탑승 인원별 요금' : '탑승 횟수별 요금'} specialty={railbike ? '탑승 인원 및 운행 안내' : '탑승 제한 및 이용 안내'}/>; }
export function SnowSledDetail({ items }: { items: PlaceEvidence[] }) { return <ActivityInformation items={items} operations="눈썰매장 운영 안내" prices="입장 및 썰매 이용요금" specialty="장비 및 이용 제한"/>; }
export function WaterparkDetail({ items }: { items: PlaceEvidence[] }) { return <ActivityInformation items={items} operations="워터파크 운영 안내" prices="입장권 요금 안내" specialty="시설 및 이용 안내"/>; }
export function IceSkatingDetail({ items }: { items: PlaceEvidence[] }) { return <ActivityInformation items={items} operations="자유 스케이팅 및 정빙 시간" prices="입장료 안내" specialty="스케이팅 이용 제한"/>; }
export function SnorkelingDetail({ items }: { items: PlaceEvidence[] }) { return <ActivityInformation items={items.filter(item => !pricePattern.test(item.label))} operations="현장 안내" prices="" specialty="확인된 장소 및 위험정보"/>; }
export function BeachDetail({ items }: { items: PlaceEvidence[] }) { return <ActivityInformation items={items.filter(item => !pricePattern.test(item.label))} beach operations="운영 정보" prices="" specialty="해변 이용 안내"/>; }
export default function CategoryPlaceDetails({ activities, items }: { activities: string[]; items: PlaceEvidence[] }) {
  if (activities.includes('스노클링')) return <SnorkelingDetail items={items}/>;
  if (activities.includes('해수욕장')) return <BeachDetail items={items}/>;
  if (activities.includes('스키')) return <SkiDetail items={items}/>;
  if (activities.includes('눈썰매')) return <SnowSledDetail items={items}/>;
  if (activities.includes('워터파크')) return <WaterparkDetail items={items}/>;
  if (activities.includes('아이스스케이팅')) return <IceSkatingDetail items={items}/>;
  if (activities.some(name => /루지|레일바이크|중력/.test(name))) return <LugeRailbikeDetail items={items} railbike={activities.includes('레일바이크')}/>;
  return <ActivityInformation items={items} operations="운영 안내" prices="이용요금 안내" specialty="이용 안내"/>;
}
