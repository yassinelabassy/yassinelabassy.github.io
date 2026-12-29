import React from 'react';

import { NavLink } from 'react-router-dom';

import { EmptyHint, Icon, SectionCard, allCharges, allInvoices, allPayments, customerBalance, customerNamesOf, money, norm, useLiveItems } from '../shared';

type Bucket = { key: 'b30' | 'b60' | 'b90' | 'old'; label: string; total: number; count: number };

// تواريخنا متخزنة 2026/12/28 أو 2026-12-28، الاتنين لازم يتقروا
const dayParts = (value: string) => String(value || '').replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).split(/[^\d]+/).filter(Boolean).map(Number);

const daysBetween = (from: string, to: Date) => {
    const parts = dayParts(from);
    if (parts.length < 3 || !parts[0]) return 0;
    const then = new Date(parts[0], parts[1] - 1, parts[2]);
    if (Number.isNaN(then.getTime())) return 0;
    return Math.max(0, Math.floor((to.getTime() - then.getTime()) / 86400000));
};

type Piece = { amount: number; date: string; dateText: string; kind: 'invoice' | 'charge' };

export function AgeingPage() {
    const invoices = allInvoices(useLiveItems('invoices'));
    const payments = allPayments(useLiveItems('payments'));
    const charges = allCharges(useLiveItems('charges'));
    const returns = useLiveItems('returns');
    const customers = useLiveItems('customers');
    const today = new Date();

    // نفس حساب الرئيسية وشاشة الفاتورة: رصيد آخر فاتورة + المستحقات اللي مش على فاتورة − المرتجع − السداد الحر.
    // كل جزء بياخد عمره من تاريخه هو: الفاتورة من تاريخها، والمستحق من تاريخ تسجيله.
    const data = React.useMemo(() => {
        const names = customerNamesOf(invoices, charges, returns, customers);
        const rows: { name: string; amount: number; days: number; oldestText: string; pieces: number; invoices: number; bucketTotals: { days: number; amount: number }[] }[] = [];
        for (const name of names) {
            const info = customerBalance(invoices, payments, charges, returns, name);
            if (!(info.total > 0)) continue;
            const pieces: Piece[] = [];
            if (info.invoice > 0) pieces.push({ amount: info.invoice, date: String(info.last?.date || ''), dateText: String(info.last?.dateText || info.last?.date || ''), kind: 'invoice' });
            for (const charge of info.openCharges) pieces.push({ amount: Number(charge.amount) || 0, date: String(charge.date || ''), dateText: String(charge.dateText || charge.date || ''), kind: 'charge' });
            // المرتجع والسداد اللي من غير فاتورة بيقلّلوا الأقدم الأول
            let cut = Math.round((info.credit + info.chargesPaid) * 100) / 100;
            pieces.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
            for (const piece of pieces) {
                if (cut <= 0) break;
                const take = Math.min(piece.amount, cut);
                piece.amount = Math.round((piece.amount - take) * 100) / 100;
                cut = Math.round((cut - take) * 100) / 100;
            }
            const live = pieces.filter((piece) => piece.amount > 0);
            // فرق التقريب لو حصل بيتحط على الأقدم، عشان المجموع يساوي رقم الرئيسية بالحرف
            const sum = Math.round(live.reduce((total, piece) => total + piece.amount, 0) * 100) / 100;
            const diff = Math.round((info.total - sum) * 100) / 100;
            if (diff !== 0) {
                if (live.length > 0) live[0].amount = Math.round((live[0].amount + diff) * 100) / 100;
                else live.push({ amount: info.total, date: '', dateText: '', kind: 'charge' });
            }
            const days = live.reduce((most, piece) => Math.max(most, daysBetween(piece.date, today)), 0);
            const oldest = live.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0];
            rows.push({
                bucketTotals: live.map((piece) => ({ days: daysBetween(piece.date, today), amount: piece.amount })),
                name,
                amount: Math.round(live.reduce((total, piece) => total + piece.amount, 0) * 100) / 100,
                days,
                oldestText: oldest?.dateText || 'من غير تاريخ',
                pieces: live.length,
                invoices: live.filter((piece) => piece.kind === 'invoice').length,
            });
        }
        const list = rows.sort((a, b) => b.amount - a.amount);
        const buckets: Bucket[] = [
            { key: 'b30', label: '٠ – ٣٠ يوم', total: 0, count: 0 },
            { key: 'b60', label: '٣١ – ٦٠ يوم', total: 0, count: 0 },
            { key: 'b90', label: '٦١ – ٩٠ يوم', total: 0, count: 0 },
            { key: 'old', label: 'أكتر من ٩٠ يوم', total: 0, count: 0 },
        ];
        // كل بند على حدة بيروح شريحته بتاريخه: الفاتورة بتاريخها والمستحق بتاريخ تسجيله
        for (const row of list) {
            const mine = new Set<string>();
            for (const piece of row.bucketTotals) {
                const bucket = piece.days <= 30 ? buckets[0] : piece.days <= 60 ? buckets[1] : piece.days <= 90 ? buckets[2] : buckets[3];
                bucket.total = Math.round((bucket.total + piece.amount) * 100) / 100;
                if (!mine.has(bucket.key)) { mine.add(bucket.key); bucket.count += 1; }
            }
        }
        const total = Math.round(list.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;
        return { list, buckets, total };
    }, [invoices, payments, charges, returns, customers, today]);

    return (
        <>
            <div className="ds-hero is-light">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="clock" size={22} /></span>
                    <span className="ds-hero-chip">{`${data.list.length} عميل عليه فلوس`}</span>
                </div>
                <p className="ds-hero-title">{`${money(data.total)} ج.م`}</p>
                <p className="ds-hero-sub">فلوس لسه ما اتحصّلتش، مقسومة على حسب عمر الدين.</p>
            </div>

            <SectionCard title="الأعمار" chip={`${data.list.length} عميل`} lead="الأقدم الأول في العمود، والمبلغ الأكبر الأول في القايمة.">
                <div className="ds-age-grid">
                    {data.buckets.map((bucket) => (
                        <div className={`ds-age-box${bucket.key === 'old' ? ' is-old' : ''}`} key={bucket.key}>
                            <span className="ds-age-label">{bucket.label}</span>
                            <b className="ds-age-value">{`${money(bucket.total)} ج.م`}</b>
                            <span className="ds-age-count">{`${bucket.count} عميل`}</span>
                        </div>
                    ))}
                </div>

                {data.list.length === 0 && <EmptyHint text="مفيش فلوس متأخرة على حد. تمام." />}

                {data.list.length > 0 && (
                    <div className="ds-pl">
                        {data.list.map((row) => (
                            <NavLink className="ds-pl-card is-age" key={row.name} to={`/statement?name=${encodeURIComponent(row.name)}`}>
                                <div className="ds-age-row">
                                    <div className="ds-age-main">
                                        <b className="ds-pl-name">{row.name}</b>
                                        <small className="ds-age-meta">{`أقدم دين ${row.oldestText} · ${row.days} يوم · ${row.invoices === 0 ? (row.pieces === 1 ? 'مستحق واحد' : `${row.pieces} مستحقات`) : row.invoices === 1 ? 'فاتورة واحدة' : row.invoices === 2 ? 'فاتورتين' : `${row.invoices} فواتير`}${row.invoices > 0 && row.pieces > row.invoices ? ` + ${row.pieces - row.invoices} مستحق` : ''}`}</small>
                                    </div>
                                    <div className="ds-age-nums">
                                        <b dir="ltr">{`${money(row.amount)} ج.م`}</b>
                                        <small>{row.days > 90 ? 'متأخر جدًا' : row.days > 60 ? 'متأخر' : row.days > 30 ? 'اتأخر شوية' : 'جديد'}</small>
                                    </div>
                                </div>
                            </NavLink>
                        ))}
                    </div>
                )}
            </SectionCard>

            <NavLink className="ds-catall" to="/">
                <span className="ds-catall-label">رجوع للرئيسية</span>
            </NavLink>
        </>
    );
}

export default AgeingPage;
