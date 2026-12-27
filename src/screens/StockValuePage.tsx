import React from 'react';

import { NavLink } from 'react-router-dom';

import { EmptyHint, Icon, SectionCard, buildStockIndex, money, norm, num, orphanStockRows, parseProduct, stockQty, stockRowFor, useDeletedProductKeys, useLiveItems } from '../shared';

// كل صنف بيدخل في قيمة المخزون: الكمية × السعر، ومجموع السطور لازم يساوي رقم الكارت في الرئيسية
type ValueRow = { id: string; title: string; code: string; unit: string; qty: number; price: number; total: number; hasPrice: boolean; wholesale: number; cost: number; retailValue: number };

export function StockValuePage({ mode }: { mode: 'wholesale' | 'retail' | 'cost' }) {
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    const hiddenStock = useDeletedProductKeys();
    const retail = mode === 'retail';
    const costMode = mode === 'cost';

    const data = React.useMemo(() => {
        const byCode = new Map<string, Record<string, unknown>>();
        const byName = new Map<string, Record<string, unknown>>();
        for (const row of stockRows) {
            const code = String(row.detail ?? '').split('·')[0].trim();
            if (code && !byCode.has(code)) byCode.set(code, row);
            const key = norm(String(row.title ?? ''));
            if (!byName.has(key)) byName.set(key, row);
        }
        const rows: ValueRow[] = [];
        let count = 0;
        let total = 0;
        let missing = 0;
        for (const item of products) {
            const row = parseProduct(item);
            const stockRow = (row.code ? byCode.get(row.code) : undefined) ?? byName.get(norm(row.title));
            const qty = stockQty(stockRow);
            if (!(qty > 0)) continue;
            count += 1;
            const price = num(costMode ? row.cost : retail ? row.retail : row.wholesale);
            const lineTotal = price > 0 ? qty * price : 0;
            if (price > 0) total += lineTotal;
            else missing += 1;
            rows.push({ id: String(row.id || row.title), title: row.title || 'بدون اسم', code: row.code || '', unit: row.unit || '', qty, price, total: lineTotal, hasPrice: price > 0, wholesale: num(row.wholesale), cost: num(row.cost), retailValue: num(row.retail) });
        }
        rows.sort((a, b) => b.total - a.total);
        // تحليل الفرق: قد إيه من القيمة ناقص بسبب إن سعر الشراء نفسه مش مسجّل
        const withBoth = rows.filter((row) => row.price > 0 && row.wholesale > 0);
        const ratios = withBoth.map((row) => row.price / row.wholesale).sort((a, b) => a - b);
        const ratio = ratios.length ? ratios[Math.floor(ratios.length / 2)] : 0;
        const missingRows = rows.filter((row) => !row.hasPrice);
        const missingQty = missingRows.reduce((sum, row) => sum + row.qty, 0);
        const missingEstimate = missingRows.reduce((sum, row) => sum + (row.wholesale > 0 ? row.qty * row.wholesale * ratio : 0), 0);
        const missingNoBase = missingRows.filter((row) => row.wholesale <= 0).length;
        const missingRetail = rows.filter((row) => row.retail <= 0).length;
        const swapCount = rows.filter((row) => row.wholesale > 0 && row.retail > 0 && row.wholesale > row.retail).length;
        const missingWholesale = rows.filter((row) => row.wholesale <= 0).length;
        // عدد اللي محتاج تصحيح سعر: بنفس طريقة شاشة تصحيح الأسعار بالظبط، عشان الرقمين يتطابقوا
        const fixIndex = buildStockIndex(products, stockRows);
        let fixCount = 0;
        for (const item of products) {
            const parsed = parseProduct(item);
            if (!(stockQty(stockRowFor(fixIndex, parsed)) > 0)) continue;
            const c = num(parsed.cost);
            const w = num(parsed.wholesale);
            const r = num(parsed.retail);
            if (c <= 0 || r <= 0 || w <= 0 || (w > 0 && r > 0 && w > r)) fixCount += 1;
        }
        const orphans = orphanStockRows(products, stockRows, hiddenStock);
        const orphanPieces = orphans.reduce((sum, row) => sum + row.qty, 0);
        return { rows, count, total, missing, missingRows: missingRows.length, missingQty, missingEstimate, missingNoBase, ratio, missingRetail, swapCount, missingWholesale, fixCount, orphans: orphans.length, orphanPieces };
    }, [products, stockRows, retail, costMode, hiddenStock]);

    return (
        <>
            <div className="ds-hero is-light">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="box" size={22} /></span>
                    <span className="ds-hero-chip">{`${data.count} صنف متوفر`}</span>
                </div>
                <p className="ds-hero-title">{`${money(data.total)} ج.م`}</p>
                <p className="ds-hero-sub">
                    {costMode
                        ? `قيمة المخزون بسعر الشراء${data.missing > 0 ? ` · ${data.missing} صنف من غير سعر شراء` : ''}`
                        : retail
                            ? `قيمة المخزون بسعر القطاعي${data.missing > 0 ? ` · ${data.missing} صنف من غير سعر قطاعي` : ''}`
                            : `قيمة المخزون بسعر الجملة${data.missing > 0 ? ` · ${data.missing} صنف من غير سعر جملة` : ''}`}
                </p>
            </div>

            {costMode && (
                <SectionCard title="تحليل الفرق في القيمة" chip={`${data.missing} صنف من غير سعر شراء`} lead="قد إيه من قيمة المخزون مش ظاهرة لأن سعر الشراء نفسه مش متسجل، مش لأن الكمية صفر.">
                    <div className="ds-sum">
                        <div className="ds-sum-row"><span>قيمة المخزون بسعر الشراء (المسجّل)</span><b dir="ltr">{`${money(data.total)} ج.م`}</b></div>
                        <div className="ds-sum-row"><span>{`أصناف بكمية ومن غير سعر شراء`}</span><b dir="ltr">{`${data.missingRows} صنف · ${money(data.missingQty)} قطعة`}</b></div>
                        <div className="ds-sum-row"><span>قيمة تقديرية ليهم (بمتوسط نسبة الشراء للجملة)</span><b dir="ltr">{`${money(data.missingEstimate)} ج.م`}</b></div>
                        <div className="ds-sum-row ds-sum-net"><span>القيمة التقديرية لو الأسعار اتكملت</span><b dir="ltr">{`${money(data.total + data.missingEstimate)} ج.م`}</b></div>
                    </div>
                    <p className="ds-sum-hint">{`التقدير بيستخدم متوسط نسبة سعر الشراء لسعر الجملة عند الأصناف اللي عندها السعرين (${Math.round(data.ratio * 1000) / 10}%). ${data.missingNoBase > 0 ? `فيه ${data.missingNoBase} صنف منهم مالوش سعر جملة كمان، فمش داخل في التقدير.` : ''}`}</p>
                    <div className="ds-edit-actions">
                        <NavLink className="ds-catchip" to="/price-edit">{`تصحيح الأسعار (${data.fixCount})`}</NavLink>
                        {data.orphans > 0 && (
                            <NavLink className="ds-catchip" to="/stock-orphans">{`في المخزون ومش في القايمة (${data.orphans}) · ${money(data.orphanPieces)} قطعة`}</NavLink>
                        )}
                    </div>
                </SectionCard>
            )}

            <SectionCard
                title={costMode ? 'أصناف بسعر الشراء' : retail ? 'أصناف بسعر القطاعي' : 'أصناف بسعر الجملة'}
                chip={`${data.rows.length} صنف`}
                lead={costMode ? 'الكمية × سعر الشراء، والأعلى قيمة الأول.' : retail ? 'الكمية × سعر القطاعي، والأعلى قيمة الأول.' : 'الكمية × سعر الجملة، والأعلى قيمة الأول.'}
            >
                {data.rows.length === 0 && <EmptyHint text="مفيش أصناف بكمية مسجلة دلوقتي. سجّل الكميات من تاب المنتجات." />}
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
                                                {row.unit && <span className="ds-pl-unit">{row.unit}</span>}
                                                <span className="ds-pl-qty"><i className="ds-pl-qty-dot" aria-hidden="true" />{`${row.qty}`}</span>
                                            </span>
                                        </span>
                                        <span className="ds-sv-nums">
                                            <b>{row.hasPrice ? `${money(row.total)} ج.م` : 'من غير سعر'}</b>
                                            <small>{row.hasPrice ? `${row.qty} × ${money(row.price)}` : 'سجّل السعر عشان يدخل في الإجمالي'}</small>
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </SectionCard>

            {!costMode && (
                <NavLink className="ds-catall" to="/stock-value-cost">
                    <span className="ds-catall-label">شوف القيمة بسعر الشراء</span>
                </NavLink>
            )}
            <NavLink className="ds-catall" to={costMode ? '/stock-profit' : retail ? '/stock-value' : '/stock-value-retail'}>
                <span className="ds-catall-label">{costMode ? 'شوف ربح المخزون' : retail ? 'شوف القيمة بسعر الجملة' : 'شوف القيمة بسعر القطاعي'}</span>
            </NavLink>
            <NavLink className="ds-catall" to="/">
                <span className="ds-catall-label">رجوع للرئيسية</span>
            </NavLink>
        </>
    );
}

export default StockValuePage;
