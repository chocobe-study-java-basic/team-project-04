// @vitest-environment jsdom
import '../../../../tests/setup-dom';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import PasswordStrength from './PasswordStrength';
it('숫자·특수문자를 새 필수 조건으로 만들지 않고 실제 길이 규칙을 표시한다',()=>{
  const view=render(<PasswordStrength password="abcdefgh"/>);
  expect(screen.getByText('8~64자 충족')).toBeTruthy();
  expect(screen.getByText('숫자·특수문자 조합 권장 (선택)')).toBeTruthy();
  view.rerender(<PasswordStrength password="abc"/>);
  expect(screen.getByText('8~64자 필수')).toBeTruthy();
});
