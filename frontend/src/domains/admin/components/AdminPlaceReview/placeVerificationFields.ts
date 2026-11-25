import type { PlaceVerificationInput } from '../../types/adminPlace.type';

export const placeVerificationFields = new Map([
  ['name', '장소명'],
  ['nameAlias', '별칭'],
  ['region', '지역'],
  ['address', '주소'],
  ['coordinates', '좌표'],
  ['description', '소개'],
  ['homepage', '공식 홈페이지'],
  ['activities', '종목'],
  ['environmentType', '실내외 구분'],
  ['seasons', '시즌'],
]);

export function readPlaceVerification(form: FormData): PlaceVerificationInput | string {
  const url = String(form.get('sourceUrl') ?? '').trim();
  const verifiedOn = String(form.get('verifiedOn') ?? '');
  const checked = form.getAll('verifiedFields');
  const verifiedFields = [...placeVerificationFields.keys()].filter(key => checked.includes(key));
  if (!url || !verifiedOn || verifiedFields.length === 0) {
    return '출처를 기록하려면 확인 항목, URL과 확인일을 모두 입력해 주세요.';
  }
  if (!/^https?:\/\//i.test(url)) {
    return '출처 URL은 http:// 또는 https://로 시작해야 해요.';
  }
  if (verifiedFields.join(',').length > 50) {
    return '한 출처에 저장할 수 있는 확인 항목 수를 초과했어요. 일부 항목을 해제해 주세요.';
  }
  return { url, verifiedOn, verifiedFields };
}
