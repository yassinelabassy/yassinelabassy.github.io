import React, { useEffect, useMemo, useState } from 'react';
import {
    ChoiceRow,
    FileButton,
    FileCard,
    List,
    NavLink,
    Route,
    Routes,
    useFileContext,
    useWakeAgent,
} from '@app/files';
import * as FilesKit from '@app/files';
import logo from './photos/logo.webp';
import icon32 from './photos/app-icon-32.png';
import icon192 from './photos/app-icon-192.png';
import icon180 from './photos/app-icon-180.png';
import { BackupCard } from './backup';
import { useLocation, useNavigate } from 'react-router-dom';



import { CAT_SEP, CAT_TREE, EmptyHint, GlobalSearch, Icon, Kpi, NAV, PianoTag, ProductForm, ProductRows, ScreenBack, SearchPanel, SectionCard, TopNav, allCharges, allInvoices, allPayments, buildStockIndex, detailWithSection, ensureSupplierForSection, invoiceEditsFor, logRowStored, markProductDeleted, markProductsDeleted, markProductsHidden, matchItem, money, norm, num, openSupplierFromSection, owedOf, outstandingOf, parseProduct, parseSupplierRow, productAvailable, purchaseInvoices, removeStockRows, saveAvailability, setAppIcons, stockDetailWith, stockDetailWithMin, stockQty, stockPiecesFor, stockRowFor, supplierLedger, supplierLinkTo, supplierPayments, totalOutstanding, useBridgeOwner, useLiveItems } from './shared';
import { SyncScreen } from './SyncScreen';
import { getStatus, snapshotLocal, startSync, subscribeSync, syncNow } from './sync';

const Prices = React.lazy(() => import('./screens/Prices'));

const StockPage = React.lazy(() => import('./screens/StockPage'));
const StockEntryPage = React.lazy(() => import('./screens/StockEntryPage').then((mod) => ({ default: mod.StockEntryPage })));
const PriceFixPage = React.lazy(() => import('./screens/PriceFixPage').then((mod) => ({ default: mod.PriceFixPage })));
const OrphanStockPage = React.lazy(() => import('./screens/OrphanStockPage').then((mod) => ({ default: mod.OrphanStockPage })));
const PriceEditPage = React.lazy(() => import('./screens/PriceEditPage').then((mod) => ({ default: mod.PriceEditPage })));

const CustomersPage = React.lazy(() => import('./screens/CustomersPage'));

const SuppliersPage = React.lazy(() => import('./screens/SuppliersPage'));

const RepsPage = React.lazy(() => import('./screens/RepsPage'));

const PurchasesPage = React.lazy(() => import('./screens/PurchasesPage'));

const OrdersPage = React.lazy(() => import('./screens/OrdersPage'));

const JardPage = React.lazy(() => import('./screens/JardPage'));

const SalesPage = React.lazy(() => import('./screens/SalesPage'));

const StockValuePage = React.lazy(() => import('./screens/StockValuePage'));

const StockProfitPage = React.lazy(() => import('./screens/StockProfit').then((mod) => ({ default: mod.StockProfitPage })));

const StatementPage = React.lazy(() => import('./screens/StatementPage'));

const AgeingPage = React.lazy(() => import('./screens/AgeingPage'));

