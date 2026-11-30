import type { ReactNode } from 'react';

const tones = {
  neutral: 'bg-slate-100 text-slate-700',
  success: 'bg-emerald-50 text-emerald-800',
  danger: 'bg-red-50 text-red-800',
};

export type StatusBadgeTone = keyof typeof tones;

export default function StatusBadge({ tone = 'neutral', children }: {
  tone?: StatusBadgeTone;
  children: ReactNode;
}) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>
      {children}
    </span>
  );
}
