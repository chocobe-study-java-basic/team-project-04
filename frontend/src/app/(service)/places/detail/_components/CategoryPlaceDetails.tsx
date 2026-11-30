// Lucian UX/UI Prompt #441 · MIT (c) 2026 Seokwoooo; see frontend/THIRD_PARTY_NOTICES.md.
import CompactPriceTable, { cleanPriceText, parseCompactPrices } from './CompactPriceTable';
import OperatingScheduleTable, { readOperatingSchedule } from './OperatingScheduleTable';
import { CarFront, Toilet, ShowerHead, ShieldCheck, Coffee, Accessibility, Trees, Info, CalendarDays, Clock3, CalendarOff } from 'lucide-react';

export type PlaceEvidence = { label: string; text: string; sourceUrl: string; checkedAt: string; status: string };
const panel = 'rounded-2xl border border-[#e5e3ef] bg-white p-5 sm:p-6';
const pricePattern = /요금|가격|입장료|이용료|대여|비용|금액|이용권/;
const amenityPattern = /편의시설|주차|화장실|샤워|안전시설|휴게실|매점|카페|휠체어/;
const operationPattern = /운영|개장|폐장|휴무|출발|운행|이용 시간|자유 스케이팅|정빙/;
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
  return label.replace(/\s*(?:정상\s*)?(?:요금|가격)?\s*(?:조사\s*)?자료$/,'').replace(/^(성인|청소년|어린이|대인|소인|\d+인승)\s*(?:요금|가격)$/,'$1');
}
function OperatingValue({ text }: { text: string }) {
  const normalized = text.trim().replace(/상시\s*개방\s*(?=\d{1,2}:)/g, '상시 개방\n').replace(/개장\s+기\s*간/g, '개장 기간');
  const [main, ...notes] = normalized.split(/\s*[※*]\s*/);
  const lines = main.split(/\n+/).map(line=>line.trim()).filter(Boolean);
  return <div className="space-y-1">{lines.map((line,index)=><p key={index} className="break-words">{line}{index===lines.length-1 && notes.length>0 && <span className="mt-1 block text-[13px] font-normal text-[#637188]">{notes.join(' · ')}</span>}</p>)}</div>;
}
function evidenceRows(item: PlaceEvidence, price: boolean) {
  const normalized = price ? cleanPriceText(item.text) : item.text.replace(/상시\s*개방\s*(?=\d{1,2}:)/g, '상시 개방\n');
  const parts = normalized.split(/\s*(?:\/|;|\n|(?=\s*-\s*(?:성인|청소년|어린이)))\s*/).map(part=>part.replace(/^\s*-\s*/, '').trim()).filter(Boolean);
  if (price) {
    const structured=[...normalized.matchAll(/unit:\s*(PERSON|VEHICLE|EQUIPMENT|GROUP)\s*\/\s*금액\(원\):\s*([\d,]+)\s*\/\s*capacity:\s*(\d+)/g)];
    if(structured.length && !normalized.replace(/unit:\s*(PERSON|VEHICLE|EQUIPMENT|GROUP)\s*\/\s*금액\(원\):\s*([\d,]+)\s*\/\s*capacity:\s*(\d+)/g,'').replace(/[\s·]/g,''))
      return structured.map(match=>({label:match[1]==='VEHICLE'?`${match[3]}인승`:`${match[3]}인`,value:`${Number(match[2].replaceAll(',','')).toLocaleString('ko-KR')}원`,note:''}));
    const pricedLabel=/^(성인|청소년|어린이|대인|소인|\d+인승|\d+시간권|\d+회권|입장료|장비 대여료|스케이트 대여료|종일권|오후권)(?:\s*(?:요금|가격))?(?:\s*자료)?$/.exec(evidenceLabel(item.label,false));
    const amountWithCondition=/^([\d,]+)\s*원\s*(.*)$/.exec(normalized.trim());
    if(pricedLabel&&amountWithCondition) return [{label:pricedLabel[1],value:`${Number(amountWithCondition[1].replaceAll(',','')).toLocaleString('ko-KR')}원`,note:amountWithCondition[2]}];
    const single=/^(?:금액\s*[:：]\s*)?([\d,]+)\s*원$/.exec(normalized.trim());
    if(single) return [{label:evidenceLabel(item.label,false),value:`${Number(single[1].replaceAll(',','')).toLocaleString('ko-KR')}원`,note:''}];
    const labeled=[...normalized.matchAll(/(성인|청소년|어린이|대인|소인|\d+\s*인승|\d+\s*회권|종일권|오후권)\s*(?:요금)?\s*[:：-]?\s*(\d[\d,]*\s*원)/g)];
    if(labeled.length>0) {
      const remainder=normalized.replace(/(성인|청소년|어린이|대인|소인|\d+\s*인승|\d+\s*회권|종일권|오후권)\s*(?:요금)?\s*[:：-]?\s*(\d[\d,]*\s*원)/g,'').replace(/^[\s/·,;-]+|[\s/·,;-]+$/g,'').trim();
      return labeled.map((match,index)=>({label:match[1],value:match[2],note:index===labeled.length-1?remainder:''}));
    }
    const agePattern=/(?:^|[\n\s-]+)(성인|청소년|어린이)\s*[:：]?\s*(\d[\d,]*\s*원)/g;
    const ageRows=[...normalized.matchAll(agePattern)];
    if(ageRows.length>0) {
      const note=normalized.replace(agePattern,'').replace(/^[\s-]+|[\s-]+$/g,'').trim();
      return ageRows.map((match,index)=>({label:match[1],value:match[2],note:index===ageRows.length-1?note:''}));
    }
    const parsed = parts.map(part => /^(\d+\s*인승)(?:\s*차량)?\s*[:：-]?\s*(\d[\d,]*\s*원)(.*)$/.exec(part));
    if (parsed.every(Boolean)) return parsed.map(match => ({label:match![1].replace(/\s/g,''),value:match![2],note:match![3].trim()}));
    const tickets = parts.map(part => /^(\d+\s*(?:시간권|회권|회)|성인|청소년|어린이|평일|주말|공휴일|종일권|오후권)\s*[:：-]?\s*(\d[\d,]*\s*원)(.*)$/.exec(part));
    if (tickets.every(Boolean)) return tickets.map(match => ({label:match![1],value:match![2],note:match![3].trim()}));
  } else if (/오전|오후|야간/.test(normalized) && /\d/.test(normalized) && !/원/.test(normalized)) {
    const slots=[...normalized.matchAll(/(오전|오후|야간)\s*(\d{1,2}(?::\d{2})?\s*[~–-]\s*\d{1,2}(?::\d{2})?시?)/g)];
    if(slots.length) return slots.map((match,index)=>({label:match[1],value:match[2],note:index===slots.length-1?normalized.replace(/(오전|오후|야간)\s*\d{1,2}(?::\d{2})?\s*[~–-]\s*\d{1,2}(?::\d{2})?시?/g,'').replace(/^[\s,;]+/,'').trim():''}));
  } else if (/^-?\s*\d{1,2}:\d{2}\s*[~–-]/.test(normalized) && /야간 운영시/.test(normalized)) {
    const ranges=[...normalized.matchAll(/(야간 운영시)?\s*(\d{1,2}:\d{2}\s*[~–-]\s*\d{1,2}:\d{2})/g)];
    return ranges.map(match=>({label:match[1]?'야간 운영 시':'일반 운영',value:match[2],note:''}));
  } else if (/출발/.test(item.label) && /^\s*\d{1,2}:\d{2}(?:\s*[·,/]\s*\d{1,2}:\d{2})+\s*$/.test(normalized)) {
    return normalized.split(/\s*[·,/]\s*/).map((value,index)=>({label:`${index+1}회차`,value:value.trim(),note:''}));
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
  if (isOperation || isPrice) {
    const rows=[...new Map(visibleItems.flatMap(item=>evidenceRows(item,isPrice)).map(row=>{
      const label=evidenceLabel(row.label,beach);
      const value=row.value.replace(/(\d[\d,]*)\s*원/g,(_,amount:string)=>`${Number(amount.replaceAll(',','')).toLocaleString('ko-KR')}원`);
      return [label+'|'+value+'|'+row.note,{...row,label,value}];
    })).values()];
    const amounts=rows.filter(row=>!isPrice || /^(?:[\d,]+원|무료)$/.test(row.value.trim()));
    const notes=rows.filter(row=>!amounts.includes(row));
    return <section className={panel} aria-label={title}>
      <h3 className="mb-4 text-[17px] font-semibold text-[#182238]">{title}</h3>
      {amounts.length>0&&<div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm leading-6">
        <caption className="sr-only">{title} 항목별 안내</caption>
        <thead><tr className="bg-[#F5F6F8] text-[#637188]"><th scope="col" className="rounded-l-lg px-4 py-3 font-medium">구분</th><th scope="col" className="rounded-r-lg px-4 py-3 text-right font-medium">{isPrice?'요금':'시간·기간'}</th></tr></thead>
        <tbody>{amounts.map((row,index)=><tr key={index} className="border-b border-[#E5E8EF] last:border-0">
          <th scope="row" className="px-4 py-3 align-top font-medium text-[#182238]">{row.label}{row.note&&<span className="mt-1 block text-xs font-normal text-[#637188]">{row.note}</span>}</th>
          <td className={`px-4 py-3 text-right align-top font-semibold tabular-nums ${isPrice?'whitespace-nowrap text-[#5942FF]':'text-[#182238]'}`}><OperatingValue text={row.value}/></td>
        </tr>)}</tbody>
      </table></div>}
      {notes.length>0&&<div className="mt-3 space-y-3">{notes.filter(row=>! /unit:|capacity:/.test(row.value)).map((row,index)=><div key={index} className="rounded-lg bg-[#F5F6F8] px-4 py-3 text-sm leading-6"><p className="mb-1 font-medium text-[#182238]">{row.label.replace(/조사 자료|자료/g,'').trim()}</p><p className="whitespace-pre-line break-words text-[#637188]">{row.value}</p></div>)}</div>}
    </section>;
  }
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
  const uniqueItems = [...new Map(items.map(item=>{const text=cleanPriceText(item.text);const label=item.label==='시간별 요금'&&!/원/.test(text)?'이용 시간':item.label;return [label+'|'+text,{...item,label,text}];})).values()];
  const meaningful = uniqueItems.filter(item => item.text?.trim() && !/^(미확인|정보 없음|UNKNOWN|미등록|확인 필요)[.!]?$/i.test(item.text.trim()) && !['수집일', '검수일', '공식 안내 대조일', '주소', '문의전화'].includes(item.label));
  const operationItems = meaningful.filter(item => operationPattern.test(item.label) && !pricePattern.test(item.label));
  const allPriceItems = meaningful.filter(item => pricePattern.test(item.label));
  const compactPriceItems=allPriceItems.filter(item=>/스키/.test(operations)&&parseCompactPrices(item));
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
