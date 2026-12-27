import React from 'react';

import { NavLink } from 'react-router-dom';

import { Icon, LiveListSection, Kpi, buildStockIndex, money, norm, parseInvoice, parseProduct, productAvailable, stockPiecesFor, stockQty, stockRowFor, useLiveItems } from '../shared';

import { StockMarginSummary } from './StockProfit';

// كروت فوق شاشة المخزون: اللي دخل المخزون من فواتير الشراء، وإجمالي اللي عندك دلوقتي.
// الحساب كله من نفس فهرس المخزون الموحّد اللي شاشة المنتجات واللوحة بيستخدموه.
export function PurchaseGrowthCards() {
    const purchaseRows = useLiveItems('purchases');
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    const bought = React.useMemo(() => {
        const seen = new Set<string>();
        let pieces = 0;
        let value = 0;
        let invoices = 0;
        purchaseRows.forEach((item, index) => {
            const invoice = parseInvoice(item, index);
            invoices += 1;
            value += Number(invoice.net) || 0;
            for (const line of invoice.lines || []) {
                const name = norm(String(line.name ?? ''));
                const code = norm(String(line.code ?? ''));
                if (name || code) seen.add(code ? `c:${code}` : `n:${name}`);
                pieces += Number(line.qty) || 0;
            }
        });
        return { items: seen.size, pieces, value, invoices };
    }, [purchaseRows]);
    const index = React.useMemo(() => buildStockIndex(products, stockRows), [products, stockRows]);
    const now = React.useMemo(() => {
        let available = 0;
        for (const item of products) {
            const row = parseProduct(item);
            const hit = stockRowFor(index, row);
            if (productAvailable(row, hit, stockQty(hit))) available += 1;
        }
        return { pieces: stockPiecesFor(index, products, stockRows), available };
    }, [index, products, stockRows]);
    return (
        <div className="ds-kpis is-three">
            <Kpi icon="cart" tone="money" value={`${money(bought.value)} ج.م`} label={`زيادة المشتريات · ${bought.invoices === 1 ? 'فاتورة واحدة' : bought.invoices === 2 ? 'فاتورتين' : `${bought.invoices} فواتير`}`} />
            <Kpi icon="box" value={String(bought.items)} label={`أصناف دخلت المخزون · ${money(bought.pieces)} قطعة`} />
            <Kpi icon="layers" value={money(now.pieces)} label={`إجمالي المخزون دلوقتي · ${now.available} صنف متوفر`} />
        </div>
    );
}

export function StockPage() {
    return (
        <>
            <PurchaseGrowthCards />
            <div className="ds-actions">
                <NavLink to="/stock-entry" className="ds-add-btn"><Icon name="pencil" size={18} /><span>تصحيح كميات المخزون</span></NavLink>
            </div>
            <StockMarginSummary />
            <LiveListSection
            title="المخزون"
            chipWord="صنف"
            lead="سطر لكل صنف: الاسم، والكمية المتاحة، والحد الأدنى اللي تحب تتنبه عنده."
            collection="stock"
            label="ابحث في المخزون"
            placeholder="اسم الصنف أو الكود"
            emptyText="لسه مفيش مخزون. من زرار الإضافة تسجل كمية كل صنف، والحد الأدنى اللي تحب تتنبه عنده."
            />
        </>
    );
}

export default StockPage;
