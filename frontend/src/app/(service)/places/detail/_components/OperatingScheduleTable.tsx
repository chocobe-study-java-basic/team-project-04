import type { PlaceEvidence } from './CategoryPlaceDetails';

const day = '(일반 운영|야간 운영 시|\\d{1,2}월\\s*[~〜–-]\\s*\\d{1,2}월|평일|주말(?:\\s*(?:및|·|/|ㆍ)\\s*공휴일)?|공휴일|주간|야간)';
const time = '\\d{1,2}:\\d{2}';
export function readOperatingSchedule(text: string) {
  text=text.replace(/\[(평일|주말)\]\s*-?\s*/g,'$1 ');
  if(/야간 운영시/.test(text)&&/^\s*-?\s*\d/.test(text)) text=text.replace(/^\s*-?\s*/, '일반 운영 ').replace(/-?\s*야간 운영시/g,'야간 운영 시 ');
  const columns = [...text.matchAll(new RegExp(`${day}\\s*[:：]?\\s*(${time}\\s*[~〜–-]\\s*${time})`, 'g'))].map(match => ({
    label: match[1].replace(/\s*및\s*|\s*[·ㆍ/]\s*/g, '·'), hours: match[2], departures: [] as string[],
  }));
  if (columns.length < 2 || new Set(columns.map(column => column.label)).size !== columns.length) return null;
  const departureRegex = new RegExp(`${day}\\s*출발\\s*(?:\\((\\d+)회\\))?\\s*[:：]\\s*(${time}(?:\\s*[/,]\\s*${time})*)`, 'g');
  const departureMatches = [...text.matchAll(departureRegex)];
  for (const match of departureMatches) {
    const label = match[1].replace(/\s*및\s*|\s*[·ㆍ/]\s*/g, '·');
    const column = columns.find(column => column.label === label);
    const departures = match[3].split(/\s*[/,]\s*/);
    if (!column || (match[2] && Number(match[2]) !== departures.length) || column.departures.length) return null;
    column.departures = departures;
  }
  // Preserve every unparsed condition; never drop safety notes or season qualifications.
  const remainder = text.replace(new RegExp(`${day}\\s*[:：]?\\s*(${time}\\s*[~〜–-]\\s*${time})`, 'g'), '')
    .replace(new RegExp(departureRegex.source, 'g'), '').replace(/^[\s※*\-/;:：]+|[\s※*\-/;:：]+$/g, '').trim();
  const preparations=[...remainder.matchAll(/준비시간\s*(\d{1,2}:\d{2}\s*[~–-]\s*\d{1,2}:\d{2})/g)].map(match=>match[1]);
  const preparation=preparations.length===columns.length?preparations:[];
  const remaining=preparation.length?remainder.replace(/준비시간\s*\d{1,2}:\d{2}\s*[~–-]\s*\d{1,2}:\d{2}/g,'').replace(/[\s-]/g,''):remainder;
  return { columns, remainder:remaining, preparation };
}
export default function OperatingScheduleTable({ items }: { items: PlaceEvidence[] }) {
  const item = items.find(item => /시간|운행/.test(item.label) && readOperatingSchedule(item.text));
  if (!item) return null;
  const schedule = readOperatingSchedule(item.text)!;
  const rest = items.find(item => item.label === '휴무일');
  const maxDepartures = Math.max(...schedule.columns.map(column => column.departures.length));
  return <section className="rounded-2xl border border-[#E5E8EF] bg-white p-4 sm:p-5" aria-labelledby="operating-schedule-heading">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 id="operating-schedule-heading" className="text-lg font-semibold text-[#182238]">이용시간표</h3>{rest?.text && <span className="rounded-lg bg-[#F3F0FF] px-3 py-1.5 text-xs font-semibold text-[#5942FF]">{rest.text}</span>}</div>
    <div className="overflow-x-auto"><table className="w-full min-w-[280px] table-fixed border-collapse text-center text-sm leading-6">
      <caption className="sr-only">요일별 운영시간 및 출발 회차 비교</caption>
      <thead><tr className="bg-[#F5F6F8] text-[#637188]"><th scope="col" className="w-[24%] rounded-l-lg px-2 py-3 text-left font-semibold">구분</th>{schedule.columns.map((column,index)=><th key={column.label} scope="col" className={`px-2 py-3 font-semibold ${index===schedule.columns.length-1?'rounded-r-lg':''}`}>{column.label}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row" className="px-2 py-4 text-left font-semibold text-[#182238]">운영시간</th>{schedule.columns.map(column=><td key={column.label} className="px-2 py-3 text-sm sm:text-[15px] font-semibold text-[#182238] [overflow-wrap:anywhere]">{column.hours}</td>)}</tr>
        {schedule.preparation.length>0&&<tr className="border-t border-[#E5E8EF]"><th scope="row" className="px-2 py-3 text-left font-medium text-[#637188]">준비시간</th>{schedule.preparation.map((value,index)=><td key={index} className="px-2 py-3 tabular-nums">{value}</td>)}</tr>}
        {maxDepartures>0&&<tr className="bg-[#F3F0FF] font-semibold text-[#5942FF]"><th scope="row" className="px-2 py-2 text-left">출발 횟수</th>{schedule.columns.map(column=><td key={column.label} className="px-2 py-2">{column.departures.length?`하루 ${column.departures.length}회`:'—'}</td>)}</tr>}
        {Array.from({length:maxDepartures},(_,index)=><tr key={index} className="border-b border-[#E5E8EF]"><th scope="row" className="px-2 py-3 text-left font-normal text-[#637188]">{index+1}회차</th>{schedule.columns.map(column=><td key={column.label} className="px-2 py-3 font-medium tabular-nums text-[#182238]">{column.departures[index]??'—'}</td>)}</tr>)}
      </tbody>
    </table></div>
    {schedule.remainder&&<p className="mt-3 whitespace-pre-line text-xs leading-6 text-[#637188]">{schedule.remainder}</p>}
  </section>;
}
