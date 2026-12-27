import React, { useState } from 'react';

import { EmptyHint, SALES_ORDER, SectionCard, allInvoices, allPayments, dayLabelOf, dueLabel, money, monthKeyOf, monthLabelOf, owedOf, quarterKeyOfMonth, quarterLabelOf, useLiveItems, weekKeyOf, weekLabelOf } from '../shared';

import { StockMarginSummary } from './StockProfit';

import type { SavedInvoice } from '../shared';

export function JardRows({ rows, all }: { rows: SavedInvoice[]; all: SavedInvoice[] }) {
    const payLive = useLiveItems('payments');
    return (
        <>
            {rows.length === 0 && <EmptyHint text="مفيش فواتير في الفترة دي لسه." />}
            {rows.map((inv) => (
                <div className="ds-jard-inv" key={inv.id || inv.number}>
                    <span className="ds-inv-no" dir="ltr">{inv.number || '—'}</span>
                    <span className="ds-jard-inv-main">
                        <b>{inv.customer || 'بدون اسم'}</b>
                        <span>{inv.dateText || inv.date}</span>
                    </span>
                    <span className="ds-jard-inv-sum">
                        <b dir="ltr">{money(inv.net)} ج.م</b>
                        <span dir="ltr">{dueLabel(inv, all, allPayments(payLive))}</span>
                    </span>
                </div>
            ))}
        </>
    );
}

export function JardTotals({ rows }: { rows: SavedInvoice[] }) {
    const payLive = useLiveItems('payments');
    return (
        <div className="ds-month-total">
            <div>
                <span>إجمالي المبيعات</span>
                <b dir="ltr">{money(rows.reduce((sum, inv) => sum + inv.net, 0))} ج.م</b>
            </div>
            <div>
                <span>المتبقي</span>
                <b dir="ltr">{money(owedOf(rows, allPayments(payLive)))} ج.م</b>
            </div>
            <div>
                <span>عدد الفواتير</span>
                <b>{rows.length}</b>
            </div>
        </div>
    );
}

