#!/bin/bash
# بوّابة أمان: البيلد المنشور ممنوع يكون فيه بيانات عملاء أو موردين أو مشتريات أو مخزون أو سجل أسعار.
# بيشتغل على dist/ بعد vite build، ولو لقى أي حاجة بيرجع بكود 1.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
if [ ! -d dist ]; then echo "dist/ مش موجود — اعمل build الأول"; exit 1; fi

check() { # $1 = label, $2 = grep pattern
  local hits
  hits=$(grep -rl -- "$2" dist/ 2>/dev/null | head -5)
  if [ -n "$hits" ]; then
    echo "FAIL: $1 لقيت له أثر في: $hits"
    fail=1
  else
    echo "ok: $1"
  fi
}

check "أسماء عملاء" "محمد النيل\|سعد سودان\|صبري دعله\|شكري عمار\|محمد جلوه\|ايمن حسين\|سمير جلو\|الشيخ/عبد القادر"
check "أرقام موبايلات" "+201[0-9]\{9\}"
check "فواتير مشتريات" "PUR-2026-"
check "موردين (ids)" "sup-mohamed-ibrahim\|sup-zaftawy-adi\|sup-el-rawil"
check "سطور مخزون" "المتاح [0-9]* · الحد الأدنى"
check "سجل أسعار" "item-mxay7k3xw9un\|تحديث أسعار 5 ديسمبر"
# فحص على ملفات الداتا بس (الكتالوج ونسخة الترحيل) — الكود فيه كلمات زي «جملة» كنص واجهة
check_data() { # $1 = label, $2 = grep pattern
  local hits
  hits=$(grep -l -- "$2" dist/assets/seed-public-*.js dist/assets/legacy-baseline-*.js 2>/dev/null | head -5)
  if [ -n "$hits" ]; then
    echo "FAIL: $1 لقيت له أثر في: $hits"
    fail=1
  else
    echo "ok: $1"
  fi
}

# أسعار: ممنوع أي سعر في أي ملف منشور (كانت بتتسرّب من seed-public وlegacy-baseline)
# البيلد مضغوط فالمفاتيح بتبقى من غير علامات: price:"370" — عشان كده بنفحص الشكلين
PRICE='"price":"[1-9]\|price:"[1-9]\|price:"0\.[0-9]'
JOMLA='جملة [1-9]'
SHIRA='شراء [1-9]'
RAW='"wholesale":[0-9]\|wholesale:"[0-9]\|"retail":[0-9]\|retail:"[0-9]\|"price_color":"[0-9]\|price_color:"[0-9]'
check "أسعار قطاعي (price)" "$PRICE"
check "أسعار جملة" "$JOMLA"
check "أسعار شراء" "$SHIRA"
check "حقول أسعار خام" "$RAW"
check_data "أسعار في ملفات الداتا" "$PRICE\|$JOMLA\|$SHIRA\|$RAW"
# موردين: ممنوع أي صف مورد في البيلد (الكتالوج بيحمل أسماء الأقسام بس، مش سجلات الموردين)
check "صفوف موردين" 'suppliers:\[{\|"suppliers":\[{'
check "صفوف عملاء" 'customers:\[{\|"customers":\[{'
check "صفوف مخزون" 'stock:\[{\|"stock":\[{'
check "فواتير/مدفوعات" 'purchases:\[{\|"purchases":\[{'
check_data "تليفونات في ملفات الداتا" '01[0-9]\{9\}'

# المنتجات لازم تكون موجودة، وإلا البيلد فاضي غلط
if ! grep -rq '"p0001"' dist/; then echo "FAIL: الكتالوج نفسه مش موجود في البيلد"; fail=1; else echo "ok: الكتالوج موجود"; fi

if [ "$fail" -ne 0 ]; then
  echo "== البيلد فيه بيانات خاصة — ممنوع ينتشر."
  exit 1
fi
echo "== البيلد نضيف: كتالوج وأقسام بس."
