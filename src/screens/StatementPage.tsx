import React from 'react';

import { NavLink, useSearchParams } from 'react-router-dom';

import { EmptyHint, Icon, SectionCard, allCharges, allInvoices, allPayments, money, norm, parseInvoice, useLiveItems } from '../shared';

type Row = { key: string; date: string; dateText: string; kind: 'invoice' | 'payment' | 'return' | 'charge'; label: string; ref: string; debit: number; credit: number; balance: number };

const monthKey = (date: string) => String(date || '').slice(0, 7);

export function StatementPage() {
    const [params] = useSearchParams();
    const name = params.get('name') || '';
    const [period, setPeriod] = React.useState<'month' | 'last' | 'all'>('all');
    const [note, setNote] = React.useState('');
    const invoices = allInvoices(useLiveItems('invoices'));
    const payments = allPayments(useLiveItems('payments'));
    const returns = useLiveItems('returns');
    const charges = allCharges(useLiveItems('charges'));

    const customer = invoices.find((inv) => norm(inv.customer) === norm(name));
    const phone = customer?.phone || '';

    const today = new Date();
    const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const lastDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const lastMonth = `${lastDate.getFullYear()}-${String(lastDate.getMonth() + 1).padStart(2, '0')}`;
    const inPeriod = (date: string) => (period === 'all' ? true : monthKey(date) === (period === 'month' ? thisMonth : lastMonth));

    const data = React.useMemo(() => {
        const mine = invoices.filter((inv) => norm(inv.customer) === norm(name) && inv.direction !== 'purchase');
        const pay = payments.filter((p) => norm(p.customer) === norm(name) && !p.supplier);
        const rets = returns
            .map((row, index) => ({ row, index }))
            .filter((entry) => norm(String(entry.row.customer ?? entry.row.title ?? '')) === norm(name));

        // كل الحركات بترتيب التاريخ، والرصيد الجاري بيتحسب على الكل وبعدين بيتفلتر على الفترة
        type Move = { date: string; dateText: string; kind: 'invoice' | 'payment' | 'return'; label: string; ref: string; debit: number; credit: number };
        const moves: Move[] = [];
        for (const inv of mine) {
            moves.push({ date: String(inv.date ?? ''), dateText: inv.dateText || String(inv.date ?? ''), kind: 'invoice', label: `فاتورة ${inv.kind === 'wholesale' ? 'جملة' : 'قطاعي'}`, ref: inv.number || '', debit: Number(inv.net) || 0, credit: 0 });
            const paid = Number(inv.paid) || 0;
            if (paid > 0) moves.push({ date: String(inv.date ?? ''), dateText: inv.dateText || String(inv.date ?? ''), kind: 'payment', label: 'دفعة على الفاتورة', ref: inv.number || '', debit: 0, credit: paid });
        }
        // مبالغ مضافة من غير فاتورة: بتيجي كحركة عليها وبتقل بالسداد
        for (const charge of charges.filter((c) => norm(c.customer) === norm(name))) {
            moves.push({ date: String(charge.date ?? ''), dateText: String(charge.dateText || charge.date || ''), kind: 'charge', label: 'مبلغ مضاف', ref: String(charge.note ?? ''), debit: Number(charge.amount) || 0, credit: 0 });
        }
        for (const p of pay) {
            moves.push({ date: String(p.date ?? ''), dateText: p.dateText || String(p.date ?? ''), kind: 'payment', label: 'سداد', ref: p.after || '', debit: 0, credit: Number(p.amount) || 0 });
        }
        for (const entry of rets) {
            const amount = Number(entry.row.amount ?? entry.row.price ?? 0) || 0;
            moves.push({ date: String(entry.row.date ?? ''), dateText: String(entry.row.dateText ?? entry.row.date ?? ''), kind: 'return', label: 'مرتجع', ref: String(entry.row.detail ?? ''), debit: 0, credit: amount });
        }
        moves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        let balance = 0;
        const all: Row[] = moves.map((move, index) => {
            balance = Math.round((balance + move.debit - move.credit) * 100) / 100;
            return { key: `${move.kind}-${index}-${move.ref}`, date: move.date, dateText: move.dateText, kind: move.kind, label: move.label, ref: move.ref, debit: move.debit, credit: move.credit, balance };
        });
        const shown = all.filter((row) => inPeriod(row.date));
        const opening = all.length > 0 && shown.length > 0 ? Math.round((shown[0].balance - shown[0].debit + shown[0].credit) * 100) / 100 : 0;
        const closing = shown.length > 0 ? shown[shown.length - 1].balance : opening;
        const totalSales = all.reduce((sum, row) => sum + row.debit, 0);
        const totalPaid = all.reduce((sum, row) => sum + row.credit, 0);
        return { all, shown, opening, closing, totalSales, totalPaid };
    }, [invoices, payments, returns, charges, name, period, thisMonth, lastMonth]);

    const shareText = [
        `كشف حساب — ${name || 'عميل'}`,
        phone ? `تليفون: ${phone}` : '',
        `الفترة: ${period === 'month' ? 'هذا الشهر' : period === 'last' ? 'الشهر الماضي' : 'الكل'}`,
        '',
        ...data.shown.map((row) => `${row.dateText} · ${row.label}${row.ref ? ` ${row.ref}` : ''} · ${row.debit ? `عليه ${money(row.debit)}` : `له ${money(row.credit)}`} · الرصيد ${money(row.balance)}`),
        '',
        `إجمالي المبيعات: ${money(data.totalSales)} ج.م`,
        `إجمالي المسدد: ${money(data.totalPaid)} ج.م`,
        `المطلوب منه: ${money(data.closing)} ج.م`,
        '',
        'العباسي للأدوات الكهربائية — بلطيم، كفر الشيخ',
    ].filter((line, index, all) => !(line === '' && all[index - 1] === '')).join('\n');

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(shareText);
            setNote('اتنسخ الكشف. الصقه في واتساب.');
        } catch (error) {
            setNote('مش قادر أنسخ لوحده. حدد الكلام وانسخه بإيدك.');
        }
    };

    return (
        <>
            <div className="ds-hero is-light">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="users" size={22} /></span>
                    <span className="ds-hero-chip">كشف حساب</span>
                </div>
                <p className="ds-hero-title">{name || 'عميل'}</p>
                <p className="ds-hero-sub">{phone ? `تليفون: ${phone} · ` : ''}{`المطلوب منه ${money(data.closing)} ج.م`}</p>
            </div>

            <SectionCard title="الحركة" chip={`${data.shown.length} حركة`} lead="كل فاتورة ودفعة ومرتجع ومبلغ مضاف بترتيب التاريخ، والرصيد الجاري قدام كل سطر.">
                <div className="ds-edit-actions">
                    <button type="button" className={`ds-catchip${period === 'month' ? ' is-on' : ''}`} onClick={() => setPeriod('month')}>هذا الشهر</button>
                    <button type="button" className={`ds-catchip${period === 'last' ? ' is-on' : ''}`} onClick={() => setPeriod('last')}>الشهر الماضي</button>
                    <button type="button" className={`ds-catchip${period === 'all' ? ' is-on' : ''}`} onClick={() => setPeriod('all')}>الكل</button>
                </div>
                {note && <p className="ds-hint" role="status">{note}</p>}

                {data.shown.length === 0 && <EmptyHint text="مفيش حركة في الفترة دي." />}

                {data.shown.length > 0 && (
                    <div className="ds-ledger">
                        <p className="ds-ledger-legend">عليه = فاتورة أو مبلغ مضاف · له = دفعة أو مرتجع · والرصيد الجاري على الشمال</p>
                        {data.opening !== 0 && (
                            <div className="ds-ledger-row is-open">
                                <div className="ds-ledger-top"><b>رصيد سابق</b><span className="ds-ledger-amt">—</span></div>
                                <div className="ds-ledger-bot"><small>قبل الفترة</small><b>{`الرصيد ${money(data.opening)}`}</b></div>
                            </div>
                        )}
                        {data.shown.map((row) => (
                            <div className={`ds-ledger-row is-${row.kind}`} key={row.key}>
                                <div className="ds-ledger-top">
                                    <b>{row.label}{row.ref ? <small>{` · ${row.ref}`}</small> : null}</b>
                                    <span className={`ds-ledger-amt${row.credit ? ' is-credit' : ''}`} dir="ltr">{row.debit ? `+${money(row.debit)}` : `−${money(row.credit)}`}</span>
                                </div>
                                <div className="ds-ledger-bot">
                                    <small>{row.dateText}</small>
                                    <b dir="ltr">{`${money(row.balance)} ج.م`}</b>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                <div className="ds-ledger-total">
                    <span>{`إجمالي المبيعات ${money(data.totalSales)} ج.م`}</span>
                    <span>{`إجمالي المسدد ${money(data.totalPaid)} ج.م`}</span>
                    <b>{`المطلوب منه ${money(data.closing)} ج.م`}</b>
                </div>

                <div className="ds-edit-actions">
                    <button type="button" className="file-button" onClick={copy}>انسخ الكشف لواتساب</button>
                    <button type="button" className="ds-link-btn" onClick={() => window.print()}>اطبع</button>
                </div>
            </SectionCard>

            <NavLink className="ds-catall" to="/customers">
                <span className="ds-catall-label">رجوع للعملاء</span>
            </NavLink>
        </>
    );
}

export default StatementPage;
