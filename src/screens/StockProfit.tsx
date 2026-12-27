import React from 'react';

import { NavLink } from 'react-router-dom';

import { EmptyHint, Icon, SectionCard, allInvoices, money, monthKeyOf, monthLabelOf, norm, num, parseProduct, productCostLookup, quarterKeyOfMonth, quarterLabelOf, soldLineProfit, stockQty, stockRowLookup, useLiveItems } from '../shared';

import type { SavedInvoice } from '../shared';

// حساب واحد للربح بيستخدمه كارت الجرد وصفحة تفاصيل الربح
export function useStockProfit() {
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    return React.useMemo(() => {
        const lookup = stockRowLookup(stockRows);
        const rows: Array<{ id: string; title: string; code: string; qty: number; cost: number; ws: number; rt: number; profit: number; margin: number; retailProfit: number; retailMargin: number }> = [];
        let count = 0;
        let costValue = 0;
        let wsValue = 0;
        let rtValue = 0;
        let wsProfit = 0;
        let wsBase = 0;
        let rtProfit = 0;
        let rtBase = 0;
        let noCost = 0;
        for (const item of products) {
            const row = parseProduct(item);
            const qty = stockQty(lookup(row));
            if (!(qty > 0)) continue;
            count += 1;
            const cost = num(row.cost);
            const ws = num(row.wholesale);
            const rt = num(row.retail);
            if (cost > 0) costValue += qty * cost;
            else noCost += 1;
            if (ws > 0) wsValue += qty * ws;
            if (rt > 0) rtValue += qty * rt;
            const profit = cost > 0 && ws > 0 ? (ws - cost) * qty : 0;
            const retailProfit = cost > 0 && rt > 0 ? (rt - cost) * qty : 0;
            if (cost > 0 && ws > 0) { wsProfit += profit; wsBase += qty * ws; }
            if (cost > 0 && rt > 0) { rtProfit += retailProfit; rtBase += qty * rt; }
            rows.push({
                id: String(row.id || row.title),
                title: row.title || 'بدون اسم',
                code: row.code || '',
                qty,
                cost,
                ws,
                rt,
                profit,
                margin: ws > 0 && cost > 0 ? ((ws - cost) / ws) * 100 : 0,
                retailProfit,
                retailMargin: rt > 0 && cost > 0 ? ((rt - cost) / rt) * 100 : 0,
            });
        }
        rows.sort((a, b) => b.profit - a.profit);
        return {
            rows,
            count,
            noCost,
            costValue,
            wsValue,
            rtValue,
            wsProfit,
            rtProfit,
            wsMargin: wsBase > 0 ? (wsProfit / wsBase) * 100 : 0,
            rtMargin: rtBase > 0 ? (rtProfit / rtBase) * 100 : 0,
            priced: rows.filter((row) => row.cost > 0 && row.ws > 0).length,
        };
    }, [products, stockRows]);
}

const pct = (value: number) => `${money(Math.round(value * 10) / 10)}%`;

// الربح الحقيقي: من فواتير المبيعات اللي اتحفظت فعلاً — جملة وقطاعي واللي اتباع بيه فعلاً، كله مقابل سعر الشراء
export type SoldPeriod = 'm' | 'q' | 'h' | 'y';

