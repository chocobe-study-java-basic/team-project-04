import { ChevronLeft, ChevronRight } from 'lucide-react';
import { placeSecondaryButton } from '@/domains/admin/components/adminPlaceStyles';

export default function NoticePagination({ label, page, size, total, onPageChange }: {
  label: string;
  page: number;
  size: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const pageCount = Math.ceil(total / size);
  if (pageCount < 2) return null;

  return (
    <nav aria-label={label} className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      <button type="button" className={placeSecondaryButton} disabled={page === 0} onClick={() => onPageChange(page - 1)}>
        <ChevronLeft size={16} aria-hidden /> 이전
      </button>
      <span>{page + 1} / {pageCount} 페이지</span>
      <button type="button" className={placeSecondaryButton} disabled={page + 1 >= pageCount} onClick={() => onPageChange(page + 1)}>
        다음 <ChevronRight size={16} aria-hidden />
      </button>
    </nav>
  );
}
