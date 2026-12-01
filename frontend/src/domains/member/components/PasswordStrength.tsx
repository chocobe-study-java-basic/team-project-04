// Lucian UX/UI Prompt #404 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#404
import { Check, Circle } from 'lucide-react';
export default function PasswordStrength({ password }: { password: string }) {
  const validLength = password.length >= 8 && password.length <= 64;
  const score = password ? Math.min(4, 1 + Number(validLength) + Number(/\d/.test(password)) + Number(/[^A-Za-z0-9\s]/.test(password))) : 0;
  return <div className="auth-strength -mt-2" data-level={score}>
    <div className="flex items-center gap-3"><div className="flex flex-1 gap-1" aria-hidden="true">{[1,2,3,4].map(level=><i key={level} className={level<=score?'is-on':''}/>)}</div><span className="text-xs text-[var(--ux-ink-2)]">{score?['','낮음','보통','좋음','높음'][score]:'비밀번호 강도'}</span></div>
    <ul className="mt-3 space-y-2 text-xs text-[var(--ux-ink-2)]"><li className="flex items-center gap-2">{validLength?<Check size={16} aria-hidden="true"/>:<Circle size={16} aria-hidden="true"/>}8~64자 {validLength?'충족':'필수'}</li><li>숫자·특수문자 조합 권장 (선택)</li></ul>
  </div>;
}