export function JardPage() {
    const items = useLiveItems('invoices');
    const invoices = allInvoices(items);
    const now = new Date();
    const thisYear = now.getFullYear();
    const nowMonthKey = `${thisYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const todayKey = `${thisYear}/${now.getMonth() + 1}/${now.getDate()}`;
    const firstHalf = now.getMonth() < 6;
    const [open, setOpen] = useState('');
    const [view, setView] = useState('day');
    const [dropOpen, setDropOpen] = useState('');
    const yearMonths = Array.from({ length: 12 }, (_, i) => `${thisYear}-${String(i + 1).padStart(2, '0')}`);
    const months = Array.from(new Set([...yearMonths, ...invoices.map(monthKeyOf).filter((key) => key !== '0000-00')])).sort();
    const weekKeys = Array.from(new Set(invoices.map(weekKeyOf))).filter((key) => key !== 'غير محدد').sort().reverse();
    const viewMonth = view.indexOf('m:') === 0 ? view.slice(2) : '';
    const viewWeek = view.indexOf('w:') === 0 ? view.slice(2) : '';
    const viewRows = (view === 'day'
        ? invoices.filter((inv) => String(inv.date ?? '') === todayKey)
        : viewMonth
            ? invoices.filter((inv) => monthKeyOf(inv) === viewMonth)
            : viewWeek
                ? invoices.filter((inv) => weekKeyOf(inv) === viewWeek)
                : []
    ).sort(SALES_ORDER);
    const viewTitle = view === 'day' ? 'جرد يومي' : viewMonth ? 'جرد شهري' : 'جرد أسبوعي';
    const viewLabel = view === 'day' ? dayLabelOf(todayKey) : viewMonth ? monthLabelOf(viewMonth) : weekLabelOf(viewWeek);
    const periods: Array<{ key: string; title: string; label: string; test: (inv: SavedInvoice) => boolean }> = [
        { key: 'm', title: 'جرد الشهر الحالي', label: monthLabelOf(nowMonthKey), test: (inv) => monthKeyOf(inv) === nowMonthKey },
        { key: 'q', title: 'جرد ربع سنوي', label: quarterLabelOf(quarterKeyOfMonth(nowMonthKey)), test: (inv) => quarterKeyOfMonth(monthKeyOf(inv)) === quarterKeyOfMonth(nowMonthKey) },
        {
            key: 'h',
            title: 'جرد نصف سنوي',
            label: `${firstHalf ? 'يناير – يونيو' : 'يوليو – ديسمبر'} ${thisYear}`,
            test: (inv) => {
                const mk = monthKeyOf(inv);
                if (mk === '0000-00') return false;
                const [yy, mm] = mk.split('-').map(Number);
                return yy === thisYear && (mm <= 6) === firstHalf;
            },
        },
        { key: 'y', title: 'جرد سنوي', label: String(thisYear), test: (inv) => monthKeyOf(inv).slice(0, 4) === String(thisYear) },
    ];
    return (
        <>
        <StockMarginSummary showSold />
        <SectionCard title="جرد" chip={`${invoices.length} فاتورة`} lead="مبيعات اليوم والأسبوع والشهر، وملخص الربع والنصف والسنة، بإجمالي المبيعات والمتبقي على العملاء.">
            {invoices.length === 0 && <EmptyHint text="لسه مفيش مبيعات. أول ما تحفظ فاتورة هتتجمع هنا في كل فترة." />}
            <div className="ds-period-row ds-jard-view">
                <div className="ds-catdrop ds-catdrop-dark">
                    <button type="button" className={`ds-catdrop-btn${dropOpen === 'm' ? ' is-open' : ''}${viewMonth ? ' is-on' : ''}`} onClick={() => setDropOpen(dropOpen === 'm' ? '' : 'm')} aria-expanded={dropOpen === 'm'}>
                        <span>{viewMonth ? monthLabelOf(viewMonth) : 'شهري'}</span>
                        <b aria-hidden="true">▾</b>
                    </button>
                    {dropOpen === 'm' && (
                        <div className="ds-catdrop-list">
                            {months.map((key) => (
                                <button type="button" key={key} className={`ds-catdrop-item${viewMonth === key ? ' is-on' : ''}`} onClick={() => { setView(`m:${key}`); setDropOpen(''); }}>{monthLabelOf(key)} <i>{invoices.filter((inv) => monthKeyOf(inv) === key).length}</i></button>
                            ))}
                        </div>
                    )}
                </div>
                <div className="ds-catdrop ds-catdrop-dark ds-period-week">
                    <button type="button" className={`ds-catdrop-btn${dropOpen === 'w' ? ' is-open' : ''}${viewWeek ? ' is-on' : ''}`} onClick={() => setDropOpen(dropOpen === 'w' ? '' : 'w')} aria-expanded={dropOpen === 'w'}>
                        <span>أسبوعي</span>
                        <b aria-hidden="true">▾</b>
                    </button>
                    {dropOpen === 'w' && (
                        <div className="ds-catdrop-list">
                            {weekKeys.length === 0 && <div className="ds-catdrop-item">مفيش أسابيع لسه</div>}
                            {weekKeys.map((key) => (
                                <button type="button" key={key} className={`ds-catdrop-item${viewWeek === key ? ' is-on' : ''}`} onClick={() => { setView(`w:${key}`); setDropOpen(''); }}>{weekLabelOf(key)} <i>{invoices.filter((inv) => weekKeyOf(inv) === key).length}</i></button>
                            ))}
                        </div>
                    )}
                </div>
                <button type="button" className={`ds-period-btn${view === 'day' ? ' is-on' : ''}`} onClick={() => { setView('day'); setDropOpen(''); }} aria-pressed={view === 'day'}>يومي</button>
            </div>
            <div className="ds-jard-card is-open">
                <div className="ds-jard-head">
                    <span className="ds-jard-title">
                        <b>{viewTitle}</b>
                        <span className="ds-month-name">{viewLabel}</span>
                    </span>
                </div>
                <JardTotals rows={viewRows} />
                <JardRows rows={viewRows} all={invoices} />
            </div>
            {periods.map((period) => {
                const rows = invoices.filter(period.test).sort(SALES_ORDER);
                const isOpen = open === period.key;
                return (
                    <div className={`ds-jard-card${isOpen ? ' is-open' : ''}`} key={period.key}>
                        <button type="button" className="ds-jard-head" onClick={() => setOpen(isOpen ? '' : period.key)} aria-expanded={isOpen}>
                            <span className="ds-jard-title">
                                <b>{period.title}</b>
                                <span className="ds-month-name">{period.label}</span>
                            </span>
                            <b className="ds-jard-arrow" aria-hidden="true">▾</b>
                        </button>
                        <JardTotals rows={rows} />
                        {isOpen && <JardRows rows={rows} all={invoices} />}
                    </div>
                );
            })}
        </SectionCard>
        </>
    );
}

export default JardPage;