export function Dashboard() {
    const [syncState, setSyncState] = React.useState(getStatus());
    React.useEffect(() => subscribeSync(() => setSyncState({ ...getStatus() })), []);
    const products = useLiveItems('products');
    const customers = useLiveItems('customers');
    const invoices = useLiveItems('invoices');

    const payLive = useLiveItems('payments');
    const chargeLive = useLiveItems('charges');
    const returnLive = useLiveItems('returns');
    const customerLive = useLiveItems('customers');
    const stockRows = useLiveItems('stock');
    const purchaseRows = useLiveItems('purchases');
    // عدد الأصناف اللي كميتها أكبر من صفر، وقيمة المخزون بسعريه
    const stockValue = React.useMemo(() => {
        // نفس فهرس المخزون ونفس قاعدة «متوفر» اللي شاشة المنتجات بتستخدمها، عشان الرقم يبقى واحد في كل الشاشات
        const index = buildStockIndex(products, stockRows);
        let count = 0;
        let wholesale = 0;
        let retail = 0;
        let cost = 0;
        let noRetail = 0;
        let noCost = 0;
        let wAboveR = 0;
        for (const item of products) {
            const row = parseProduct(item);
            const stockRow = stockRowFor(index, row);
            const qty = stockQty(stockRow);
            if (!productAvailable(row, stockRow, qty)) continue;
            count += 1;
            const w = num(row.wholesale);
            const r = num(row.retail);
            const c = num(row.cost);
            // كل إجمالي بيتحسب على الأصناف اللي ليها السعر ده بس، والناقص بيتقال عدده
            if (w > 0) wholesale += qty * w;
            if (r > 0) retail += qty * r;
            else noRetail += 1;
            if (c > 0) cost += qty * c;
            else noCost += 1;
            if (w > 0 && r > 0 && w > r) wAboveR += 1;
        }
        return { count, wholesale, retail, cost, noRetail, noCost, wAboveR };
    }, [products, stockRows]);
    // «محصّل» = اللي اتقبض من فواتير البيع بس. سداد الموردين (المشتريات) مش داخل في الحساب
    const collected = allInvoices(invoices)
        .filter((inv) => inv.direction !== 'purchase')
        .reduce((sum, inv) => sum + (Number(inv.paid) || 0), 0)
        + allPayments(payLive)
            .filter((pay) => pay.direction !== 'purchase')
            .reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0);
    // «فلوس لسه ما اتحصلتش» = مجموع رصيد كل عميل بنفس حساب شاشة الفاتورة وشاشة العملاء (مع المستحقات)
    const outstanding = totalOutstanding(allInvoices(invoices), allPayments(payLive), allCharges(chargeLive), returnLive, customerLive);
    // إجمالي المستحق للموردين: المتبقي على فواتير الشراء بعد اللي اتدفع، لكل مورد لوحده
    const supplierDocs = purchaseInvoices(purchaseRows);
    const supplierPays = supplierPayments(payLive);
    const supplierNames = [...new Set(supplierDocs.map((inv) => String(inv.supplier || inv.customer || '').trim()).filter(Boolean))];
    const suppliersOwed = supplierNames.reduce((sum, name) => sum + supplierLedger(supplierDocs, supplierPays, name).balance, 0);
    const empty = products.length === 0 && customers.length === 0 && invoices.length === 0;

    return (
        <>
            <div className="ds-hero">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="chart" size={22} /></span>
                    <span className="ds-hero-chip">لوحة المتابعة</span>
                </div>
                <p className="ds-hero-title">نظرة سريعة على شغل النهاردة</p>
                <p className="ds-hero-sub">أصناف، عملاء، وفواتير في مكان واحد.</p>
            </div>

            <div className="ds-kpis is-five">
                <Kpi icon="money" value={`${money(collected)} ج.م`} label="محصّل" tone="good" />
                <Kpi icon="cart" value={`${money(suppliersOwed)} ج.م`} label="مستحق للموردين" tone="bad" to="/suppliers" />
                <Kpi icon="clock" value={`${money(outstanding)} ج.م`} label="فلوس لسه ما اتحصّلتش" tone="bad" to="/ageing" />
                <Kpi icon="box" value={String(products.length)} label="صنف في القايمة" />
                <Kpi icon="users" value={String(customers.length)} label="عميل مسجّل" />
                <Kpi icon="receipt" value={String(allInvoices(invoices).filter((inv) => inv.direction !== 'purchase').length)} label="فواتير بيع" to="/sales" />
                <Kpi icon="cart" value={String(purchaseRows.length)} label="فواتير شراء" to="/purchases" />
                <Kpi
                    icon="box"
                    value={`${money(stockValue.cost)} ج.م`}
                    label={`قيمة المخزون بسعر الشراء · ${stockValue.count} صنف متوفر`}
                    to="/stock-value-cost"
                    sub={<>
                        <NavLink className="ds-kpi-link ds-kpi-sub-line" to="/stock-value">{`بالجملة: ${money(stockValue.wholesale)} ج.م`}</NavLink>
                        <NavLink className="ds-kpi-link ds-kpi-sub-line" to="/stock-value-retail">{`بالقطاعي: ${money(stockValue.retail)} ج.م`}</NavLink>
                        {stockValue.noCost > 0 && <NavLink className="ds-kpi-link ds-kpi-sub-line" to="/stock-value-cost">{`${stockValue.noCost} صنف من غير سعر شراء`}</NavLink>}
                        {stockValue.noRetail > 0 && <NavLink className="ds-kpi-link ds-kpi-sub-line" to="/issues-retail">{`${stockValue.noRetail} صنف من غير سعر قطاعي`}</NavLink>}
                        {stockValue.wAboveR > 0 && <NavLink className="ds-kpi-link ds-kpi-sub-line" to="/issues-wholesale">{`${stockValue.wAboveR} صنف جملته أعلى من قطاعيه`}</NavLink>}
                    </>}
                    tone="money"
                    extra="is-stock"
                />
            </div>
            <NavLink to="/sync" className="ds-sync-line">
                <span className={`ds-sync-dot${syncState.signedIn ? (syncState.busy ? ' is-busy' : ' is-on') : ''}`} aria-hidden="true" />
                <span>{syncState.signedIn
                    ? `${syncState.busy ? 'بيزامن…' : 'متصل'}${syncState.lastSync ? ` · آخر مزامنة ${syncState.lastSync}` : ' · لسه مزامنة ماحصلتش'}${syncState.pending > 0 ? ' · فيه تعديلات بتترفع' : ''}${syncState.retryIn > 0 ? ' · هيحاول تاني' : ''}${syncState.online ? '' : ' · مفيش نت'}`
                    : 'الشغل على الجهاز بس — دوس للمزامنة'}</span>
            </NavLink>

            {empty && (
                <div className="ds-empty-card">
                    <span className="ds-empty-ico"><Icon name="spark" size={22} /></span>
                    <div>
                        <b>لسه مفيش بيانات</b>
                        <p>ابدأ بقايمة الأسعار: ضيف أصنافك بسعر الجملة والقطاعي، وبعدها أول عميل وأول فاتورة.</p>
                        <NavLink to="/products" className="ds-cta">ضيف أول منتج</NavLink>
                    </div>
                </div>
            )}

            <SectionCard title="ابدأ من هنا" chip="خطوات سريعة">
                <div className="ds-quick">
                    <NavLink to="/orders" className="ds-quick-item">
                        <span className="ds-quick-ico"><Icon name="receipt" size={20} /></span>
                        <span><b>فاتورة جديدة</b><small>اختار العميل والأصناف</small></span>
                    </NavLink>
                    <NavLink to="/pricelist" className="ds-quick-item">
                        <span className="ds-quick-ico"><Icon name="tag" size={20} /></span>
                        <span><b>قايمة الأسعار</b><small>أسعار جملة وقطاعي</small></span>
                    </NavLink>
                    <NavLink to="/products" className="ds-quick-item">
                        <span className="ds-quick-ico"><Icon name="layers" size={20} /></span>
                        <span><b>المنتجات والمخزون</b><small>الكمية المتاحة على كل منتج</small></span>
                    </NavLink>
                    <NavLink to="/ageing" className="ds-quick-item">
                        <span className="ds-quick-ico"><Icon name="clock" size={20} /></span>
                        <span><b>أعمار الديون</b><small>مين عليه فلوس ومن إمتى</small></span>
                    </NavLink>
                    <NavLink to="/sync" className="ds-quick-item">
                        <span className="ds-quick-ico"><Icon name="users" size={20} /></span>
                        <span><b>مزامنة الأجهزة</b><small>نفس البيانات على كل الأجهزة</small></span>
                    </NavLink>
                </div>
            </SectionCard>

            <BackupCard />
        </>
    );
}

