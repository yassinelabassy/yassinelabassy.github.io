import React from 'react';

import { NavLink } from 'react-router-dom';

import { EmptyHint, Icon, SectionCard, allInvoices, allPayments, money, norm, useLiveItems } from '../shared';

type Bucket = { key: 'b30' | 'b60' | 'b90' | 'old'; label: string; total: number; count: number };

const daysBetween = (from: string, to: Date) => {
    const parts = String(from || '').split('-').map(Number);
    if (parts.length < 3 || !parts[0]) return 0;
    const then = new Date(parts[0], parts[1] - 1, parts[2]);
    return Math.max(0, Math.floor((to.getTime() - then.getTime()) / 86400000));
};

export function AgeingPage() {
    const invoices = allInvoices(useLiveItems('invoices'));
    const payments = allPayments(useLiveItems('payments'));
    const today = new Date();

    const data = React.useMemo(() => {
        const sales = invoices.filter((inv) => inv.direction !== 'purchase');
        const rows = new Map<string, { name: string; phone: string; amount: number; oldest: string; oldestText: string; days: number; invoices: number }>();
        for (const inv of sales) {
            const paidOnInvoice = Number(inv.paid) || 0;
            const later = payments
                .filter((p) => norm(p.customer) === norm(inv.customer) && p.after === String(inv.number || ''))
                .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
            const unpaid = Math.round(((Number(inv.net) || 0) - paidOnInvoice - later) * 100) / 100;
            if (!(unpaid > 0)) continue;
            const key = norm(inv.customer);
            const days = daysBetween(String(inv.date ?? ''), today);
            const current = rows.get(key);
            if (!current) {
                rows.set(key, { name: inv.customer || 'بدون اسم', phone: inv.phone || '', amount: unpaid, oldest: String(inv.date ?? ''), oldestText: inv.dateText || String(inv.date ?? ''), days, invoices: 1 });
            } else {
                current.amount = Math.round((current.amount + unpaid) * 100) / 100;
                current.invoices += 1;
                if (days > current.days) { current.days = days; current.oldest = String(inv.date ?? ''); current.oldestText = inv.dateText || String(inv.date ?? ''); }
            }
        }
        const list = [...rows.values()].sort((a, b) => b.amount - a.amount);
        const buckets: Bucket[] = [
            { key: 'b30', label: '٠ – ٣٠ يوم', total: 0, count: 0 },
            { key: 'b60', label: '٣١ – ٦٠ يوم', total: 0, count: 0 },
            { key: 'b90', label: '٦١ – ٩٠ يوم', total: 0, count: 0 },
            { key: 'old', label: 'أكتر من ٩٠ يوم', total: 0, count: 0 },
        ];
        for (const row of list) {
            const bucket = row.days <= 30 ? buckets[0] : row.days <= 60 ? buckets[1] : row.days <= 90 ? buckets[2] : buckets[3];
            bucket.total = Math.round((bucket.total + row.amount) * 100) / 100;
            bucket.count += 1;
        }
        const total = Math.round(list.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;
        return { list, buckets, total };
    }, [invoices, payments]);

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
                                        <small className="ds-age-meta">{`أقدم فاتورة ${row.oldestText} · ${row.days} يوم · ${row.invoices === 1 ? 'فاتورة واحدة' : row.invoices === 2 ? 'فاتورتين' : `${row.invoices} فواتير`}`}</small>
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
