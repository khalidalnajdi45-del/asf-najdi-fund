import { describe, expect, it } from 'vitest';
import { parseSms, merchantKey } from '../src/lib/bank-sms';

describe('merchant names are kept whole', () => {
  const cases: [string, string, string | null][] = [
    ['شراء عبر نقاط البيع\nبطاقة: 1234;مدى-ابل باي\nمبلغ: SAR 18\nلدى: BARNS COFFEE\nفي: 25-11-30 14:02', 'BARNS COFFEE', 'قهوة'],
    ['شراء\nمبلغ: 21 SAR\nلدى:HAQ ALMONTAZAH\nفي:30/11/26 12:24', 'HAQ ALMONTAZAH', null],
    ['Purchase\nCard: **1234\nAmount: SAR 32.00\nAt: DAR ALNAKHEEL ON THE CORNER\nDate: 20/11/26', 'DAR ALNAKHEEL ON THE CORNER', null],
    ['POS Purchase SAR 14.00 at SHARQ CAFE on 27/11/2026', 'SHARQ CAFE', 'قهوة'],
    ['شراء انترنت\nبطاقة ائتمانية: **55\nمن: THOBE ALSARAH\nمبلغ: 120 ريال', 'THOBE ALSARAH', null],
    ['شراء بمبلغ 16 ريال لدى كوفى الوادي في 2026-11-30', 'كوفى الوادي', 'قهوة'],
    ['Purchase SAR 9 at NAPOLI DATE PALM', 'NAPOLI DATE PALM', null],
  ];
  for (const [sms, name, cat] of cases) it(name, () => {
    const p = parseSms(sms)!;
    expect(p.merchant).toBe(name);
    if (cat) expect(p.guess).toBe(cat);
  });
  it('key ignores digits and punctuation', () => expect(merchantKey('BARNS COFFEE #12')).toBe('barns coffee'));
});

describe('other bank formats', () => {
  const cases: [string, string][] = [
    ['عملية شراء عبر نقاط البيع بمبلغ 20.00 ريال من ALWADI CAFE بواسطة بطاقة مدى رقم ****1234 في 30-11-2026', 'ALWADI CAFE'],
    ['شراء\nعبر:*1234;مدى أثير\nبـ:20 SAR\nلدى:AL WADI COFFEE\n30/11/26 23:27', 'AL WADI COFFEE'],
    ['شراء عبر الإنترنت\nالمبلغ: 20 SAR\nالجهة: HUNGERSTATION\nالتاريخ: 2026-11-30', 'HUNGERSTATION'],
    ['شراء POS\n20.00 SAR\nALWADI RESTAURANT\nمدى *1234\n30/11 23:27', 'ALWADI RESTAURANT'],
  ];
  for (const [sms, name] of cases) it(name, () => expect(parseSms(sms)!.merchant).toBe(name));
});

it('Al Rajhi «لـ» format', () => {
  const p = parseSms('شراء PoS\nعبر:8187;مدى-ابل باي\nبـSAR 20\nلـtikka way\n؜1/12/26 23:28')!;
  expect(p).toMatchObject({ kind: 'expense', amount: 20, merchant: 'tikka way', date: '2026-12-01' });
  expect(parseSms('شراء PoS\nعبر:8187;مدى-ابل باي\nبـSAR 15\nلـALWADI COFFEE\n1/12/26 09:10')!).toMatchObject({ merchant: 'ALWADI COFFEE', guess: 'قهوة' });
});
