import type { PlaceEvidence } from './CategoryPlaceDetails';
export function cleanPriceText(text:string) {
  return text.replace(/\s*·?\s*적용 기간\s*미확인\s*~\s*미확인/g,'').trim();
}
type Row={group:string;unit:string;day:string;amount:number};
export function parseCompactPrices(item:PlaceEvidence):Row[]|null {
  const text=cleanPriceText(item.text);
  const result:Row[]=[];
  for(const segment of text.split(/\s*;\s*/)) {
    const head=/^(.*?)\b(\d+(?:\s*\/\s*\d+)+)\s*시간\s*(.*)$/.exec(segment);
    if(!head)return null;
    const hours=head[2].split(/\s*\/\s*/);
    const body=head[3];
    const matches=[...body.matchAll(/(?:(주중|평일|주말(?:·공휴일)?|공휴일)\s*)?(\d[\d,]*(?:\s*\/\s*\d[\d,]*)+)\s*원/g)];
    if(!matches.length)return null;
    const remaining=body.replace(/(?:(주중|평일|주말(?:·공휴일)?|공휴일)\s*)?(\d[\d,]*(?:\s*\/\s*\d[\d,]*)+)\s*원/g,'').replace(/정상가|[\s,]/g,'');
    if(remaining)return null;
    for(const match of matches) {
      const amounts=match[2].split(/\s*\/\s*/).map(value=>Number(value.replaceAll(',','')));
      if(amounts.length!==hours.length||amounts.some(value=>!Number.isFinite(value)))return null;
      const label=match[1]??(/주말/.test(item.label)?'주말':/평일|주중/.test(item.label)?'평일':'요금');
      hours.forEach((hour,index)=>result.push({group:/추가/.test(head[1])?'모바일 추가 시간':'리프트 이용권',unit:`${hour}시간`,day:label==='주중'?'평일':label,amount:amounts[index]}));
    }
  }
  return result;
}
export default function CompactPriceTable({items}:{items:PlaceEvidence[]}) {
  const rows=items.flatMap(item=>parseCompactPrices(item)??[]);
  const groups=[...new Set(rows.map(row=>row.group))];
  if(!rows.length)return null;
  return <div className="space-y-5">{groups.map(group=>{
    const groupRows=rows.filter(row=>row.group===group);
    const days=[...new Set(groupRows.map(row=>row.day))];
    const units=[...new Set(groupRows.map(row=>row.unit))];
    return <section key={group} className="rounded-2xl border border-[#E5E8EF] bg-white p-4 sm:p-5"><h3 className="mb-4 text-lg font-semibold text-[#182238]">{group}</h3><div className="overflow-x-auto"><table className="w-full min-w-[260px] table-fixed text-center text-sm leading-6"><caption className="sr-only">{group} 시간별·요일별 요금</caption><thead><tr className="bg-[#F5F6F8] text-[#637188]"><th scope="col" className="rounded-l-lg px-2 py-3 text-left">이용시간</th>{days.map(day=><th key={day} scope="col" className="px-2 py-3 last:rounded-r-lg">{day}</th>)}</tr></thead><tbody>{units.map(unit=><tr key={unit} className="border-b border-[#E5E8EF] last:border-0"><th scope="row" className="px-2 py-3 text-left font-medium">{unit}</th>{days.map(day=>{
      const amounts=[...new Set(groupRows.filter(row=>row.unit===unit&&row.day===day).map(row=>row.amount))];
      return <td key={day} className="px-2 py-3 text-[#5942FF]">{amounts.map(amount=><span key={amount} className="block whitespace-nowrap font-semibold tabular-nums">{amount.toLocaleString()}원</span>)}</td>;
    })}</tr>)}</tbody></table></div></section>;
  })}</div>;
}