export function useSoldProfit(invoices: SavedInvoice[], products: Array<Record<string, unknown>>, period: SoldPeriod) {
    return React.useMemo(() => {
        const now = new Date();
        const thisYear = now.getFullYear();
        const nowMonthKey = `${thisYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const firstHalf = now.getMonth() < 6;
        const inPeriod = (inv: SavedInvoice) => {
            const mk = monthKeyOf(inv);
            if (mk === '0000-00') return false;
            const [yy, mm] = mk.split('-').map(Number);
            if (period === 'm') return mk === nowMonthKey;
            if (period === 'q') return quarterKeyOfMonth(mk) === quarterKeyOfMonth(nowMonthKey);
            if (period === 'h') return yy === thisYear && (mm <= 6) === firstHalf;
            return yy === thisYear;
        };
        const find = productCostLookup(products);
        const groups = new Map<string, { name: string; code: string; pieces: number; cost: number; ws: number; rt: number; actual: number; wsProfit: number; rtProfit: number; actualProfit: number; invoices: Set<string> }>();
        let wsProfit = 0;
        let rtProfit = 0;
        let actualProfit = 0;
        let wsBase = 0;
        let rtBase = 0;
        let actualBase = 0;
        let costTotal = 0;
        let soldLines = 0;
        let skipped = 0;
        let invoiceCount = 0;
        const skippedNames: string[] = [];
        for (const inv of invoices) {
            if (inv.direction === 'purchase') continue;
            if (!inPeriod(inv)) continue;
            invoiceCount += 1;
            const priced = (inv.lines || [])
                .map((line) => ({ line, profit: soldLineProfit(line, inv.kind, find) }))
                .filter((entry) => String(entry.line.name || '').trim() !== '' && entry.profit.pieces > 0 && entry.profit.actualBase > 0);
            // خصم الفاتورة (مبلغ) بيتوزع على سطورها بالنسبة، عشان الربح الحقيقي ينزل بقيمته
            const pricedBase = priced.filter((entry) => entry.profit.hasCost).reduce((sum, entry) => sum + entry.profit.actualBase, 0);
            const saleDiscount = Math.max(0, Number(inv.saleDiscount) || 0);
            const factor = saleDiscount > 0 && pricedBase > 0 ? Math.max(0, 1 - saleDiscount / pricedBase) : 1;
            for (const entry of priced) {
                const line = entry.line;
                const profit = entry.profit;
                const name = String(line.name || '').trim();
                const lineBase = factor === 1 ? profit.actualBase : Math.round(profit.actualBase * factor * 100) / 100;
                const lineProfit = factor === 1 ? profit.actualProfit : Math.round((lineBase - profit.cost * profit.pieces) * 100) / 100;
                soldLines += 1;
                if (!profit.hasCost) {
                    skipped += 1;
                    if (skippedNames.length < 6 && skippedNames.indexOf(name) === -1) skippedNames.push(name);
                    continue;
                }
                wsProfit += profit.wsProfit;
                rtProfit += profit.rtProfit;
                actualProfit += lineProfit;
                wsBase += profit.wsBase;
                rtBase += profit.rtBase;
                actualBase += lineBase;
                costTotal += profit.cost * profit.pieces;
                const key = norm(name);
                const group = groups.get(key) || { name, code: line.code || '', pieces: 0, cost: profit.cost, ws: profit.ws, rt: profit.rt, actual: 0, wsProfit: 0, rtProfit: 0, actualProfit: 0, invoices: new Set<string>() };
                group.pieces += profit.pieces;
                group.cost = profit.cost;
                group.ws = profit.ws;
                group.rt = profit.rt;
                group.actual += lineBase;
                group.wsProfit += profit.wsProfit;
                group.rtProfit += profit.rtProfit;
                group.actualProfit += lineProfit;
                group.invoices.add(inv.number || inv.id);
                groups.set(key, group);
            }
        }
        const rows = [...groups.values()]
            .sort((a, b) => b.actualProfit - a.actualProfit)
            .map((group) => ({
                name: group.name,
                code: group.code,
                pieces: group.pieces,
                cost: group.cost,
                ws: group.ws,
                rt: group.rt,
                wsProfit: Math.round(group.wsProfit * 100) / 100,
                rtProfit: Math.round(group.rtProfit * 100) / 100,
                actualProfit: Math.round(group.actualProfit * 100) / 100,
                salePrice: group.pieces > 0 ? group.actual / group.pieces : 0,
                invoiceCount: group.invoices.size,
            }));
        const round = (value: number) => Math.round(value * 100) / 100;
        return {
            rows,
            wsProfit: round(wsProfit),
            rtProfit: round(rtProfit),
            actualProfit: round(actualProfit),
            wsBase: round(wsBase),
            rtBase: round(rtBase),
            actualBase: round(actualBase),
            costTotal: round(costTotal),
            wsMargin: wsBase > 0 ? (wsProfit / wsBase) * 100 : 0,
            rtMargin: rtBase > 0 ? (rtProfit / rtBase) * 100 : 0,
            actualMargin: actualBase > 0 ? (actualProfit / actualBase) * 100 : 0,
            soldLines,
            skipped,
            skippedNames,
            invoiceCount,
        };
    }, [invoices, products, period]);
}

const soldPeriodLabel = (period: SoldPeriod) => {
    const now = new Date();
    const thisYear = now.getFullYear();
    const nowMonthKey = `${thisYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    if (period === 'm') return monthLabelOf(nowMonthKey);
    if (period === 'q') return quarterLabelOf(quarterKeyOfMonth(nowMonthKey));
    if (period === 'h') return `${now.getMonth() < 6 ? 'يناير – يونيو' : 'يوليو – ديسمبر'} ${thisYear}`;
    return String(thisYear);
};

// كارت الربح الحقيقي: نفس شكل الربح المتوقع (جملة وقطاعي) بالأرقام اللي اتباعت فعلاً، ومعاهم الربح الفعلي المحقق
export function SoldProfitBlock() {
    const invoiceItems = useLiveItems('invoices');
    const products = useLiveItems('products');
    const invoices = allInvoices(invoiceItems);
    const [period, setPeriod] = React.useState<SoldPeriod>('m');
    const [detailsOpen, setDetailsOpen] = React.useState(false);
    const sold = useSoldProfit(invoices, products, period);
    const periods: Array<{ key: SoldPeriod; label: string }> = [
        { key: 'm', label: 'الشهر' },
        { key: 'q', label: 'الربع' },
        { key: 'h', label: 'النصف' },
        { key: 'y', label: 'السنة' },
    ];
    return (
        <div className="ds-sold-block">
            <div className="ds-sold-head">
                <b className="ds-sold-title">ربح الفواتير المباعة</b>
                <span className="ds-chip is-real">{`${sold.invoiceCount} فاتورة`}</span>
            </div>
            <p className="ds-sold-lead">حقيقي من الفواتير اللي اتباعت: سعر البيع مقابل السعر الفعلي للشراء × الكمية المباعة، على تاريخ الفاتورة. الربح المتوقع فوق بيتحسب على الكميات اللي لسه في المخزون.</p>
            <div className="ds-cat-pick ds-sold-periods">
                {periods.map((entry) => (
                    <button
                        type="button"
                        key={entry.key}
                        className={`ds-catchip${period === entry.key ? ' is-on' : ''}`}
                        onClick={() => setPeriod(entry.key)}
                    >{entry.label}</button>
                ))}
                <span className="ds-sold-range">{soldPeriodLabel(period)}</span>
            </div>
            <div className="ds-margin-grid">
                <div className="ds-margin-box is-real">
                    <span className="ds-margin-label">ربح الجملة الحقيقي</span>
                    <b className="ds-margin-value">{`${money(sold.wsProfit)} ج.م`}</b>
                    <span className="ds-margin-sub">{`هامش ${pct(sold.wsMargin)} · على بيع ${money(sold.wsBase)} ج.م`}</span>
                </div>
                <div className="ds-margin-box is-real">
                    <span className="ds-margin-label">ربح القطاعي الحقيقي</span>
                    <b className="ds-margin-value">{`${money(sold.rtProfit)} ج.م`}</b>
                    <span className="ds-margin-sub">{`هامش ${pct(sold.rtMargin)} · على بيع ${money(sold.rtBase)} ج.م`}</span>
                </div>
            </div>
            <div className="ds-margin-box is-actual">
                <span className="ds-margin-label">الربح الفعلي المحقق (بالسعر اللي اتباع بيه)</span>
                <b className="ds-margin-value">{`${money(sold.actualProfit)} ج.م`}</b>
                <span className="ds-margin-sub">{`هامش ${pct(sold.actualMargin)} · على بيع ${money(sold.actualBase)} ج.م`}</span>
            </div>
            <div className="ds-margin-meta">
                <span>{`تكلفة اللي اتباع ${money(sold.costTotal)} ج.م`}</span>
                {sold.skipped > 0 && <span className="ds-margin-warn">{`${sold.skipped} سطر من غير سعر شراء مش داخل الحساب`}</span>}
            </div>
            {sold.skipped > 0 && (
                <p className="ds-sold-lead">{`مش داخل الحساب: ${sold.skippedNames.join(' · ')}${sold.skipped > sold.skippedNames.length ? ' …' : ''}`}</p>
            )}
            {sold.rows.length > 0 && (
                <button type="button" className="ds-link-btn ds-sold-toggle" onClick={() => setDetailsOpen(!detailsOpen)} aria-expanded={detailsOpen}>
                    {detailsOpen ? 'اخفي تفاصيل الأصناف المباعة' : `اعرض تفاصيل ${sold.rows.length} صنف اتباع`}
                </button>
            )}
            {sold.invoiceCount === 0 && <p className="ds-sold-lead">مفيش فواتير مبيعات في الفترة دي لسه.</p>}
            {detailsOpen && sold.rows.length > 0 && (
                <div className="ds-sold-list">
                    {sold.rows.map((row) => (
                        <div className="ds-sold-row" key={`${row.code}-${row.name}`}>
                            <span className="ds-sold-main">
                                <b>{row.name}</b>
                                <small>{`${money(row.pieces)} اتباعت · شراء ${money(row.cost)} · بيع فعلي ${money(row.salePrice)}`}</small>
                                <small>{`جملة ${money(row.ws)} · قطاعي ${money(row.rt)}`}</small>
                            </span>
                            <span className="ds-sold-nums">
                                <b dir="ltr">{`${money(row.actualProfit)} ج.م`}</b>
                                <small dir="ltr">{`جملة ${money(row.wsProfit)} · قطاعي ${money(row.rtProfit)}`}</small>
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// الكارت اللي بيقعد فوق الجرد وفوق المخزون
export function StockMarginSummary({ showSold = false }: { showSold?: boolean }) {
    const data = useStockProfit();
    return (
        <section className="ds-card">
            <div className="ds-card-head">
                <h2 className="ds-card-title">ربح المخزون</h2>
                <span className="ds-chip">{`${data.count} صنف متوفر`}</span>
            </div>
            <p className="ds-lead">الفرق بين سعر الشراء وسعر البيع على الكميات اللي عندك دلوقتي. مش ربح محقّق، ده المتوقع لو اتباع كله.</p>
            <div className="ds-margin-grid">
                <div className="ds-margin-box is-main">
                    <span className="ds-margin-label">الربح المتوقع بسعر الجملة</span>
                    <b className="ds-margin-value">{`${money(data.wsProfit)} ج.م`}</b>
                    <span className="ds-margin-sub">{`هامش ${pct(data.wsMargin)} · على بيع ${money(data.wsValue)} ج.م`}</span>
                </div>
                <div className="ds-margin-box">
                    <span className="ds-margin-label">الربح المتوقع بسعر القطاعي</span>
                    <b className="ds-margin-value">{`${money(data.rtProfit)} ج.م`}</b>
                    <span className="ds-margin-sub">{`هامش ${pct(data.rtMargin)} · على بيع ${money(data.rtValue)} ج.م`}</span>
                </div>
            </div>
            <div className="ds-margin-meta">
                <span>{`تكلفة المخزون ${money(data.costValue)} ج.م`}</span>
                {data.noCost > 0 && <span className="ds-margin-warn">{`${data.noCost} صنف من غير سعر شراء`}</span>}
            </div>
            {showSold && <SoldProfitBlock />}
            <div className="ds-edit-actions">
                <NavLink className="file-button" to="/stock-profit">تفاصيل الربح لكل صنف</NavLink>
            </div>
        </section>
    );
}

export function StockProfitPage() {
    const data = useStockProfit();
    return (
        <>
            <div className="ds-hero is-light">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="chart" size={22} /></span>
                    <span className="ds-hero-chip">{`${data.priced} صنف بسعر شراء`}</span>
                </div>
                <p className="ds-hero-title">{`${money(data.wsProfit)} ج.م`}</p>
                <p className="ds-hero-sub">{`ربح متوقع بسعر الجملة · هامش ${pct(data.wsMargin)} · بالقطاعي ${money(data.rtProfit)} ج.م · هامش ${pct(data.rtMargin)}`}</p>
            </div>

            <SectionCard title="الربح لكل صنف" chip={`${data.rows.length} صنف`} lead="الكمية × (سعر البيع − سعر الشراء)، والأعلى ربح الأول.">
                {data.rows.length === 0 && <EmptyHint text="مفيش أصناف بكمية مسجلة دلوقتي." />}
                {data.rows.length > 0 && (
                    <div className="ds-pl">
                        {data.rows.map((row) => (
                            <div className="ds-pl-card" key={row.id}>
                                <div className="ds-pl-top">
                                    <div className="ds-pl-row is-static">
                                        <span className="ds-pl-row-main">
                                            <b className="ds-pl-name">{row.title}</b>
                                            <span className="ds-pl-meta">
                                                <span className="ds-pl-code">{row.code || 'من غير كود'}</span>
                                                <span className="ds-pl-qty"><i className="ds-pl-qty-dot" aria-hidden="true" />{`${row.qty}`}</span>
                                                <span className="ds-pl-unit">{`شراء ${row.cost > 0 ? money(row.cost) : '—'} · جملة ${row.ws > 0 ? money(row.ws) : '—'}`}</span>
                                            </span>
                                        </span>
                                        <span className="ds-sv-nums">
                                            <b>{row.cost > 0 && row.ws > 0 ? `${money(row.profit)} ج.م` : 'من غير سعر شراء'}</b>
                                            <small>{row.cost > 0 && row.ws > 0 ? `هامش ${pct(row.margin)}` : 'سجّل الشراء عشان يتحسب'}</small>
                                        </span>
                                    </div>
                                </div>
                            </div>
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

export default StockProfitPage;