export function PriceListPage({ manage, embedded, issue }: { manage?: boolean; embedded?: boolean; issue?: 'retail' | 'wholesale' }) {
    const products = useLiveItems('products');
    const [query, setQuery] = useState('');
    const [added, setAdded] = useState<ProductRow[]>([]);
    const [showForm, setShowForm] = useState(false);
    const [cat, setCat] = useState('');
    const [catOpen, setCatOpen] = useState(false);
    // لو داس على قسم في الشاشة المؤقتة قبل ما التطبيق يقوم، نفتحه هنا
    useEffect(() => {
        const wanted = (window as unknown as { __bootSection?: string }).__bootSection;
        if (wanted) {
            (window as unknown as { __bootSection?: string }).__bootSection = '';
            setCat(wanted);
        }
    }, []);
    const customCatItems = useLiveItems('categories');
    const supplierItems = useLiveItems('suppliers');
    const [addedCats, setAddedCats] = useState<{ name: string; parent: string }[]>([]);
    const [addMode, setAddMode] = useState<'' | 'main' | 'sub'>('');
    const [newCatName, setNewCatName] = useState('');
    const [catNote, setCatNote] = useState('');
    const stockRows = useLiveItems('stock');
    const logItems = useLiveItems('price_log');
    const [zeroOpen, setZeroOpen] = useState(false);
    const [zeroNote, setZeroNote] = useState('');
    const [editNote, setEditNote] = useState('');
    const [delUnavail, setDelUnavail] = useState(false);
    const [delBusy, setDelBusy] = useState(false);
    const [listPage, setListPage] = useState(50);
    const [zeroBusy, setZeroBusy] = useState(false);
    const [qtyOver, setQtyOver] = useState<Record<string, number>>({});
    const stockIds = React.useRef<Record<string, string>>({});
    const [minOver, setMinOver] = useState<Record<string, number>>({});
    const [rowOver, setRowOver] = useState<Record<string, ProductRow>>({});
    const [deletedIds, setDeletedIds] = useState<Record<string, true>>({});
    const [availOver, setAvailOver] = useState<Record<string, 'yes' | 'no'>>({});
    const [openAvail, setOpenAvail] = useState(true);
    const [availFilter, setAvailFilter] = useState<'' | 'yes' | 'no'>('');
    const [editingId, setEditingId] = useState('');
    // صف المخزون بيتحدد بكود الصنف الأول، وبعدها بالاسم لو الاسم مش متكرر.
    // الاسم لوحده مش مفتاح أمين: لو اتنين أصناف بنفس الاسم، كمية واحد كانت بتتحسب للاتنين.
    // فهارس المخزون بتتبني مرة واحدة لكل تغيير في الأصناف أو صفوف المخزون، بدل بحث كامل لكل سطر
    const stockIndex = React.useMemo(() => buildStockIndex(products, stockRows), [products, stockRows]);
    const stockRowOf = (row: ProductRow) => stockRowFor(stockIndex, row);
    const qtyKey = (row: ProductRow) => String(row.id || norm(row.title));
    const stockApi: StockApi = {
        qtyOf: (row) => {
            const key = qtyKey(row);
            return key in qtyOver ? qtyOver[key] : stockQty(stockRowOf(row));
        },
        minOf: (row) => {
            const key = norm(row.title);
            if (key in minOver) return minOver[key];
            const match = /الحد الأدنى\s*(\d+)/.exec(String(stockRowOf(row)?.detail ?? ''));
            const value = match ? Number(match[1]) : 0;
            return value > 0 ? value : 5;
        },
        setQty: (row, qty) => {
            const key = qtyKey(row);
            setQtyOver((prev) => ({ ...prev, [key]: qty }));
            const edits = invoiceEditsFor('stock');
            if (!edits) return;
            try {
                const existing = stockRowOf(row);
                if (existing) edits.update(String(existing.id), { detail: stockDetailWith(existing, row.code, qty) });
                else if (stockIds.current[key]) edits.update(stockIds.current[key], { detail: stockDetailWith(undefined, row.code, qty) });
                else stockIds.current[key] = edits.add({ title: row.title, detail: stockDetailWith(undefined, row.code, qty) });
            } catch (error) { /* the number stays on screen */ }
        },
        isAvailable: (row) => isAvailable(row),
        toggleAvailable: (row) => toggleAvailable(row),
        recorded: (row) => hasStock(row),
    };

    const liveRows = products.map(parseProduct).filter((row) => !deletedIds[String(row.id || '')]).map((row) => (rowOver[row.id] ? { ...row, ...rowOver[row.id] } : row));
    const rows = [
        ...added.map((row) => (rowOver[row.id] ? { ...row, ...rowOver[row.id] } : row)).filter((row) => !deletedIds[String(row.id || '')]).filter((row) => !liveRows.some((live) => live.title === row.title && live.code === row.code)),
        ...liveRows,
    ];
    const hasStock = (row: ProductRow) => {
        const key = qtyKey(row);
        return key in qtyOver || !!stockRowOf(row);
    };
    const isAvailable = (row: ProductRow) => {
        const qty = stockApi.qtyOf(row);
        if (qty > 0) return true;
        if (hasStock(row)) return false;
        return (availOver[row.id] ?? row.available) === 'yes';
    };
    const toggleAvailable = (row: ProductRow) => {
        const next: 'yes' | 'no' = isAvailable(row) ? 'no' : 'yes';
        setAvailOver((prev) => ({ ...prev, [row.id]: next }));
        saveAvailability(products, row, next);
    };
    const availableRows = rows.filter(isAvailable);
    const unavailableRows = rows.filter((row) => !isAvailable(row));
    // القطع اللي بتتحسب: سطور المخزون اللي ليها صنف موجود بس (سطر صنف اتحذف مايفضلش محسوب)
    // لازم نمرّر صفوف الأصناف الأصلية (فيها الكود في الوصف) مش الصفوف المفكوكة، وإلا المطابقة بالكود بتضيع
    // والرقم بيطلع أقل من شاشة المخزون
    const stockPiecesTotal = stockPiecesFor(stockIndex, products, stockRows);
    const q = norm(query);
    const tree = (() => {
        const out = CAT_TREE.map((main) => ({ name: main.name, subs: [...main.subs] }));
        const all = [...customCatItems.map((item) => ({ name: String(item.title ?? '').trim(), parent: String(item.detail ?? '').trim() })), ...addedCats];
        all.forEach((entry) => {
            if (!entry.name) return;
            if (!entry.parent) {
                if (!out.some((main) => norm(main.name) === norm(entry.name))) out.push({ name: entry.name, subs: [] });
            } else {
                let main = out.find((candidate) => candidate.name === entry.parent);
                if (!main) { main = { name: entry.parent, subs: [] }; out.push(main); }
                if (!main.subs.some((sub) => norm(sub) === norm(entry.name))) main.subs.push(entry.name);
            }
        });
        return out;
    })();
    const leafCats = tree.flatMap((main) => (main.subs.length ? main.subs.map((sub) => main.name + CAT_SEP + sub) : [main.name]));
    const catNames = [...leafCats, ...rows.map((row) => row.category).filter((name) => name && leafCats.indexOf(name) === -1).filter((name, index, all) => all.indexOf(name) === index)];
    const catCounts = catNames.map((name) => ({ name, count: rows.filter((row) => row.category === name).length }));
    const noCat = rows.filter((row) => !row.category).length;
    const mainSubs = (name: string) => tree.find((main) => main.name === name)?.subs ?? [];
    const isMainCat = (name: string) => tree.some((main) => main.name === name);
    const inMain = (row: ProductRow, name: string) => row.category === name || row.category.indexOf(name + CAT_SEP) === 0;
    const topMains = [...tree.map((main) => main.name), ...catNames.filter((name) => leafCats.indexOf(name) === -1 && name.indexOf(CAT_SEP) === -1 && !tree.some((main) => main.name === name))];
    const catParent = cat.indexOf(CAT_SEP) > 0 ? cat.split(CAT_SEP)[0] : '';
    const catLast = cat === '__none' ? 'بدون تصنيف' : cat.split(CAT_SEP).pop() || '';
    const addCategory = () => {
        const name = newCatName.trim().replace(/[·›]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!name) { setCatNote('اكتب اسم القسم الأول.'); return; }
        const parent = addMode === 'sub' ? (catParent || cat) : '';
        const exists = parent ? mainSubs(parent).some((sub) => norm(sub) === norm(name)) : tree.some((main) => norm(main.name) === norm(name));
        if (exists) { setCatNote('القسم ده موجود بالفعل.'); return; }
        const edits = invoiceEditsFor('categories');
        if (edits) {
            try { edits.add({ title: name, detail: parent }); } catch (error) { /* بيفضل على الشاشة */ }
        }
        // القسم الجديد بياخد مورد بنفس الاسم على طول
        ensureSupplierForSection(parent ? parent + CAT_SEP + name : name);
        setAddedCats((prev) => [...prev, { name, parent }]);
        setAddMode(''); setNewCatName(''); setCatNote('');
        setCat(parent ? parent + CAT_SEP + name : name); setOpenAvail(true); setAvailFilter('');
    };
    const byCat = cat ? rows.filter((row) => (cat === '__none' ? !row.category : isMainCat(cat) ? inMain(row, cat) : row.category === cat)) : rows;
    const noQtyInCat = React.useMemo(() => {
        if (!cat) return 0;
        return byCat.filter((row) => !hasStock(row)).length;
    }, [cat, byCat, stockRows, qtyOver]);
    const filtered = q
        ? byCat.filter((row) => matchItem({ title: row.title, detail: `${row.code} ${row.unit} ${row.wholesale} ${row.category}`, price: row.retail }, q))
        : byCat;
    // three tiers: both prices, then exactly one price, then none; a stable sort keeps his order inside each tier
    const priceTier = (row: ProductRow) => {
        const hasWs = !!row.wholesale;
        const hasRt = !!row.retail;
        return hasWs && hasRt ? 0 : hasWs || hasRt ? 1 : 2;
    };
    useEffect(() => { setListPage(50); }, [cat, q, availFilter]);
    const stateOk = (row: ProductRow) => (availFilter === '' ? true : availFilter === 'yes' ? isAvailable(row) : !isAvailable(row));
    const shown = filtered.filter(stateOk).slice().sort((a, b) => priceTier(a) - priceTier(b));

    const zeroTargets = byCat.filter((row) => {
        const rt = String(row.retail ?? '').trim();
        const ws = String(row.wholesale ?? '').trim();
        return (rt !== '' && rt !== '0') || (ws !== '' && ws !== '0');
    });
    const zeroBackups = logItems
        .map((item) => {
            try {
                const parsed = JSON.parse(String(item.data ?? ''));
                return parsed && parsed.kind === 'zero-section' ? { id: String(item.id ?? ''), data: String(item.data ?? ''), parsed } : null;
            } catch (error) {
                return null;
            }
        })
        .filter(Boolean)
        .slice()
        .reverse() as Array<{ id: string; data: string; parsed: { fileName?: string; count?: number; dateText?: string; section?: string } }>;

    const downloadJson = (text: string, name: string) => {
        try {
            const blob = new Blob([text], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = name;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (error) { /* التنزيل ممنوع جوه الفايل؛ النسخة في السجل */ }
    };

    const zeroSectionPrices = () => {
        if (zeroBusy || !cat) return;
        setZeroBusy(true);
        const sectionName = catLast || cat;
        const targets = zeroTargets.slice();
        if (targets.length === 0) {
            setZeroNote('مفيش أسعار متسجلة في القسم ده عشان تتصفر.');
            setZeroBusy(false);
            return;
        }
        const d = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const dateText = `${d.getDate()} ${['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][d.getMonth()]} ${d.getFullYear()} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        const fileName = `abbasi-prices-before-zero-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
        const items = byCat.map((row) => ({ code: row.code, name: row.title, oldWholesale: row.wholesale, oldRetail: row.retail }));
        const text = JSON.stringify({ kind: 'zero-section', section: sectionName, dateText, fileName, count: targets.length, items }, null, 2);

        const logEdits = invoiceEditsFor('price_log');
        let savedId = '';
        try {
            savedId = logEdits ? logEdits.add({ title: `تصفير أسعار قسم ${sectionName}`, detail: `${targets.length} صنف اتصفروا · ${dateText}`, data: text }) : '';
        } catch (error) {
            savedId = '';
        }
        if (!logRowStored(savedId, text)) {
            setZeroNote('مش قادر أحفظ نسخة الأسعار القديمة، فمفيش أي سعر اتغير. جرّب تاني.');
            setZeroBusy(false);
            return;
        }
        downloadJson(text, fileName);

        const productEdits = invoiceEditsFor('products');
        let done = 0;
        targets.forEach((row) => {
            const source = products.find((item) => String(item.id ?? '') === String(row.id));
            if (!source || !productEdits) return;
            const parts = String(source.detail ?? '').split('·').map((part) => part.trim()).filter(Boolean);
            const index = parts.findIndex((part) => /^جملة/.test(part));
            const detail = index >= 0 ? parts.map((part, i) => (i === index ? 'جملة 0' : part)).join(' · ') : parts.join(' · ');
            try {
                productEdits.update(String(source.id), { price: '0', detail });
                done += 1;
            } catch (error) { /* السطر ده بيفضل زي ما هو */ }
        });
        setZeroNote(`اتصفّرت أسعار ${done} صنف في قسم ${sectionName}. الأسعار القديمة اتحفظت في ${fileName} وفي سجل تحديث الأسعار.`);
        setZeroOpen(false);
        setZeroBusy(false);
    };

    const saveProductEdit = (row: ProductRow, value: ProductEdit) => {
        const cleanPack = value.pack.replace(/[^\d.]/g, '');
        const head = [value.code, value.unit].filter(Boolean).join(' · ');
        const cleanCat = value.category.replace(/·/g, ' ');
        const cleanCost = String(value.cost ?? '').replace(/[^\d.]/g, '');
        const detail = [head, value.wholesale ? `جملة ${value.wholesale}` : '', cleanCost ? `شراء ${cleanCost}` : '', cleanCat ? `تصنيف ${cleanCat}` : '', cleanPack && Number(cleanPack) > 0 ? `الكرتونة ${cleanPack}` : ''].filter(Boolean).join(' · ');
        const updated: ProductRow = { ...row, title: value.name, code: value.code, unit: value.unit, category: cleanCat, pack: cleanPack, wholesale: value.wholesale, retail: value.retail, cost: cleanCost, priceColor: value.priceColor, box: value.box, carton: value.carton };
        const qty = Math.max(0, Number(value.qty) || 0);
        const stockRow = stockRowOf(row);
        setRowOver((prev) => ({ ...prev, [row.id]: updated }));
        setMinOver((prev) => ({ ...prev, [norm(value.name)]: value.min }));
        setQtyOver((prev) => ({ ...prev, [String(row.id || norm(value.name))]: qty }));
        setEditingId('');
        const productEdits = invoiceEditsFor('products');
        if (productEdits) {
            try {
                if (products.some((item) => String(item.id ?? '') === row.id)) {
                    const extra: Record<string, unknown> = {
                        price_color: value.priceColor.trim() || null,
                        box: value.box.trim() || null,
                        carton: value.carton.trim() || null,
                    };
                    productEdits.update(row.id, { title: value.name, detail, price: value.retail, ...extra });
                }
            } catch (error) { /* the change stays on screen */ }
        }
        const stockEdits = invoiceEditsFor('stock');
        if (stockEdits) {
            try {
                if (stockRow) stockEdits.update(String(stockRow.id), { title: value.name, detail: stockDetailWithMin(stockRow, value.code, qty, value.min) });
                else stockEdits.add({ title: value.name, detail: stockDetailWithMin(undefined, value.code, qty, value.min) });
            } catch (error) { /* the change stays on screen */ }
        }
        // تأكيد إن التعديل وصل فعلاً للمخزن: نقرأ المحفوظ ونتأكد قبل ما نقول اتحفظ
        const stored = (() => {
            try {
                const raw = localStorage.getItem('abbasi-app-v2');
                const db = raw ? JSON.parse(raw) : null;
                const savedProducts = db && db.collections ? db.collections.products : null;
                const savedStock = db && db.collections ? db.collections.stock : null;
                const productRow = Array.isArray(savedProducts) ? savedProducts.find((item: { id?: string }) => String(item.id) === row.id) : null;
                const stockRowSaved = Array.isArray(savedStock) ? savedStock.find((item: { title?: string }) => norm(String(item.title ?? '')) === norm(value.name)) : null;
                const qtyMatch = /المتاح\s*(-?[\d.]+)/.exec(String(stockRowSaved ? stockRowSaved.detail : ''));
                return {
                    priceOk: !!productRow && String(productRow.price ?? '') === String(value.retail ?? ''),
                    qtyOk: !!qtyMatch && Number(qtyMatch[1]) === qty,
                };
            } catch (error) {
                return { priceOk: false, qtyOk: false };
            }
        })();
        if (!stored.priceOk || !stored.qtyOk) {
            setEditNote(`مش قادر أحفظ تعديل "${value.name}" في المخزن. جرّب تاني، ولو كرر معاك اقفل التطبيق وافتحه.`);
        } else {
            const becameAvailable = qty > 0 && availFilter === 'no';
            setEditNote(`اتحفظ "${value.name}": الكمية ${qty} · جملة ${value.wholesale || '—'} · قطاعي ${value.retail || '—'}${becameAvailable ? ' · بقى متوفر وهتلاقيه في المتوفر' : ''}.`);
        }
    };

    // حذف الأصناف غير المتوفرة: حذف ناعم (deleted_at) — بتختفي من القايمة والبحث،
    // والفواتير القديمة وكشوف الحساب بتفضل زي ما هي لأن سطورها محفوظة في الفاتورة نفسها
    const deleteUnavailable = async () => {
        const targets = unavailableRows;
        if (!targets.length) return;
        setDelBusy(true);
        // سطور المخزون بتتحدد قبل الحذف، وبتتشال مع الأصناف زي ما بيحصل في حذف صنف واحد
        const targetIds = new Set(targets.map((row) => String(row.id || '')));
        const deletedTitles = new Set(targets.map((row) => norm(String(row.title || ''))));
        const aliveTitles = new Set(products.filter((item) => !targetIds.has(String(item.id ?? ''))).map((item) => norm(String(item.title ?? ''))));
        const stockIds = [
            ...targets.map((row) => stockRowOf(row)).filter((row): row is Record<string, unknown> => Boolean(row)).map((row) => String(row.id ?? '')),
            // سطور مخزون بنفس اسم الصنف المحذوف ومفيش صنف باقي بنفس الاسم (المطابقة بالكود ساعات بتفوتها)
            // بس السطور الفاضية (المتاح 0): أي سطر فيه قطع مابنلمسوش، عشان الجرد ما ينقصش
            ...stockRows.filter((row) => stockQty(row) === 0 && deletedTitles.has(norm(String(row.title ?? ''))) && !aliveTitles.has(norm(String(row.title ?? '')))).map((row) => String(row.id ?? '')),
        ].filter((id, index, all) => id && all.indexOf(id) === index);
        await snapshotLocal('قبل حذف المنتجات غير المتوفرة');
        const done = markProductsDeleted(targets.map((row) => String(row.id || '')).filter(Boolean));
        if (stockIds.length) removeStockRows(stockIds);
        setDelBusy(false);
        setDelUnavail(false);
        if (!done) { setEditNote('مش قادر أحذف دلوقتي — افتح التطبيق من حسابك وجرب تاني.'); return; }
        markProductsHidden(targets.map((row) => String(row.id || '')).filter(Boolean));
        setEditNote(`اتحذف ${done} صنف غير متوفر. بنزامن دلوقتي…`);
        try {
            const result = await syncNow();
            setEditNote(result.ok
                ? `اتحذف ${done} صنف غير متوفر واتزامن مع السيرفر. الفواتير القديمة زي ما هي.`
                : `اتحذف ${done} صنف على الجهاز، والمزامنة هتحصل لما النت/الجلسة ترجع.`);
        } catch (error) {
            setEditNote(`اتحذف ${done} صنف على الجهاز.`);
        }
    };

    const deleteProduct = (row: ProductRow) => {
        const id = String(row.id || '');
        if (!id) return;
        setDeletedIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
        markProductDeleted(id);
        setEditingId('');
        // سطر المخزون بتاع الصنف بيتشال معاه، عشان كميته ماتفضلش محسوبة في الجرد ولا تتنقل لصنف جديد بنفس الاسم
        const stockRow = stockRowOf(row);
        if (stockRow) {
            try { invoiceEditsFor('stock')?.remove(String(stockRow.id ?? '')); } catch (error) { /* the product still goes */ }
        }
        const edits = invoiceEditsFor('products');
        if (!edits) return;
        try { edits.remove(id); } catch (error) { /* the row stays hidden on screen */ }
    };

    // نقل صنف: بيغيّر القسم بس في وصف الصنف، من غير ما يلمس الكمية أو الأسعار
    const moveProduct = (row: ProductRow, section: string) => {
        const clean = String(section || '').trim().replace(/·/g, ' ');
        if (!clean) return;
        const before = String(row.category || '').trim();
        if (norm(before) === norm(clean)) return;
        const raw = products.find((item) => String(item.id ?? '') === String(row.id));
        const productEdits = invoiceEditsFor('products');
        if (productEdits && raw) {
            try { productEdits.update(String(row.id), { detail: detailWithSection(String(raw.detail ?? ''), clean) }); } catch (error) { /* the row keeps its old place */ }
        }
        setRowOver((prev) => ({ ...prev, [row.id]: { ...row, category: clean } }));
        setEditingId('');
        setEditNote(`اتنقل "${row.title}" من قسم ${before || 'بدون تصنيف'} لقسم ${clean}. الكمية والأسعار والفواتير القديمة زي ما هي.`);
    };

    const productEditor: ProductEditor = {
        editingId,
        cats: catNames,
        minOf: (row) => stockApi.minOf(row),
        qtyOf: (row) => stockApi.qtyOf(row),
        onToggle: (row) => setEditingId(editingId === (row.id || row.title) ? '' : (row.id || row.title)),
        onDelete: (row) => deleteProduct(row),
        onMove: (row, section) => moveProduct(row, section),
        onEdit: (row) => setEditingId(row.id || row.title),
        onSave: saveProductEdit,
    };

    if (issue) {
        const issueRows = rows.filter((row) => {
            const qty = stockApi.qtyOf(row);
            if (!(qty > 0)) return false;
            const w = num(row.wholesale);
            const r = num(row.retail);
            return issue === 'retail' ? r === 0 : w > 0 && r > 0 && w > r;
        });
        const retailIssue = issue === 'retail';
        return (
            <>
                <div className="ds-hero is-light">
                    <div className="ds-hero-top">
                        <span className="ds-hero-ico"><Icon name="list" size={22} /></span>
                        <span className="ds-hero-chip">{retailIssue ? 'سعر ناقص' : 'سعر أعلى'}</span>
                    </div>
                    <p className="ds-hero-title">{retailIssue ? 'أصناف من غير سعر قطاعي' : 'أصناف جملتها أعلى من قطاعيها'}</p>
                    <p className="ds-hero-sub">{retailIssue ? 'الأصناف المتوفرة اللي لسه مالهاش سعر قطاعي. افتح الصنف وسجّل السعر.' : 'أصناف سعر الجملة فيها أعلى من القطاعي. راجع السعرين وعدّل اللي محتاج تعديل.'}</p>
                </div>
                <SectionCard
                    title={retailIssue ? 'من غير سعر قطاعي' : 'جملة أعلى من قطاعي'}
                    chip={`${issueRows.length} صنف`}
                    lead={retailIssue ? 'دوس على الصنف عشان تكتب سعر القطاعي.' : 'دوس على الصنف عشان تعدّل السعر.'}
                >
                    {issueRows.length === 0 && <EmptyHint text="مفيش أصناف في الحالة دي دلوقتي." />}
                    {issueRows.length > 0 && <ProductRows rows={issueRows} stock={stockApi} editor={productEditor} />}
                </SectionCard>
                <NavLink className="ds-catall" to="/">
                    <span className="ds-catall-label">رجوع للرئيسية</span>
                </NavLink>
            </>
        );
    }

    return (
        <>
            {!embedded && <div className="ds-hero is-light">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="list" size={22} /></span>
                    <span className="ds-hero-chip">جملة وقطاعي</span>
                </div>
                <p className="ds-hero-title">{manage ? 'المنتجات' : 'قايمة الأسعار'}</p>
                <p className="ds-hero-sub">{manage ? 'ضيف منتجاتك وصنّفها، وشوف عددهم وأسعارهم.' : 'المنتجات كلها بسعر الجملة والقطاعي، وبحث بالاسم أو الكود.'}</p>
            </div>}

{manage && !embedded && (
<>
{cat ? (<>
<div className="ds-catback">
    <button type="button" className="ds-back-btn" onClick={() => { setCat(''); setAddMode(''); setNewCatName(''); setCatNote(''); }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5.5l6.5 6.5L9 18.5" /></svg>
        <span>رجوع</span>
    </button>
    <span className="ds-catback-name">{cat === '__none' ? 'بدون تصنيف' : (cat.split(CAT_SEP).pop() || cat)}</span>
    <span className="ds-catback-count">{`${shown.length} صنف`}</span>
</div>
{noQtyInCat > 0 && <div className="ds-catnote">{`${noQtyInCat} صنف من غير كمية مسجّلة`}</div>}
</>) : (
<button type="button" className={`ds-catall${cat === '' ? ' is-on' : ''}`} onClick={() => { setCat(''); setOpenAvail(true); setAvailFilter(''); }}>
    <span className="ds-catall-label">جميع الأقسام</span>
    <i>{rows.length}</i>
</button>
)}
<div className="ds-catsec">
    {!cat && <div className="ds-catstrip" role="tablist" aria-label="أقسام المنتجات">
        {topMains.map((name) => (
            <button type="button" key={name} className={`ds-catpill${(cat === name || catParent === name) ? ' is-on' : ''}`} onClick={() => { setCat(name); setOpenAvail(true); setAvailFilter(''); }}><span className="ds-catpill-name">{name}</span><i>{rows.filter((row) => inMain(row, name)).length}</i></button>
        ))}
        {noCat > 0 && rows.length > noCat && (
            <button type="button" className={`ds-catpill${cat === '__none' ? ' is-on' : ''}`} onClick={() => { setCat('__none'); setOpenAvail(true); setAvailFilter(''); }}><span className="ds-catpill-name">بدون تصنيف</span><i>{noCat}</i></button>
        )}
        <button type="button" className={`ds-catpill is-add${addMode === 'main' ? ' is-on' : ''}`} onClick={() => { setAddMode(addMode === 'main' ? '' : 'main'); setNewCatName(''); setCatNote(''); }}><span className="ds-catpill-name">+ أضف قسم</span></button>
    </div>}
    {!cat && (isMainCat(cat) || catParent) && mainSubs(catParent || cat).length > 0 && (
        <div className="ds-catstrip is-sub">
            <button type="button" className={`ds-catpill is-sub${isMainCat(cat) ? ' is-on' : ''}`} onClick={() => setCat(catParent || cat)}><span className="ds-catpill-name">كل {catParent || cat}</span><i>{rows.filter((row) => inMain(row, catParent || cat)).length}</i></button>
            {mainSubs(catParent || cat).map((sub) => (
                <button type="button" key={sub} className={`ds-catpill is-sub${cat === (catParent || cat) + CAT_SEP + sub ? ' is-on' : ''}`} onClick={() => { setCat((catParent || cat) + CAT_SEP + sub); setOpenAvail(true); setAvailFilter(''); }}><span className="ds-catpill-name">{sub}</span><i>{rows.filter((row) => row.category === (catParent || cat) + CAT_SEP + sub).length}</i></button>
            ))}
        </div>
    )}
    {cat && cat !== '__none' && (() => {
        const sups = supplierItems
            .map(parseSupplierRow)
            .filter((row) => row.name && row.cats.some((entry) => entry === cat || cat.indexOf(entry + CAT_SEP) === 0 || entry.indexOf(cat + CAT_SEP) === 0));
        const title = cat.split(CAT_SEP).pop() || cat;
        return (
            <div className="ds-cat-sups">
                <div className="ds-cat-sups-head">
                    <b className="ds-cat-sups-title">{`موردين ${title}`}</b>
                    <i>{sups.length > 0 ? `${sups.length} مورد` : 'مفيش'}</i>
                </div>
                {sups.length === 0 && <p className="ds-cat-sups-empty">مفيش موردين مسجلين على القسم ده لسه. سجلهم من قسم الموردين واختار القسم ده.</p>}
                {sups.map((row) => (
                    <NavLink key={row.id || row.name} to={supplierLinkTo(row.name)} className="ds-cat-sup" onClick={() => { openSupplierFromSection(row.name); }}>
                        <b>{row.name}</b>
                        <small>{[row.phone, row.area].filter(Boolean).join(' · ') || 'من غير تليفون'}</small>
                    </NavLink>
                ))}
            </div>
        );
    })()}
    {manage && cat && cat !== '__none' && (
        <div className="ds-zero">
            <div className="ds-zero-head">
                <b className="ds-zero-title">{`أسعار قسم ${catLast}`}</b>
                <button type="button" className="ds-zero-btn" onClick={() => { setZeroOpen(true); setZeroNote(''); }}>صفّر أسعار القسم</button>
            </div>
            {zeroOpen && (
                <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد تصفير أسعار القسم">
                    <div className="ds-confirm">
                        <div className="ds-confirm-icon" aria-hidden="true">
                            <Icon name="tag" size={26} />
                        </div>
                        <b className="ds-confirm-title">{`هتصفّر أسعار قسم ${catLast}؟`}</b>
                        <p className="ds-confirm-name">{`${zeroTargets.length} صنف هيتغير سعرهم من ${byCat.length} صنف في القسم`}</p>
                        <p className="ds-confirm-note">هنحفظ كل الأسعار القديمة في ملف تنزّله الأول، وفي سجل تحديث الأسعار. لو الحفظ فشل مفيش أي سعر هيتغير. الكميات والمخزون والفواتير مش هيتلمسوا.</p>
                        <div className="ds-confirm-actions">
                            <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setZeroOpen(false)} disabled={zeroBusy}>إلغاء</button>
                            <button type="button" className="ds-danger-solid" onClick={zeroSectionPrices} disabled={zeroBusy}>{zeroBusy ? 'بيتصفر…' : 'أيوه، صفّر'}</button>
                        </div>
                    </div>
                </div>
            )}
            {zeroNote && <p className="ds-zero-note">{zeroNote}</p>}
            {zeroBackups.length > 0 && (
                <div className="ds-zero-files">
                    <b className="ds-zero-files-title">نسخ الأسعار القديمة</b>
                    {zeroBackups.slice(0, 5).map((item) => (
                        <div className="ds-zero-file" key={item.id}>
                            <span className="ds-zero-file-name">{item.parsed.fileName || 'نسخة'}</span>
                            <small>{`${item.parsed.count ?? 0} صنف · ${item.parsed.dateText || ''}`}</small>
                            <button type="button" className="ds-link-btn" onClick={() => downloadJson(item.data, item.parsed.fileName || 'abbasi-prices-before-zero.json')}>نزّل تاني</button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )}
    {addMode && (
        <div className="ds-catadd">
            <label className="ds-field-label" htmlFor="ds-newcat">{addMode === 'sub' ? `اسم القسم الفرعي جوه ${catParent || cat}` : 'اسم القسم الجديد'}</label>
            <input id="ds-newcat" className="ds-input" value={newCatName} onChange={(event) => setNewCatName(event.target.value)} placeholder={addMode === 'sub' ? 'مثال: اسم ماركة أو نوع' : 'مثال: لقمة جديدة'} />
            {catNote && <p className="ds-catnote">{catNote}</p>}
            <div className="ds-save-row">
                <FileButton onClick={addCategory}>أضف القسم</FileButton>
                <button type="button" className="ds-link-btn" onClick={() => { setAddMode(''); setNewCatName(''); setCatNote(''); }}>إلغاء</button>
            </div>
        </div>
    )}
</div>
<div className="ds-catsep" aria-hidden="true" />
</>
)}

            {manage && (
                <div className="ds-counts">
                    <button type="button" className={`ds-count${availFilter === 'yes' ? ' is-open' : ''}`} onClick={() => { setAvailFilter(availFilter === 'yes' ? '' : 'yes'); setOpenAvail(true); }} aria-expanded={availFilter === 'yes'}>
                        <span className="ds-count-top">
                            <span className="ds-count-ico"><Icon name="box" size={17} /></span>
                            <span className="ds-count-num">{availableRows.length}</span>
                            <svg className="ds-count-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 9 12 15.5 18.5 9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </span>
                        <span className="ds-count-label">عدد منتجات متوفرة</span>
                    </button>
                    <button type="button" className={`ds-count is-missing${availFilter === 'no' ? ' is-open' : ''}`} onClick={() => { setAvailFilter(availFilter === 'no' ? '' : 'no'); setOpenAvail(true); }} aria-expanded={availFilter === 'no'}>
                        <span className="ds-count-top">
                            <span className="ds-count-ico"><Icon name="plus" size={17} /></span>
                            <span className="ds-count-num">{unavailableRows.length}</span>
                            <svg className="ds-count-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 9 12 15.5 18.5 9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </span>
                        <span className="ds-count-label">عدد منتجات غير متوفرة</span>
                    </button>
                    <div className="ds-count is-static">
                        <span className="ds-count-top">
                            <span className="ds-count-ico"><Icon name="box" size={17} /></span>
                            <span className="ds-count-num">{stockPiecesTotal}</span>
                        </span>
                        <span className="ds-count-label">عدد القطع المتوفرة</span>
                    </div>
                </div>
            )}
            {manage && unavailableRows.length > 0 && (
                <div className="ds-delunavail">
                    {delUnavail ? (
                        <>
                            <button type="button" className="ds-delunavail-btn is-sure" onClick={() => { void deleteUnavailable(); }} disabled={delBusy}>
                                {delBusy ? 'بيحذف…' : `تأكيد حذف ${unavailableRows.length} صنف`}
                            </button>
                            <button type="button" className="ds-link-btn" onClick={() => setDelUnavail(false)}>رجوع</button>
                        </>
                    ) : (
                        <button type="button" className="ds-delunavail-btn" onClick={() => setDelUnavail(true)}>
                            {`احذف المنتجات غير المتوفرة (${unavailableRows.length})`}
                        </button>
                    )}
                    <p className="ds-hint">
                        {delUnavail
                            ? 'دوس «تأكيد حذف» والحذف هيحصل. بياخد نسخة محلية قبلها، وبيزامن بعدها.'
                            : 'بيتشالوا من القايمة والبحث، ومش بيظهروا في الأسعار. الفواتير القديمة وكشوف الحساب بتفضل بأسمائهم وأرقامهم زي ما هي.'}
                    </p>
                </div>
            )}

        
            {openAvail && (
            <SectionCard title={manage && !embedded && cat ? catLast : 'المنتجات والأسعار'} chip={q || cat || availFilter ? `${shown.length} من ${rows.length}` : `${rows.length} منتج`} lead="كل منتج بسعرين: الجملة والقطاعي.">
                {editNote && (
                    <p className="ds-edit-note" role="status">{editNote}</p>
                )}
                {availFilter !== '' && (
                    <div className="ds-filter">
                        <span className="ds-filter-text">{availFilter === 'yes' ? `بتعرض المتوفر بس · ${shown.length} صنف` : `بتعرض غير المتوفر بس · ${shown.length} صنف`}</span>
                        <button type="button" className="ds-filter-clear" onClick={() => setAvailFilter('')}>شوف كل المنتجات</button>
                    </div>
                )}
                <SearchPanel
                    label="ابحث في القايمة"
                    placeholder="اسم المنتج أو الكود"
                    value={query}
                    onChange={setQuery}
                    shown={shown.length}
                    total={rows.length}
                    variant="nav"
                />
                {manage && (
                    <>
                <button type="button" className="ds-add-btn" onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>
                    <Icon name={showForm ? 'check' : 'plus'} size={18} />
                    <span>{showForm ? 'اقفل الفورم' : (cat && cat !== '__none' ? `أضف منتج في ${catLast}` : 'أضف منتج جديد')}</span>
                </button>
                {showForm && (
                    <div className="ds-add-panel">
                        <ProductForm key={cat} initialCat={cat && cat !== '__none' && !(isMainCat(cat) && mainSubs(cat).length > 0) ? cat : ''} cats={catNames} onAdded={(row, qty) => { setAdded((prev) => [row, ...prev]); if (qty > 0) stockApi.setQty(row, qty); }} />
                    </div>
                )}
                    </>
                )}
                {false && (rows.length > 0 || manage) && (
                    <div className="ds-catdrop">
                        <button type="button" className={`ds-catdrop-btn${catOpen ? ' is-open' : ''}`} onClick={() => setCatOpen(!catOpen)}>
                            <span>{cat === '' ? 'جميع الأقسام' : cat === '__none' ? 'بدون تصنيف' : cat}</span>
                            <i>{cat === '' ? rows.length : cat === '__none' ? noCat : (catCounts.find((e) => e.name === cat)?.count ?? 0)}</i>
                            <b aria-hidden="true">▾</b>
                        </button>
                        {catOpen && (
                            <div className="ds-catdrop-list">
                                <button type="button" className={`ds-catdrop-item${cat === '' ? ' is-on' : ''}`} onClick={() => { setCat(''); setCatOpen(false); }}>جميع الأقسام <i>{rows.length}</i></button>
                                {catCounts.map((entry) => (
                                    <button type="button" key={entry.name} className={`ds-catdrop-item${cat === entry.name ? ' is-on' : ''}`} onClick={() => { setCat(entry.name); setCatOpen(false); }}>{entry.name} <i>{entry.count}</i></button>
                                ))}
                                {noCat > 0 && catCounts.length > 0 && (
                                    <button type="button" className={`ds-catdrop-item${cat === '__none' ? ' is-on' : ''}`} onClick={() => { setCat('__none'); setCatOpen(false); }}>بدون تصنيف <i>{noCat}</i></button>
                                )}
                            </div>
                        )}
                    </div>
                )}
                {manage && rows.length === 0 && <EmptyHint text={manage ? 'لسه مفيش منتجات. دوس أضف منتج جديد وتضيف أول واحد بسعر الجملة والقطاعي.' : 'لسه مفيش منتجات. ضيفهم من تاب المنتجات وهيظهروا هنا بسعريهم.'} />}
                {manage && rows.length > 0 && shown.length === 0 && <EmptyHint text={q ? 'مفيش منتج بالاسم أو الكود ده. جرب كلمة تانية، أو أول حرفين من الكود.' : availFilter === 'yes' ? 'مفيش صنف متوفر دلوقتي. كل الكميات صفر.' : availFilter === 'no' ? 'كل أصناف القسم ده متوفرة.' : 'مفيش منتج في القسم ده.'} />}
                {!manage && (
                    <div className="ds-pl-table-wrap">
                        <table className="ds-pl-table">
                            <thead>
                                <tr><th>#</th><th>الكود</th><th>الصنف</th><th>الوحدة</th><th>سعر الجملة</th><th className="is-retail">سعر القطاعي</th></tr>
                            </thead>
                            <tbody>
                                {shown.map((row, index) => {
                                    const tier = priceTier(row);
                                    return (
                                    <tr key={row.id || row.title} className={tier === 2 ? 'is-noprice' : tier === 1 ? 'is-halfprice' : ''}>
                                        <td>{index + 1}</td>
                                        <td dir="ltr"><b>{row.code || '—'}</b></td>
                                        <td className="ds-pl-name">
                                            <b className="ds-pl-title">{row.title}<PianoTag section={row.category} /></b>
                                            {row.category && <small className="ds-pl-catline">{row.category}</small>}
                                        </td>
                                        <td>{row.unit || '—'}</td>
                                        <td><b>{row.wholesale || <i className={`ds-pl-gap${tier === 1 ? ' is-half' : ''}`}>—</i>}</b></td>
                                        <td className="is-retail"><b>{row.retail || <i className={`ds-pl-gap${tier === 1 ? ' is-half' : ''}`}>—</i>}</b></td>
                                    </tr>
                                    );
                                })}
                                {shown.length === 0 && <tr><td colSpan={6} className="ds-pl-empty">{rows.length === 0 ? 'لسه مفيش أصناف. ضيفها من تاب المنتجات وهتظهر هنا.' : 'مفيش صنف بالاسم أو الكود ده.'}</td></tr>}
                            </tbody>
                        </table>
                    </div>
                )}
                {manage && !embedded && !cat && !q && availFilter === '' && rows.length > 0 && <EmptyHint text="اختار قسم من فوق عشان تشوف الأصناف اللي جواه، أو ابحث بالاسم أو الكود." />}
                {manage && (embedded || cat || q || availFilter !== '') && shown.length > 0 && <ProductRows rows={shown.slice(0, listPage)} stock={manage ? stockApi : undefined} editor={manage ? productEditor : undefined} showCost={!!manage && !issue} />}
                {manage && shown.length > listPage && (
                    <button type="button" className="ds-more-toggle" onClick={() => setListPage((value) => value + 50)}>
                        <span>{`شوف المزيد (${Math.min(listPage, shown.length)} من ${shown.length})`}</span>
                        <b aria-hidden="true">▾</b>
                    </button>
                )}
                {rows.length > 0 && (
                    <div className="ds-pl-legend">
                        <span><i className="ds-dot" /> سعر الجملة: للعملاء اللي بيشتروا بالكمية</span>
                        <span><i className="ds-dot is-retail" /> سعر القطاعي: للبيع للعميل العادي</span>
                    </div>
                )}
            </SectionCard>
            )}

        </>
    );
}

// الجهاز اللي لسه على الكتالوج التجريبي: بنقول له بالنص إن ده مش شغله، ونوديه يسجّل دخول.
// من غير السطر ده الشاشة كانت بتعرض ١٠٤٩ صنف مش أصنافه وكأنهم أصنافه، وأرقامهم صفر.
function SeedOnlyCard({ signedIn, busy, note, onGo }: { signedIn: boolean; busy: boolean; note: string; onGo: () => void }) {
    return (
        <>
            <div className="ds-bridge-warn" role="alert">
                <b>الجهاز ده لسه مفيهوش شغلك</b>
                <span>التطبيق فتح على الجهاز ده أول مرة، ومفيش عليه بيانات محفوظة. القايمة اللي كانت ظاهرة كتالوج تجريبي مش أصنافك، وبياناتك على السيرفر زي ما هي وماحصلش فيها أي تعديل.</span>
            </div>
            <SectionCard title="نزّل بياناتك على الجهاز ده" lead="سجّل دخول بنفس الإيميل والباسورد، والتطبيق هينزّل كل شغلك لوحده.">
                <div className="ds-save-row">
                    <FileButton onClick={onGo}>{signedIn ? 'افتح شاشة المزامنة' : 'سجّل دخول ونزّل بياناتي'}</FileButton>
                </div>
                {signedIn && <p className="ds-hint">{busy ? 'بينزّل بياناتك دلوقتي… استنى ثانية.' : note || 'الدخول شغال — بينزّل بياناتك.'}</p>}
            </SectionCard>
        </>
    );
}

export function App() {
    const bridge = useBridgeOwner();
    const location = useLocation();
    const navigate = useNavigate();
    const [syncState, setSyncState] = React.useState(getStatus());
    React.useEffect(() => subscribeSync(() => setSyncState({ ...getStatus() })), []);
    const screenPath = location.pathname.replace(/\/+$/, '') || '/';
    const homeScreen = screenPath === '/';
    const screenLabel = (NAV.find((item) => item.to === screenPath) || { label: 'الرئيسية' }).label;
    // نسخة التطبيق المستقل بس: لو الجهاز لسه على الكتالوج التجريبي، الشاشات بتتقفل لحد ما ينزّل شغله
    const standalone = typeof window !== 'undefined' && (window as unknown as { __standaloneApp?: boolean }).__standaloneApp === true;
    const seedOnly = standalone && syncState.onSeed && screenPath !== '/sync';
    useEffect(() => {
        startSync();
        try { setAppIcons(document); } catch (error) { /* ignore */ }
        try { if (window.parent && window.parent !== window) setAppIcons(window.parent.document); } catch (error) { /* the viewer keeps its own icon */ }
    }, []);
    return (
        <FileCard lang="ar" dir="rtl">
            <header className="ds-brand">
                <span className="ds-brand-tile">
                    <img className="ds-brand-logo" src={logo} alt="شعار العباسي للأدوات الكهربائية" />
                </span>
                <div className="ds-brand-text">
                    <b>العباسي</b>
                    <span>للأدوات الكهربائية · بلطيم، كفر الشيخ</span>
                </div>
                <span className="ds-brand-tag">نظام الإدارة</span>
            </header>

            {bridge.ready && !bridge.owner && (
                <div className="ds-bridge-warn" role="alert">
                    <b>الحفظ مش شغال في الصفحة دي</b>
                    <span>الصفحة مفتوحة من غير حساب الملف، فأي حفظ بيفضل على الشاشة بس ومش بيوصل للتخزين. افتح التطبيق من حسابك.</span>
                </div>
            )}

            <GlobalSearch />

            {homeScreen ? <TopNav /> : <ScreenBack label={screenLabel} />}

            <main className="ds-main">
                {seedOnly ? (
                    <SeedOnlyCard signedIn={syncState.signedIn} busy={syncState.busy} note={syncState.lastError} onGo={() => navigate('/sync')} />
                ) : (
                <React.Suspense fallback={null}>
                <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/products" element={<PriceListPage manage />} />
                    <Route path="/prices" element={<Prices />} />
                    <Route path="/pricelist" element={<PriceListPage />} />
                    <Route path="/stock-value" element={<StockValuePage mode="wholesale" />} />
                    <Route path="/stock-value-retail" element={<StockValuePage mode="retail" />} />
                    <Route path="/stock-value-cost" element={<StockValuePage mode="cost" />} />
                    <Route path="/stock-profit" element={<StockProfitPage />} />
                    <Route path="/statement" element={<StatementPage />} />
                    <Route path="/ageing" element={<AgeingPage />} />
                    <Route path="/issues-retail" element={<PriceListPage issue="retail" />} />
                    <Route path="/issues-wholesale" element={<PriceListPage issue="wholesale" />} />
                    <Route path="/sync" element={<SyncScreen />} />
                    <Route path="/stock" element={<StockPage />} />
                    <Route path="/stock-entry" element={<StockEntryPage />} />
                    <Route path="/price-fix-cost" element={<PriceFixPage mode="cost" />} />
                    <Route path="/price-fix-retail" element={<PriceFixPage mode="retail" />} />
                    <Route path="/price-fix-swap" element={<PriceFixPage mode="swap" />} />
                    <Route path="/stock-orphans" element={<OrphanStockPage />} />
                    <Route path="/price-edit" element={<PriceEditPage />} />
                    <Route path="/customers" element={<CustomersPage />} />
                    <Route path="/suppliers" element={<SuppliersPage />} />
                    <Route path="/purchases" element={<PurchasesPage />} />
                    <Route path="/reps" element={<RepsPage />} />
                    <Route path="/orders" element={<OrdersPage />} />
                    <Route path="/sales" element={<SalesPage />} />
                    <Route path="/jard" element={<JardPage />} />
                </Routes>
                </React.Suspense>
                )}
            </main>

        </FileCard>
    );
}
