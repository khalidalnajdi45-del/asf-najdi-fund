/** Reads Saudi bank SMS alerts (الراجحي، الأهلي، الإنماء، الرياض، البلاد، STC Bank…) pasted by the user.
 *  Runs entirely on the device — the message text is never sent anywhere. */
export type ParsedSms = { kind: 'income' | 'expense'; amount: number; date: string | null; merchant: string | null; guess: string | null; raw: string };

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const norm = (s: string) => s.replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ',').replace(/[\u200e\u200f\u061c]/g, '');
const money = (v: string) => Number(v.replace(/,/g, ''));

const AMOUNT = [
  /(?:مبلغ|المبلغ|بمبلغ|Amount|Amt)\s*[:：]?\s*(?:SAR|SR|ر\.?\s?س\.?|ريال)?\s*([\d,]+(?:\.\d{1,2})?)/i,
  /(?:SAR|SR|ر\.?\s?س\.?)\s*([\d,]+(?:\.\d{1,2})?)/i,
  /([\d,]+(?:\.\d{1,2})?)\s*(?:SAR|SR|ر\.?\s?س\.?|ريال|رس)\b/i,
  /([\d,]+(?:\.\d{1,2})?)\s*(?:SAR|SR|ريال)/i,
];
const INCOME = /(وارد|واردة|إيداع|ايداع|راتب|رواتب|استلام|استرداد|مسترد|إرجاع|ارجاع|credited|credit\b|deposit|received|incoming|salary|refund)/i;
const EXPENSE = /(شراء|مدفوعات|سداد|خصم|صادر|صادرة|سحب|POS|purchase|debit|paid|payment|withdraw|online|مدى|apple ?pay)/i;
// Labels must stand alone (not inside words like "Date" or "Total"), and the name runs to the end of its line.
const NB = '(?<![\\p{L}\\p{N}])';
const MERCHANT_COLON = new RegExp(`${NB}(?:اسم\\s*التاجر|التاجر|المتجر|الجهة|جهة|المستفيد|نقطة\\s*البيع|لدى|عند|في\\s*متجر|من\\s*متجر|من|merchant(?:\\s*name)?|at|from|to)\\s*[:：]\\s*([^\\n\\r;]{2,60})`, 'iu');
const MERCHANT_BARE = new RegExp(`${NB}(?:لدى|عند|at)\\s+([^\\n\\r;]{2,60})`, 'iu');
// Al Rajhi style: «لـtikka way» / «لـ: …» (the ـ is part of the label)
const MERCHANT_LI = new RegExp(`${NB}لـ+\\s*[:：]?\\s*([^\\n\\r;]{2,60})`, 'u');
// «… من ALWADI CAFE بواسطة …» — bare «من» only when a Latin name follows (Arabic «من» is too common).
const MERCHANT_MIN = new RegExp(`${NB}من\\s+([A-Za-z][^\\n\\r;]{1,59})`, 'u');
// Last resort: a line that is just a Latin name (no label, not the card/amount/date line).
const NOT_NAME = /(SAR|SR|ريال|mada|مدى|apple|pay|card|بطاقة|purchase|شراء|POS|amount|مبلغ|رصيد|balance|visa|master|atheer|أثير|حساب|account|\d{2}[:/.-]\d{2})/i;
function nameLine(t: string): string | null {
  for (const line of t.split(/[\n\r]+/).map(x => x.trim())) {
    if (line.length < 3 || line.length > 60 || NOT_NAME.test(line) || /[:：]/.test(line)) continue;
    if ((line.match(/[A-Za-z]/g)?.length ?? 0) >= 3) return line;
  }
  return null;
}
// Text that trails the name on the same line ("… on 30/11", "… بتاريخ …") — whole words followed by a date or amount.
const TAIL = /\s+(?:في|on|بتاريخ|التاريخ|date|بمبلغ|مبلغ|بقيمة|SAR|SR|ريال)(?=[\s:：.,،]|$)(?=[^\n]*\d)[\s\S]*$/iu;
const TAIL2 = /\s+(?:بواسطة|عبر|برقم|رقم|using|via|with\s+card)(?=[\s:：]|$)[\s\S]*$/iu;
const DATE = [/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/, /(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/];

const RULES: [RegExp, string][] = [
  [/(starbucks|ستاربكس|كافيه|كافي|كوف[يى]|كوفيه|cafe|café|caffe|caffè|coffee|coffe|kofe|koffee|قهو[ةه]|espresso|اسبريسو|latte|roastery|محامص|dunkin|دانكن|tim hortons|تيم هورتنز|barns|بارنز|dr\.? ?cafe|د\.? ?كيف|half million|هاف مليون|overdose|اوفردوز|brew ?92|arabica|ارابيكا|joffrey|جوفري|java time|جافا تايم|محمصة|roaster|specialty)/i, 'قهوة'],
  [/(مطعم|restaurant|mcdonald|ماكدونالدز|kfc|البيك|albaik|hunger|هنقر|jahez|جاهز|مرسول|marsool|toyou|كيتا|keeta|شاورما|burger|برجر|بيتزا|pizza|kudu|كودو|herfy|هرفي|shawarmer|شاورمر|maestro|مايسترو|domino|دومينوز|subway|صب واي|popeyes|بوبايز|texas|تكساس|al ?romansiah|الرومانسية|مندي|كبسة|grill|مشويات)/i, 'مطاعم'],
  [/(panda|بنده|هايبر|othaim|العثيم|danube|الدانوب|tamimi|التميمي|lulu|لولو|carrefour|كارفور|nesto|نستو|farm|المزرعة|بقالة|تموينات|nana|نعناع|ninja|نينجا|سوبرماركت|supermarket)/i, 'بقالة وتموين'],
  [/(aldrees|الدريس|sasco|ساسكو|petromin|بترومين|naft|نفط|محطة|petrol|fuel|وقود|بنزين|uber|اوبر|careem|كريم|parking|مواقف|سلامة|saher|ساهر)/i, 'مواصلات ووقود'],
  [/(stc|mobily|موبايلي|zain|زين|كهرباء|electric|مياه|water|internet|انترنت|فاتورة|سداد\s*فواتير|bill)/i, 'فواتير واتصالات'],
  [/(nahdi|النهدي|al-dawaa|الدواء|صيدلية|pharmacy|مستشفى|hospital|clinic|عيادة|مجمع طبي|dental)/i, 'صحة'],
  [/(noon|نون|amazon|امازون|jarir|جرير|extra|اكسترا|ikea|ايكيا|centrepoint|سنتربوينت|shein|شي ان|namshi|نمشي|zara|h&m|mall|مول)/i, 'تسوق وملابس'],
  [/(مدارس|مدرسة|school|جامعة|university|رسوم دراسية|tuition|academy|أكاديمية|دورة|course)/i, 'تعليم'],
  [/(إيجار|ايجار|rent|ejar|إيجار|عقار)/i, 'سكن وإيجار'],
  [/(flynas|ناس|flyadeal|طيران|saudia|السعودية للطيران|booking|airbnb|فندق|hotel|cinema|سينما|muvi|vox)/i, 'سفر وترفيه'],
  [/(راتب|رواتب|salary|payroll)/i, 'الراتب'],
];

function parseDate(t: string): string | null {
  let m = t.match(DATE[0]);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = t.match(DATE[1]);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return iso(y, +m[2], +m[1]); }
  return null;
}
function iso(y: number, mo: number, d: number) {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null; // ignore Hijri dates (14xx)
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const OTP = /(رمز التحقق|الرمز السري|رمز الدخول|كلمة المرور المؤقتة|كود|\bOTP\b|one[- ]?time|verification code|passcode|لا تشارك|do not share)/i;

export function parseSms(raw: string): ParsedSms | null {
  const t = norm(raw);
  if (OTP.test(t)) return null;   // one-time codes often quote the amount — the real transaction SMS follows
  // strip card / account numbers so they're never mistaken for the amount
  const clean = t.replace(/(?:بطاقة|البطاقة|card|حساب|الحساب|account|acc)\s*[:：]?\s*[*xX#\d\s-]{2,}/gi, ' ');
  let amount = 0;
  for (const re of AMOUNT) { const m = clean.match(re); if (m) { amount = money(m[1]); if (amount > 0) break; } }
  if (!(amount > 0)) return null;
  const kind: 'income' | 'expense' = INCOME.test(t) && !/(شراء|purchase|POS)/i.test(t) ? 'income' : EXPENSE.test(t) || !INCOME.test(t) ? 'expense' : 'income';
  const mm = t.match(MERCHANT_COLON) ?? t.match(MERCHANT_LI) ?? t.match(MERCHANT_BARE) ?? t.match(MERCHANT_MIN);
  let merchant = (mm?.[1] ?? nameLine(t))?.replace(TAIL, '').replace(TAIL2, '').replace(/[\s.,،:;-]+$/, '').trim() || null;
  if (merchant && /^[\d\s:/.-]+$/.test(merchant)) merchant = null;
  const guess = RULES.find(([re]) => re.test(t))?.[1] ?? null;
  return { kind, amount: Math.round(amount * 100) / 100, date: parseDate(t), merchant, guess: kind === 'income' && guess !== 'الراتب' ? null : guess, raw: raw.trim() };
}

/** Normalised merchant name used as the key of learned rules — must match public._pf_mkey() in SQL. */
export function merchantKey(m: string | null | undefined): string | null {
  const k = (m ?? '').toLowerCase().replace(/[0-9٠-٩#*_./\\:+-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return k || null;
}

/** Several messages pasted at once: split on blank lines (or repeated headers). */
export function parseMany(text: string): ParsedSms[] {
  return text.split(/\n\s*\n+/).map(x => x.trim()).filter(Boolean).map(parseSms).filter((x): x is ParsedSms => !!x);
}
