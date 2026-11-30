import type { VerifiedPlacePrice } from '@/domains/place/types/placeApi.type';
import { safeHttpUrl } from '@/domains/place/lib/placeLinks';
const kinds: Record<string,string>={ADMISSION:'이용권',RENTAL:'장비 대여',PARKING:'주차',FACILITY:'편의시설',EXPERIENCE:'체험'};
const units: Record<string,string>={PERSON:'1인',VEHICLE:'차량',EQUIPMENT:'장비',GROUP:'단체'};
const ages: Record<string,string>={ADULT:'성인',YOUTH:'청소년',CHILD:'어린이'};
const days: Record<string,string>={WEEKDAY:'평일',WEEKEND:'주말',HOLIDAY:'공휴일'};
export default function PlaceVerifiedPricePanel({prices}:{prices:VerifiedPlacePrice[];hideEmpty?:boolean}) {
  prices=prices.filter(price=>price.freeOfCharge || price.amountKrw!==null);
  if(!prices.length)return null;
  const groups=Map.groupBy(prices,price=>price.priceKind);
  return <section aria-labelledby="verified-prices-heading" className="my-5 space-y-4 rounded-2xl border border-[#e9edf3] p-4 sm:p-6">
    <h2 id="verified-prices-heading" className="text-lg font-semibold">확인된 정상 이용요금</h2>
    {!prices.length&&<p className="text-sm text-[#637188]">검증된 현재 요금이 없습니다. 가격 미확인은 무료를 뜻하지 않습니다.</p>}
    {[...groups].map(([kind,items])=><div key={kind}><h3 className="mb-2 text-sm font-semibold text-[#182238]">{kinds[kind]??kind}</h3>
      <table className="w-full table-fixed text-left text-[13px] leading-6"><caption className="sr-only">{kinds[kind]??kind} 요금표</caption>
        <thead><tr className="bg-[#F5F6F8] text-xs text-[#637188]"><th className="w-[38%] rounded-l-lg px-2 py-2 font-medium" scope="col">이용권·대상</th><th className="w-[32%] px-2 py-2 font-medium" scope="col">시간·횟수·단위</th><th className="rounded-r-lg px-2 py-2 text-right font-medium" scope="col">금액</th></tr></thead>
        <tbody>{items!.map((price,index)=>{
          const usage=[price.durationMinutes!=null&&`${price.durationMinutes}분`,price.useCount!=null&&`${price.useCount}회`,price.passengerCount!=null&&`${price.passengerCount}인승`,price.priceUnit&&(units[price.priceUnit]??price.priceUnit)].filter(Boolean);
          const conditions=[price.dayType&&(days[price.dayType]??price.dayType),price.seasonLabel,price.residencyCondition,price.mandatoryExtraCost&&'필수 추가 비용',price.equipmentIncluded===true&&'장비 포함',price.equipmentIncluded===false&&'장비 별도',price.validFrom&&`시작 ${price.validFrom}`,price.validUntil&&`종료 ${price.validUntil}`].filter(Boolean);
          return <tr key={index} className="border-b border-[#E5E8EF] align-top last:border-0 [overflow-wrap:anywhere]">
            <th scope="row" className="px-2 py-3 text-left font-medium text-[#182238]"><span className="block">{price.ticketName||price.equipmentType||kinds[kind]||kind}</span>{price.ageBand&&<span className="block text-xs font-normal text-[#637188]">{ages[price.ageBand]??price.ageBand}</span>}{conditions.map((condition,i)=><span key={i} className="mt-1 block text-xs font-normal text-[#637188]">{condition}</span>)}</th>
            <td className="px-2 py-3 text-[#637188]">{usage.map((value,i)=><span className="block" key={i}>{value}</span>)}</td>
            <td className="px-2 py-3 text-right font-bold text-[#5942FF]">{price.freeOfCharge?'무료':price.amountKrw===null?null:<><span className="whitespace-nowrap">{price.amountKrw.toLocaleString()}</span><span className="block text-xs font-normal">원</span></>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>)}
    {prices.length>0&&<details className="text-xs leading-6 text-[#637188]"><summary className="cursor-pointer py-2 text-[#5942FF]">요금 원문 및 추가 조건</summary>{prices.map((price,index)=>{
      const source=safeHttpUrl(price.sourceUrl);
      return <div key={index} className="border-t border-[#E5E8EF] py-3"><p className="font-medium">{price.ticketName||kinds[price.priceKind]||price.priceKind}</p>{price.rawPriceText&&<p className="mt-1 whitespace-pre-line">{price.rawPriceText}</p>}{price.equipmentType&&<p>장비: {price.equipmentType}</p>}{typeof price.additionalConditions==='string'&&<p>{price.additionalConditions}</p>}{source&&<a href={source} target="_blank" rel="noopener noreferrer" className="underline">요금 원문 출처</a>}{price.verifiedAt&&<p>확인일 {price.verifiedAt.slice(0,10)}</p>}</div>;
    })}</details>}
  </section>;
}
