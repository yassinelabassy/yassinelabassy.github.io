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
import { getRows, removeRowsByIds, subscribe } from './store';
import { NavLink, useLocation } from 'react-router-dom';



export const sdkLiveItems = (((FilesKit as unknown as { useLiveItems?: unknown }).useLiveItems) ?? (() => [])) as (
    collection: string,
) => Array<Record<string, unknown>>;

export const CATALOG_COLLECTION = 'catalog';
try { loadInvoiceLogo(); } catch (error) { /* ignore */ }

export let catalogCache: { itemId: string; rows: Array<Record<string, unknown>> }[] = [];

// products removed in this session: hidden everywhere until the chunk write lands

// الصنف المحذوف حذف ناعم: الصف بيفضل في الداتا (عشان الفواتير القديمة) وبيتخفي من القايمة والبحث
export const softDeleted = (row: Record<string, unknown> | undefined) => {
    if (!row) return false;
    if (String((row as { deleted_at?: unknown }).deleted_at ?? '').trim()) return true;
    return (row as { deleted?: unknown }).deleted === true;
};

export const deletedProductIds = new Set<string>();

export const deletedProductListeners = new Set<() => void>();

export function useLiveItems(collection: string): Array<Record<string, unknown>> {
    const direct = sdkLiveItems(collection);
    // الفهرس لازم يكون جاهز قبل أي قراءة لفاتورة أو مستحق، عشان الأسماء تتحل بأرقام العملاء
    if (collection === 'customers') setCustomerIndex(direct as Item[]);
    const chunks = sdkLiveItems(CATALOG_COLLECTION);
    const [deletedVersion, bumpDeletedVersion] = useState(0);
    useEffect(() => {
        const listener = () => bumpDeletedVersion((value) => value + 1);
        deletedProductListeners.add(listener);
        return () => { deletedProductListeners.delete(listener); };
    }, []);
    return useMemo(() => {
        if (collection !== 'products') return direct;
        // نفس الفلترة في الحالتين: الكتالوج المجزأ أو القايمة المباشرة (النسخة المحلية)
        const hide = (row: Record<string, unknown>) => !deletedProductIds.has(String(row.id ?? '')) && !softDeleted(row);
        if (!chunks || chunks.length === 0) return direct.filter(hide);
        const parsed: { itemId: string; rows: Array<Record<string, unknown>> }[] = [];
        const flat: Array<Record<string, unknown>> = [];
        for (const chunk of chunks) {
            const itemId = String((chunk as Record<string, unknown>).id ?? '');
            const raw = String((chunk as Record<string, unknown>).chunk ?? '');
            if (!raw) continue;
            try {
                const rows = JSON.parse(raw) as Array<Record<string, unknown>>;
                if (Array.isArray(rows)) {
                    parsed.push({ itemId, rows });
                    flat.push(...rows);
                }
            } catch (error) { /* skip a chunk that does not parse */ }
        }
        catalogCache = parsed;
        return (flat.length > 0 ? flat : direct).filter(hide);
    }, [collection, direct, chunks, deletedVersion]);
}

export type Item = Record<string, unknown>;

export const num = (value: unknown) => {
    const parsed = parseFloat(String(value ?? '').replace(/[^\d.]/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
};

export const money = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);

export const ICONS: Record<string, string> = {
    home: 'M3.5 10.8 12 3.4l8.5 7.4M5.6 9.6V20.6h12.8V9.6',
    box: 'M3.6 7.6 12 3.2l8.4 4.4v8.8L12 20.8l-8.4-4.4zM3.6 7.6 12 12l8.4-4.4M12 12v8.8',
    tag: 'M20.4 12.6 12.6 20.4 3.6 11.4V3.6h7.8zM8 8h.01',
    pencil: 'M4.2 19.8h4L19 9a2.2 2.2 0 0 0-3.1-3.1L5 16.7v3.1zM14.6 7.2l2.2 2.2',
    layers: 'M12 3.2 3.4 8l8.6 4.8L20.6 8zM3.4 12.8 12 17.6l8.6-4.8',
    inbound: 'M3.4 12.2h4.4l1.5 2.9h5.4l1.5-2.9h4.4M3.4 12.2v6.8h17.2v-6.8M12 3.4v6.4M9.1 7.2 12 10.1l2.9-2.9',
    cart: 'M3.2 4.4h2.4l2.5 10.4h9.3l2.3-7.4H6.1M9.6 19.4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M16.6 19.4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3',
    users:
        'M15.8 20.4v-1.6a3.6 3.6 0 0 0-3.6-3.6H7.4a3.6 3.6 0 0 0-3.6 3.6v1.6M9.8 11.6a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2M20.2 20.4v-1.6a3.6 3.6 0 0 0-2.6-3.4M15.6 4.6a3.6 3.6 0 0 1 0 6.9',
    truck: 'M3.2 6.2h10.6v9.8H3.2zM13.8 9.4h3.8l3.2 3.2v3.4h-7zM7 19.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2M17.2 19.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2',
    receipt: 'M6.2 3.4h11.6v17.2l-2.9-1.9-2.9 1.9-2.9-1.9-2.9 1.9zM9.2 8.4h5.6M9.2 12.2h5.6',
    money: 'M12 3.4v17.2M8.2 7.4h5.4a2.6 2.6 0 0 1 0 5.2H9.6a2.6 2.6 0 0 0 0 5.2h6',
    chart: 'M4 20.2V10.4M10 20.2V4.2M16 20.2v-6.4M2.4 20.2h19.2',
    plus: 'M12 5.4v13.2M5.4 12h13.2',
    spark: 'M12 3.2v3.4M12 17.4v3.4M3.2 12h3.4M17.4 12h3.4M5.9 5.9 8.3 8.3M15.7 15.7l2.4 2.4M18.1 5.9l-2.4 2.4M8.3 15.7l-2.4 2.4',
    check: 'M4.8 12.6 9.6 17.4 19.2 6.6',
    clock: 'M12 20.4a8.4 8.4 0 1 0 0-16.8 8.4 8.4 0 0 0 0 16.8M12 7.6V12l3 2',
    list: 'M8.6 6.2h11.8M8.6 12h11.8M8.6 17.8h11.8M3.6 6.2h.02M3.6 12h.02M3.6 17.8h.02',
    search: 'M11 18.4a7.4 7.4 0 1 0 0-14.8 7.4 7.4 0 0 0 0 14.8M16.4 16.4 20.8 20.8',
    trash: 'M4.6 6.6h14.8M9.4 6.6V4.8h5.2v1.8M6.8 6.6l.9 13h8.6l.9-13M10.2 10.4v5.8M13.8 10.4v5.8',
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
        >
            <path d={ICONS[name] ?? ICONS.box} />
        </svg>
    );
}

export const NAV = [
    { to: '/', end: true, label: 'الرئيسية', icon: 'home' },
    { to: '/pricelist', label: 'قايمة الأسعار', icon: 'list' },
    { to: '/reps', label: 'المناديب', icon: 'truck' },
    { to: '/products', label: 'المنتجات', icon: 'box' },
    { to: '/orders', label: 'الطلبيات', icon: 'receipt' },
    { to: '/prices', label: 'تحديث الأسعار', icon: 'tag' },
    { to: '/customers', label: 'العملاء', icon: 'users' },
    { to: '/suppliers', label: 'الموردين', icon: 'inbound' },
    { to: '/purchases', label: 'مشتريات', icon: 'cart' },
    { to: '/sales', label: 'المبيعات', icon: 'money' },
    { to: '/jard', label: 'جرد', icon: 'chart' },
];

export function TopNav() {
    return (
        <nav className="ds-nav" aria-label="أقسام النظام">
            {NAV.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className="ds-nav-item">
                    <Icon name={item.icon} size={18} />
                    <span>{item.label}</span>
                </NavLink>
            ))}
        </nav>
    );
}

export function ScreenBack({ label }: { label: string }) {
    return (
        <div className="ds-catback ds-screenback">
            <NavLink to="/" className="ds-back-btn">
                <Icon name="home" size={16} />
                <span>الرئيسية</span>
            </NavLink>
            <span className="ds-catback-name">{label}</span>
        </div>
    );
}

export function Kpi({ icon, value, label, tone, sub, extra, to }: { icon: string; value: string; label: string; tone?: string; sub?: React.ReactNode; extra?: string; to?: string }) {
    const body = (
        <>
            <span className="ds-kpi-ico"><Icon name={icon} size={20} /></span>
            <b className="ds-kpi-value">{value}</b>
            <span className="ds-kpi-label">{label}</span>
            {sub ? <span className="ds-kpi-sub">{sub}</span> : null}
        </>
    );
    if (to) {
        return (
            <div className={`ds-kpi has-chev${tone ? ` is-${tone}` : ''}${extra ? ` ${extra}` : ''}`}>
                {body}
                <NavLink to={to} className="ds-kpi-chev" aria-label={`${label} — اعرض التفاصيل`} title="اعرض التفاصيل">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 9 12 15.5 18.5 9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </NavLink>
            </div>
        );
    }
    return (
        <div className={`ds-kpi${tone ? ` is-${tone}` : ''}${extra ? ` ${extra}` : ''}`}>
            <span className="ds-kpi-ico"><Icon name={icon} size={20} /></span>
            <b className="ds-kpi-value">{value}</b>
            <span className="ds-kpi-label">{label}</span>
            {sub ? <span className="ds-kpi-sub">{sub}</span> : null}
        </div>
    );
}

export function SectionCard({ title, chip, count, children, lead }: { title: React.ReactNode; chip?: string; count?: number; lead?: string; children: React.ReactNode }) {
    return (
        <section className="ds-card">
            <div className="ds-card-head">
                <h2 className="ds-card-title">{title}{typeof count === 'number' ? <span className="ds-card-count">{`${count} صنف`}</span> : null}</h2>
                {chip && <span className="ds-chip">{chip}</span>}
            </div>
            {lead && <p className="ds-lead">{lead}</p>}
            {children}
        </section>
    );
}

export function EmptyHint({ text }: { text: string }) {
    return <p className="ds-empty-line">{text}</p>;
}

export const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

export const normCache = new Map<string, string>();

export function norm(value: string): string {
    const hit = normCache.get(value);
    if (hit !== undefined) return hit;
    const out = normSlow(value);
    if (normCache.size > 30000) normCache.clear();
    normCache.set(value, out);
    return out;
}

export function normSlow(value: string): string {
    return value
        .replace(TASHKEEL, '')
        .replace(/[\u0660-\u0669]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0x0660 + 48))
        .replace(/[\u06F0-\u06F9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0x06F0 + 48))
        .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
        .replace(/\u0649/g, '\u064A')
        .replace(/\u0629/g, '\u0647')
        .replace(/[\u200B-\u200F\u202A-\u202E]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

export function matchItem(item: Item, query: string) {
    const haystack = norm([item.title, item.badge, item.detail, item.price].map((part) => String(part ?? '')).join(' '));
    return query.split(' ').filter(Boolean).every((token) => haystack.indexOf(token) !== -1);
}

export function SearchPanel({ label, placeholder, value, onChange, shown, total, variant }: {
    label: string;
    placeholder: string;
    value: string;
    onChange: (value: string) => void;
    shown: number;
    total: number;
    variant?: string;
}) {
    return (
        <div className="ds-pl-search">
            <SearchBox value={value} onChange={onChange} label={label} placeholder={placeholder} variant={variant} />
            <div className="ds-pl-count-row">
                <span className="ds-pl-count">{value.trim() || shown !== total ? `طلع ${shown} من ${total}` : `بتعرض ${total}`}</span>
            </div>
        </div>
    );
}

export function GenericRows({ items }: { items: Item[] }) {
    return (
        <div className="ds-pl">
            {items.map((item, index) => {
                const title = String(item.title ?? '');
                const detail = String(item.detail ?? '');
                const badge = String(item.badge ?? '');
                const value = String(item.price ?? '');
                return (
                    <div className="ds-pl-card" key={String(item.id ?? index)}>
                        <div className="ds-gr-top">
                            <b className="ds-pl-name">{title || 'بدون اسم'}</b>
                            {badge && <span className="ds-gr-badge">{badge}</span>}
                        </div>
                        {detail && <p className="ds-gr-detail">{detail}</p>}
                        {value && <div className="ds-gr-value">{value}</div>}
                    </div>
                );
            })}
        </div>
    );
}

export function LiveListSection({ title, lead, collection, label, placeholder, emptyText, chipWord, checks, nav }: {
    nav?: boolean;
    title: string;
    lead: string;
    collection: string;
    label: string;
    placeholder: string;
    emptyText: string;
    chipWord: string;
    checks?: boolean;
}) {
    const items = useLiveItems(collection);
    const [query, setQuery] = useState('');
    const q = norm(query);
    const shown = q ? items.filter((item) => matchItem(item, q)) : items;

    return (
        <SectionCard title={title} chip={q ? `${shown.length} من ${items.length}` : `${items.length} ${chipWord}`} lead={lead}>
            <SearchPanel
                label={label}
                placeholder={placeholder}
                value={query}
                onChange={setQuery}
                shown={shown.length}
                total={items.length}
                variant={nav ? 'nav' : undefined}
            />
            {items.length === 0 && <EmptyHint text={emptyText} />}
            {items.length > 0 && q && shown.length === 0 && <EmptyHint text="مفيش حاجة بالكلمة دي. جرب كلمة تانية أو جزء منها." />}
            {items.length > 0 && q && shown.length > 0 && <GenericRows items={shown} />}
            {!q && <List collection={collection} checks={checks} />}
        </SectionCard>
    );
}

export type PriceLine = { code: string; wholesale: string; retail: string };

export const arabicDigits = '٠١٢٣٤٥٦٧٨٩';

export function toLatinDigits(text: string) {
    return text.replace(/[٠-٩]/g, (digit) => String(arabicDigits.indexOf(digit)));
}

export function parseSheet(raw: string) {
    const rows: PriceLine[] = [];
    let skipped = 0;
    raw.split(/\r?\n/).forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const cells = toLatinDigits(trimmed)
            .split(/[\t,;]+|\s{2,}|\s+/)
            .map((cell) => cell.trim())
            .filter(Boolean);
        const numbers = cells
            .map((cell) => cell.replace(/[^\d.]/g, ''))
            .filter((cell) => cell && !Number.isNaN(Number(cell)));
        if (cells.length < 3 || numbers.length < 2) { skipped += 1; return; }
        rows.push({
            code: cells[0],
            wholesale: numbers[numbers.length - 2],
            retail: numbers[numbers.length - 1],
        });
    });
    return { rows, skipped };
}

export const UNITS = ['قطعة', 'وحدة', 'لفة', 'متر', 'علبة', 'كرتونة', 'باكت', 'كيس', 'عدد', 'زوج', 'كيلو'];

// Product categories: main category -> sub-categories (edit here only)

export const CAT_TREE: { name: string; subs: string[] }[] = [];

export const CAT_SEP = ' › ';

export const DEFAULT_CATS = CAT_TREE.flatMap((main) => (main.subs.length ? main.subs.map((sub) => main.name + CAT_SEP + sub) : [main.name]));

export type ProductRow = { id: string; title: string; code: string; unit: string; wholesale: string; retail: string; cost: string; category: string; pack: string; priceColor: string; box: string; carton: string; available?: 'yes' | 'no' | '' };

// أقسام مخفي فيها سعر اللون من كارت الصنف وفورم التعديل (القيمة بتفضل متخزنة في الداتا زي ما هي)

export const HIDDEN_COLOR_PRICE_CATS = ['الزفتاوي عادي', 'الزفتاوي بيانو'];

export const showsColorPrice = (category: string) => !HIDDEN_COLOR_PRICE_CATS.includes(String(category || '').trim());

export function parseProduct(row: Item): ProductRow {
    const detail = String(row.detail ?? '');
    const parts = detail.split('·').map((part) => part.trim());
    const withLabel = /كود\s*([A-Za-z0-9\-\/.]+)/.exec(detail);
    const firstToken = /^\s*([A-Za-z0-9\-\/.]{2,})/.exec(detail);
    const wholesaleMatch = /جملة\s*([\d.]+)/.exec(detail);
    const costMatch = /شراء\s*([\d.]+)/.exec(detail);
    const catMatch = /تصنيف\s*([^·]+)/.exec(detail);
    const packMatch = /الكرتونة\s*([\d.]+)/.exec(detail);
    return {
        id: String(row.id ?? ''),
        title: String(row.title ?? ''),
        code: withLabel ? withLabel[1] : firstToken ? firstToken[1] : '',
        unit: parts.find((part) => UNITS.indexOf(part) !== -1) ?? '',
        wholesale: wholesaleMatch ? wholesaleMatch[1] : '',
        retail: String(row.price ?? '').replace(/[^\d.]/g, ''),
        cost: costMatch ? costMatch[1] : '',
        category: catMatch ? catMatch[1].trim() : '',
        pack: packMatch ? packMatch[1] : '',
        priceColor: String(row.price_color ?? '').replace(/[^\d.]/g, ''),
        box: String(row.box ?? '').replace(/[^\d.]/g, ''),
        carton: String(row.carton ?? '').replace(/[^\d.]/g, ''),
        available: parts.indexOf('غير متوفر') !== -1 ? 'no' : parts.indexOf('متوفر') !== -1 ? 'yes' : '',
    };
}

export type StockApi = {
    qtyOf: (row: ProductRow) => number;
    minOf: (row: ProductRow) => number;
    setQty: (row: ProductRow, qty: number) => void;
    isAvailable?: (row: ProductRow) => boolean;
    toggleAvailable?: (row: ProductRow) => void;
    recorded?: (row: ProductRow) => boolean;
};

export function ProductRows({ rows, stock, editor, showCost }: { rows: ProductRow[]; stock?: StockApi; editor?: ProductEditor; showCost?: boolean }) {
    const [modes, setModes] = useState<Record<string, 'unit' | 'pack'>>({});
    const [openId, setOpenId] = useState('');
    const [confirmRow, setConfirmRow] = useState('');
    return (
        <div className="ds-pl">
            {rows.map((row) => {
                const rowKey = row.id || row.title;
                const isOpen = openId === rowKey;
                const qtyNow = stock && stock.qtyOf ? stock.qtyOf(row) : 0;
                return (
                <div className={`ds-pl-card${isOpen ? ' is-open' : ''}`} key={rowKey}>
                    <div className="ds-pl-top">
                    <button type="button" className="ds-pl-row" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? '' : rowKey)}>
                        <span className="ds-pl-row-main">
                            <b className="ds-pl-name">{row.title || 'بدون اسم'}<PianoTag section={row.category} /></b>
                            {row.category && <small className="ds-pl-catline">{row.category}</small>}
                            <span className="ds-pl-meta">
                                <span className="ds-pl-code">{row.code || 'من غير كود'}</span>
                                {row.unit && <span className="ds-pl-unit">{row.unit}</span>}
                                {qtyNow > 0 && <span className="ds-pl-qty"><i className="ds-pl-qty-dot" aria-hidden="true" />{`${qtyNow}`}</span>}
                            </span>
                        </span>
                        <span className="ds-pl-arrow" aria-hidden="true">{isOpen ? '▴' : '‹'}</span>
                    </button>
                    {editor && (
                        <button
                            type="button"
                            className="ds-pl-edit"
                            aria-label={`تعديل ${row.title || 'المنتج'}`}
                            title="تعديل المنتج"
                            onClick={() => { setOpenId(rowKey); editor.onEdit(row); }}
                        >
                            <Icon name="pencil" size={16} />
                        </button>
                    )}
                    {editor && (
                        <button
                            type="button"
                            className="ds-pl-edit ds-pl-del"
                            aria-label={`حذف ${row.title || 'الصنف'}`}
                            title="حذف الصنف"
                            onClick={() => setConfirmRow(rowKey)}
                        >
                            <Icon name="trash" size={16} />
                        </button>
                    )}
                    </div>
                    {editor && confirmRow === rowKey && (
                        <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد حذف الصنف">
                            <div className="ds-confirm">
                                <div className="ds-confirm-icon" aria-hidden="true">
                                    <Icon name="trash" size={26} />
                                </div>
                                <b className="ds-confirm-title">هتحذف الصنف ده؟</b>
                                <p className="ds-confirm-name">{row.title || 'بدون اسم'}</p>
                                <p className="ds-confirm-code">{`الكود: ${row.code || 'من غير كود'}${row.category ? ` · ${row.category}` : ''}`}</p>
                                <p className="ds-confirm-note">هيتشال من القايمة خالص، وسطر المخزون بتاعه (الكمية اللي متسجلة عليه) هيتشال معاه. الفواتير القديمة بأرقامها وإجماليها زي ما هي.</p>
                                <div className="ds-confirm-actions">
                                    <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setConfirmRow('')}>إلغاء</button>
                                    <button
                                        type="button"
                                        className="ds-danger-solid"
                                        onClick={() => { const target = row; setConfirmRow(''); editor.onDelete(target); }}
                                    >أيوه، احذفه</button>
                                </div>
                            </div>
                        </div>
                    )}
                    {isOpen && (
                    <div className="ds-pl-body">
                    <div className="ds-pl-head">
                        <b className="ds-pl-name">{row.title || 'بدون اسم'}<PianoTag section={row.category} /></b>
                        {stock && stock.isAvailable && stock.toggleAvailable && (
                            <span className="ds-avail-wrap">
                                <span className="ds-avail-label">توفّر المنتج</span>
                                <button
                                    type="button"
                                    className={`ds-avail${stock.isAvailable(row) ? ' is-on' : ' is-off'}`}
                                    disabled={stock.recorded ? stock.recorded(row) : stock.qtyOf(row) > 0}
                                    aria-pressed={stock.isAvailable(row)}
                                    title={stock.recorded && stock.recorded(row) ? 'التوفر بيتبع الكمية اللي مسجلها' : 'اضغط لتغيير حالة توفر المنتج'}
                                    onClick={() => stock.toggleAvailable && stock.toggleAvailable(row)}
                                >
                                    {stock.isAvailable(row) ? 'متوفر' : 'غير متوفر'}
                                </button>
                            </span>
                        )}
                    </div>
                    {row.pack && (
                        <div className="ds-pl-meta"><span className="ds-pl-pack">{`الكرتونة ${row.pack} وحدة`}</span></div>
                    )}
                    <div className="ds-pl-prices">
                        <span className="ds-price is-ws"><small>جملة</small><b>{row.wholesale || '—'}</b></span>
                        <span className="ds-price is-rt"><small>قطاعي</small><b>{row.retail || '—'}</b></span>
                        {showCost && (
                            <button type="button" className="ds-price is-cost" onClick={() => (editor ? editor.onEdit(row) : undefined)} title="السعر الفعلي (الشراء)">
                                <small>السعر الفعلي</small>
                                <b>{row.cost || '—'}</b>
                            </button>
                        )}
                    </div>
                    {(row.priceColor || row.box || row.carton) && (
                        <div className={`ds-pl-cat4${showsColorPrice(row.category) ? '' : ' is-three'}`}>
                            <span><small>سعر</small><b dir="ltr">{row.retail || '—'}</b></span>
                            {showsColorPrice(row.category) && (
                                <span><small>سعر اللون</small><b dir="ltr">{row.priceColor || '—'}</b></span>
                            )}
                            <span><small>كميه عليه</small><b dir="ltr">{row.box || '—'}</b></span>
                            <span><small>كميه كرتونه</small><b dir="ltr">{row.carton || '—'}</b></span>
                        </div>
                    )}
                    {stock && (() => {
                        const qty = stock.qtyOf(row);
                        const pack = Number(row.pack) || 0;
                        const key = row.id || row.title;
                        const cartonMode = pack > 0 && modes[key] === 'pack';
                        const shownQty = cartonMode ? Math.round((qty / pack) * 100) / 100 : qty;
                        const setShown = (value: number) => stock.setQty(row, cartonMode ? Math.max(0, value * pack) : Math.max(0, value));
                        const low = qty <= 0 ? 'out' : qty <= stock.minOf(row) ? 'low' : '';
                        return (
                            <div className={`ds-stock${low ? ` is-${low}` : ''}`}>
                                <span className="ds-stock-label">الكمية المتاحة</span>
                                {pack > 0 && (
                                    <div className="ds-qty-mode" role="group" aria-label="الكمية بالوحدة أو بالكرتونة">
                                        <button type="button" className={`ds-qty-chip${cartonMode ? '' : ' is-on'}`} onClick={() => setModes((prev) => ({ ...prev, [key]: 'unit' }))}>وحدة</button>
                                        <button type="button" className={`ds-qty-chip${cartonMode ? ' is-on' : ''}`} onClick={() => setModes((prev) => ({ ...prev, [key]: 'pack' }))}>{`كرتونة (${pack})`}</button>
                                    </div>
                                )}
                                <div className="ds-stock-ctl">
                                    <button type="button" className="ds-stock-btn" aria-label="انقص واحد" onClick={() => setShown(shownQty - 1)}>−</button>
                                    <input className="ds-stock-qty" inputMode="numeric" value={String(shownQty)} onChange={(event) => setShown(Number(String(event.target.value).replace(/[^\d.]/g, '')) || 0)} aria-label="الكمية المتاحة" />
                                    <button type="button" className="ds-stock-btn" aria-label="زوّد واحد" onClick={() => setShown(shownQty + 1)}>+</button>
                                </div>
                                {low === 'out' && <span className="ds-stock-flag">خلص</span>}
                                {low === 'low' && <span className="ds-stock-flag">قرب يخلص</span>}
                                <span className="ds-stock-min">{`الحد الأدنى ${stock.minOf(row)}`}</span>
                                {cartonMode && <span className="ds-pack-note">{`${shownQty} كرتونة × ${pack} = ${qty} وحدة`}</span>}
                            </div>
                        );
                    })()}
                    {editor && (
                        <button type="button" className="ds-cust-edit" onClick={() => editor.onToggle(row)}>{editor.editingId === (row.id || row.title) ? 'إلغاء التعديل' : 'تعديل المنتج'}</button>
                    )}
                    {editor && editor.editingId === (row.id || row.title) && (
                        <ProductEditForm key={row.id} row={row} min={editor.minOf(row)} qty={editor.qtyOf(row)} cats={editor.cats} onSave={(value) => editor.onSave(row, value)} onCancel={() => editor.onToggle(row)} onDelete={() => editor.onDelete(row)} onMove={(section) => editor.onMove(row, section)} />
                    )}
                    </div>
                    )}
                </div>
                );
            })}
        </div>
    );
}

export type ProductEdit = { name: string; code: string; unit: string; category: string; pack: string; wholesale: string; retail: string; cost: string; priceColor: string; box: string; carton: string; min: number; qty: number };

export type ProductEditor = {
    editingId: string;
    onEdit: (row: ProductRow) => void;
    cats: string[];
    minOf: (row: ProductRow) => number;
    qtyOf: (row: ProductRow) => number;
    onToggle: (row: ProductRow) => void;
    onSave: (row: ProductRow, value: ProductEdit) => void;
    onDelete: (row: ProductRow) => void;
    onMove: (row: ProductRow, section: string) => void;
};

export function ProductEditForm({ row, min, qty, cats, onSave, onCancel, onDelete, onMove }: {
    row: ProductRow;
    min: number;
    qty: number;
    cats: string[];
    onSave: (value: ProductEdit) => void;
    onCancel: () => void;
    onDelete?: () => void;
    onMove?: (section: string) => void;
}) {
    const [name, setName] = useState(row.title);
    const [code, setCode] = useState(row.code);
    const [unit, setUnit] = useState(row.unit);
    const [category, setCategory] = useState(row.category);
    const [pack, setPack] = useState(row.pack);
    const [wholesale, setWholesale] = useState(row.wholesale);
    const [retail, setRetail] = useState(row.retail);
    const [cost, setCost] = useState(row.cost ?? '');
    const [priceColor, setPriceColor] = useState(row.priceColor);
    const [box, setBox] = useState(row.box);
    const [carton, setCarton] = useState(row.carton);
    const [minQty, setMinQty] = useState(String(min));
    const [availQty, setAvailQty] = useState(String(qty));
    const [problem, setProblem] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [moveTo, setMoveTo] = useState('');
    const [moveConfirm, setMoveConfirm] = useState(false);

    const save = () => {
        if (!name.trim()) { setProblem('اكتب اسم المنتج.'); return; }
        onSave({
            name: name.trim(),
            code: code.trim(),
            unit: unit.trim(),
            category: category.trim(),
            pack: pack.trim(),
            wholesale: wholesale.trim(),
            retail: retail.trim(),
            cost: cost.trim(),
            priceColor: priceColor.trim(),
            box: box.trim(),
            carton: carton.trim(),
            min: Math.max(0, Number(minQty.replace(/[^\d.]/g, '')) || 0),
            qty: Math.max(0, Number(availQty.replace(/[^\d.]/g, '')) || 0),
        });
    };

    return (
        <div className="ds-add-panel">
            <label className="ds-field">
                <span className="ds-field-label">اسم المنتج</span>
                <input className="ds-input" value={name} onChange={(event) => { setName(event.target.value); setProblem(''); }} />
            </label>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">الكود</span>
                    <input className="ds-input" value={code} onChange={(event) => setCode(event.target.value)} placeholder="A-120" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">الوحدة</span>
                    <input className="ds-input" value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="قطعة" />
                </label>
            </div>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">سعر الجملة</span>
                    <input className="ds-input" inputMode="decimal" value={wholesale} onChange={(event) => setWholesale(event.target.value)} placeholder="0" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">سعر القطاعي</span>
                    <input className="ds-input" inputMode="decimal" value={retail} onChange={(event) => setRetail(event.target.value)} placeholder="0" />
                </label>
            </div>
            <label className="ds-field">
                <span className="ds-field-label">السعر الفعلي (سعر الشراء)</span>
                <input className="ds-input" inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="0" />
            </label>

            {showsColorPrice(category) ? (
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">سعر اللون</span>
                    <input className="ds-input" inputMode="decimal" value={priceColor} onChange={(event) => setPriceColor(event.target.value)} placeholder="0" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">كميه عليه</span>
                    <input className="ds-input" inputMode="numeric" value={box} onChange={(event) => setBox(event.target.value)} placeholder="0" />
                </label>
            </div>
            ) : (
            <label className="ds-field">
                <span className="ds-field-label">كميه عليه</span>
                <input className="ds-input" inputMode="numeric" value={box} onChange={(event) => setBox(event.target.value)} placeholder="0" />
            </label>
            )}
            <label className="ds-field">
                <span className="ds-field-label">كميه كرتونه</span>
                <input className="ds-input" inputMode="numeric" value={carton} onChange={(event) => setCarton(event.target.value)} placeholder="0" />
            </label>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">الكمية المتاحة</span>
                    <input className="ds-input ds-input-qty" inputMode="numeric" value={availQty} onChange={(event) => setAvailQty(event.target.value)} placeholder="0" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">الحد الأدنى للتنبيه</span>
                    <input className="ds-input" inputMode="numeric" value={minQty} onChange={(event) => setMinQty(event.target.value)} placeholder="5" />
                </label>
            </div>
            <label className="ds-field">
                <span className="ds-field-label">عدد الوحدات في الكرتونة</span>
                <input className="ds-input" inputMode="numeric" value={pack} onChange={(event) => setPack(event.target.value)} placeholder="مثال: 40" />
            </label>
            <div className="ds-field">
                <span className="ds-field-label">التصنيف</span>
                <div className="ds-cat-pick">
                    {cats.map((entry) => (
                        <button type="button" key={entry} className={`ds-catchip${category === entry ? ' is-on' : ''}`} onClick={() => setCategory(entry)}>{entry}</button>
                    ))}
                </div>
                <input className="ds-input" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="اختار من فوق أو اكتب تصنيف جديد" />
            </div>
            {onMove && (
                <div className="ds-move-box">
                    <span className="ds-field-label">نقل الصنف لقسم تاني</span>
                    <p className="ds-hint">بيغيّر القسم بس. الكمية والأسعار والفواتير القديمة مش بتتغير.</p>
                    <div className="ds-move-row">
                        <select className="ds-input ds-move-select" aria-label="القسم الجديد" value={moveTo} onChange={(event) => { setMoveTo(event.target.value); setMoveConfirm(false); }}>
                            <option value="">اختار القسم الجديد</option>
                            {cats.filter((entry) => entry !== category).map((entry) => (
                                <option key={entry} value={entry}>{entry}</option>
                            ))}
                        </select>
                        <button type="button" className="ds-move-btn" disabled={!moveTo} onClick={() => setMoveConfirm(true)}>نقل الصنف</button>
                    </div>
                    {moveConfirm && moveTo && (
                        <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد نقل الصنف">
                            <div className="ds-confirm">
                                <b className="ds-confirm-title">هنقل الصنف ده؟</b>
                                <p className="ds-confirm-name">{name.trim() || row.title}</p>
                                <p className="ds-confirm-code">{`الكود: ${code.trim() || row.code || 'من غير كود'}`}</p>
                                <p className="ds-confirm-note">{`من قسم ${category || 'بدون تصنيف'} لقسم ${moveTo}. الكمية والأسعار والفواتير القديمة زي ما هي.`}</p>
                                <div className="ds-confirm-actions">
                                    <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setMoveConfirm(false)}>إلغاء</button>
                                    <button type="button" className="ds-move-solid" onClick={() => { setMoveConfirm(false); onMove(moveTo); }}>أيوه، انقله</button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
            {problem && <p className="ds-problem" role="alert">{problem}</p>}
            <div className="ds-save-row">
                <FileButton onClick={save}>احفظ التعديل</FileButton>
                <button type="button" className="ds-link-btn" onClick={onCancel}>إلغاء</button>
                {onDelete && (
                    <button type="button" className="ds-danger-btn" onClick={() => setConfirming(true)} disabled={deleting}>حذف</button>
                )}
            </div>
            {confirming && (
                <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد حذف الصنف">
                    <div className="ds-confirm">
                        <div className="ds-confirm-icon" aria-hidden="true">
                            <Icon name="trash" size={26} />
                        </div>
                        <b className="ds-confirm-title">هتحذف الصنف ده؟</b>
                        <p className="ds-confirm-name">{name.trim() || row.title}</p>
                        <p className="ds-confirm-code">{`الكود: ${code.trim() || row.code || 'من غير كود'}`}</p>
                        <p className="ds-confirm-note">هيتشال من القايمة ومن فاتورة جديدة خالص، وسطر المخزون بتاعه هيتشال معاه. مش هينفع ترجع تاني.</p>
                        <div className="ds-confirm-actions">
                            <button type="button" className="ds-link-btn ds-confirm-cancel" disabled={deleting} onClick={() => setConfirming(false)}>إلغاء</button>
                            <button
                                type="button"
                                className="ds-danger-solid"
                                disabled={deleting}
                                onClick={() => {
                                    if (deleting) return;
                                    setDeleting(true);
                                    onDelete();
                                }}
                            >{deleting ? 'بيتحذف…' : 'أيوه، احذفه'}</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export function ProductSuggest({ id, value, placeholder, onText, onPick, section }: {
    id?: string;
    value: string;
    placeholder: string;
    onText: (text: string) => void;
    onPick: (row: ProductRow) => void;
    section?: string | string[];
}) {
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    const [open, setOpen] = useState(false);
    const [allSections, setAllSections] = useState(false);
    const q = norm(value);
    const secs = (Array.isArray(section) ? section : [section ?? '']).map((entry) => String(entry).trim()).filter(Boolean);
    const sec = secs.join(' · ');
    const inSec = (category: string) => secs.some((entry) => norm(entry) === norm(category));
    const scoped = secs.length > 0 && !allSections;
    const allRows = products.map(parseProduct);
    const hits = q ? allRows.filter((row) => matchItem({ title: row.title, detail: `${row.code} ${row.unit} ${row.category}` }, q)) : [];
    const matches = hits.filter((row) => !scoped || inSec(row.category)).slice(0, 6);
    const elsewhere = scoped ? hits.filter((row) => !inSec(row.category)) : [];
    const exact = matches.length === 1 && norm(matches[0].title) === q;
    const show = open && matches.length > 0 && !exact;
    return (
        <div className="ds-suggest">
            <input
                id={id}
                className="ds-input"
                value={value}
                autoComplete="off"
                onChange={(event) => { onText(event.target.value); setOpen(true); }}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                placeholder={placeholder}
            />
            {sec && (
                <div className="ds-scope-line">
                    <button type="button" className={`ds-scope-toggle${allSections ? ' is-on' : ''}`} onMouseDown={(event) => event.preventDefault()} onClick={() => setAllSections((v) => !v)}>
                        {allSections ? 'كل الأقسام ✓' : 'كل الأقسام'}
                    </button>
                    {elsewhere.length > 0 && !allSections && (
                        <span className="ds-scope-note">{`فيه ${elsewhere.length} صنف بالاسم ده في قسم تاني (${elsewhere[0].category || 'بدون قسم'}).`}</span>
                    )}
                </div>
            )}
            {show && (
                <div className="ds-suggest-list" role="listbox">
                    {matches.map((row) => {
                        const stockRow = stockRows.find((item) => norm(String(item.title ?? '')) === norm(row.title));
                        return (
                            <button
                                type="button"
                                key={row.id || row.title}
                                className="ds-suggest-item"
                                onPointerDown={(event) => event.preventDefault()}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => { onPick(row); setOpen(false); }}
                            >
                                <span className="ds-suggest-name">{row.title}<PianoTag section={row.category} /></span>
                                <span className="ds-suggest-meta">
                                    {row.code && <i>{row.code}</i>}
                                    {row.category && <i className="ds-suggest-cat">{row.category}</i>}
                                    <i className={stockRow && stockQty(stockRow) <= 0 ? 'is-out' : ''}>{stockRow ? `المتاح ${stockQty(stockRow)}${Number(row.pack) > 0 ? ` · ${Math.round((stockQty(stockRow) / Number(row.pack)) * 100) / 100} كرتونة` : ''}` : 'مفيش كمية مسجلة'}</i>
                                </span>
                                <span className="ds-suggest-prices">
                                    <b>جملة {row.wholesale || '—'}</b>
                                    <b>قطاعي {row.retail || '—'}</b>
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export function SearchBox({ value, onChange, placeholder, label, variant }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; variant?: string }) {
    // الحرف بيتكتب على طول في المربع، والبحث نفسه بيبدأ بعد ما يوقف يكتب
    const [typed, setTyped] = React.useState(value);
    const latest = React.useRef(onChange);
    latest.current = onChange;
    React.useEffect(() => { setTyped(value); }, [value]);
    React.useEffect(() => {
        if (typed === value) return;
        const id = window.setTimeout(() => { latest.current(typed); }, 160);
        return () => window.clearTimeout(id);
    }, [typed, value]);
    return (
        <div className={`ds-search-wrap${variant ? ` is-${variant}` : ''}`}>
            <label className="ds-search-label" htmlFor="ds-search-input">{label}</label>
            <div className="ds-search">
                <span className="ds-search-ico"><Icon name="search" size={18} /></span>
                <input
                    id="ds-search-input"
                    className="ds-search-input"
                    type="search"
                    autoComplete="off"
                    value={typed}
                    onChange={(event) => setTyped(event.target.value)}
                    placeholder={placeholder}
                />
                {typed.length > 0 && (
                    <button type="button" className="ds-search-clear" onClick={() => { setTyped(''); latest.current(''); }} aria-label="امسح البحث">×</button>
                )}
            </div>
        </div>
    );
}

export const OPEN_SUPPLIER_KEY = 'ds-open-supplier';

// ---- definitions the splitter dropped: kept here so nothing is undefined at runtime ----
// حذف ناعم لدفعة أصناف: بنكتب deleted_at على كل صف مرة واحدة لكل chunk
// (مش صف صف، عشان الستور مايتكتبش 700 مرة والموبايل يعلّق)
export function markProductsDeleted(ids: string[], when = new Date().toISOString()): number {
    const target = new Set(ids.map((id) => String(id)));
    if (!target.size) return 0;
    const factory = (FilesKit as unknown as { liveListEdits?: (name: string) => { update: (id: string, props: Item) => void } }).liveListEdits;
    let done = 0;
    if (factory) {
        try {
            const catalog = factory(CATALOG_COLLECTION);
            for (const entry of catalogCache) {
                const hit = entry.rows.some((row) => target.has(String(row.id)));
                if (!hit) continue;
                const rows = entry.rows.map((row) => (target.has(String(row.id)) ? { ...row, deleted_at: when } : row));
                entry.rows = rows;
                catalog.update(entry.itemId, { chunk: JSON.stringify(rows) });
                done += rows.filter((row) => target.has(String(row.id))).length;
            }
        } catch (error) { /* بنكمل بالتحديث المباشر تحت */ }
    }
    if (!done) {
        const edits = invoiceEditsFor('products');
        if (!edits) return 0;
        for (const id of target) {
            try { edits.update(id, { deleted_at: when }); done += 1; } catch (error) { /* الصف اللي فشل بيفضل زي ما هو */ }
        }
    }
    return done;
}

// سطور المخزون بتاعة أصناف اتحذفت: بتتشال معاها زي ما بيحصل في حذف صنف واحد
export function removeStockRows(ids: string[]): number {
    return removeRowsByIds('stock', ids);
}

// مفاتيح (id + اسم) الأصناف المحذوفة حذف ناعم — عشان أي شاشة تعرف تتجاهل سطور مخزونها
export function useDeletedProductKeys(): Set<string> {
    const chunks = sdkLiveItems(CATALOG_COLLECTION);
    const direct = sdkLiveItems('products');
    return useMemo(() => {
        const out = new Set<string>();
        const add = (row: Record<string, unknown>) => {
            if (!softDeleted(row)) return;
            const id = String(row.id ?? '');
            if (id) out.add(id);
            const title = norm(String(row.title ?? ''));
            if (title) out.add(title);
        };
        const flat: Array<Record<string, unknown>> = [];
        for (const chunk of chunks || []) {
            try {
                const rows = JSON.parse(String((chunk as Record<string, unknown>).chunk ?? ''));
                if (Array.isArray(rows)) flat.push(...rows);
            } catch (error) { /* chunk مش مقروء */ }
        }
        (flat.length > 0 ? flat : (direct || [])).forEach(add);
        return out;
    }, [chunks, direct]);
}

// نفس الإخفاء الفوري بس لدفعة أصناف: بنبلّغ الشاشات مرة واحدة بدل مرة لكل صنف
export function markProductsHidden(ids: string[]) {
    if (!ids.length) return;
    ids.forEach((id) => deletedProductIds.add(String(id)));
    deletedProductListeners.forEach((listener) => {
        try { listener(); } catch (error) { /* a listener that throws must not block the delete */ }
    });
}

export function markProductDeleted(id: string) {
    deletedProductIds.add(String(id));
    deletedProductListeners.forEach((listener) => {
        try { listener(); } catch (error) { /* a listener that throws must not block the delete */ }
    });
}

export function saveAvailability(items: Item[], row: ProductRow, next: 'yes' | 'no') {
    const edits = invoiceEditsFor('products');
    if (!edits) return;
    const source = items.find((item) => String(item.id ?? '') === row.id);
    const parts = String(source?.detail ?? '').split('·').map((part) => part.trim()).filter((part) => part && part !== 'متوفر' && part !== 'غير متوفر');
    parts.push(next === 'yes' ? 'متوفر' : 'غير متوفر');
    try {
        edits.update(row.id, { detail: parts.join(' · ') });
    } catch (error) { /* الحالة بتفضل على الشاشة */ }
}

export function ProductForm({ onAdded, cats, initialCat }: { onAdded: (row: ProductRow, qty: number) => void; cats: string[]; initialCat?: string }) {
    const [name, setName] = useState('');
    const [code, setCode] = useState('');
    const [unit, setUnit] = useState('');
    const [wholesale, setWholesale] = useState('');
    const [retail, setRetail] = useState('');
    const [cost, setCost] = useState('');
    const [category, setCategory] = useState(initialCat || '');
    const [qty, setQty] = useState('');
    const [pack, setPack] = useState('');
    const [note, setNote] = useState('');
    const [problem, setProblem] = useState('');

    const save = () => {
        const cleanName = name.trim();
        const cleanCode = code.trim();
        const cleanUnit = unit.trim();
        const ws = wholesale.trim();
        const rt = retail.trim();
        const cs = cost.trim().replace(/[^\d.]/g, '');
        if (!cleanName) { setProblem('اكتب اسم المنتج الأول.'); setNote(''); return; }
        const head = [cleanCode, cleanUnit].filter(Boolean).join(' · ');
        const cleanCat = category.trim().replace(/·/g, ' ');
        const cleanPack = pack.trim().replace(/[^\d.]/g, '');
        const detail = [head, ws ? `جملة ${ws}` : '', cs ? `شراء ${cs}` : '', cleanCat ? `تصنيف ${cleanCat}` : '', cleanPack && Number(cleanPack) > 0 ? `الكرتونة ${cleanPack}` : ''].filter(Boolean).join(' · ');
        // قسم جديد؟ بيتعمل له مورد بنفس الاسم قبل ما المنتج يتسجل، عشان الموردين يفضلوا متطابقين مع الأقسام
        const sectionIsNew = cleanCat ? !isKnownSection(cleanCat) : false;
        const edits = invoiceEditsFor('products');
        if (edits) {
            try { edits.add({ title: cleanName, detail, price: rt }); } catch (error) { /* the row stays on screen */ }
        }
        if (sectionIsNew) ensureSupplierForSection(cleanCat);
        onAdded({ id: `new-${Date.now()}`, title: cleanName, code: cleanCode, unit: cleanUnit, wholesale: ws, retail: rt, cost: cs, category: cleanCat, pack: cleanPack }, num(qty));
        setProblem('');
        setNote(`اتضاف "${cleanName}" في القايمة.`);
        setName(''); setCode(''); setUnit(''); setWholesale(''); setRetail(''); setCost(''); setCategory(initialCat || ''); setQty(''); setPack('');
    };

    return (
        <>
            <div className="ds-field">
                <label className="ds-field-label" htmlFor="ds-np-name">اسم المنتج</label>
                <input id="ds-np-name" className="ds-input" value={name} onChange={(event) => { setName(event.target.value); setProblem(''); }} placeholder="مثال: كشاف ليد 50 وات خارجي" />
            </div>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">الكود</span>
                    <input className="ds-input" value={code} onChange={(event) => setCode(event.target.value)} placeholder="A-120" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">الوحدة</span>
                    <input className="ds-input" value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="قطعة" />
                </label>
            </div>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">سعر الجملة</span>
                    <input className="ds-input" inputMode="decimal" value={wholesale} onChange={(event) => setWholesale(event.target.value)} placeholder="0" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">سعر القطاعي</span>
                    <input className="ds-input" inputMode="decimal" value={retail} onChange={(event) => setRetail(event.target.value)} placeholder="0" />
                </label>
            </div>
            <label className="ds-field">
                <span className="ds-field-label">السعر الفعلي (سعر الشراء)</span>
                <input className="ds-input" inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="0" />
            </label>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">الكمية المتاحة (اختياري)</span>
                    <input className="ds-input" inputMode="numeric" value={qty} onChange={(event) => setQty(event.target.value)} placeholder="0" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">عدد الوحدات في الكرتونة</span>
                    <input className="ds-input" inputMode="numeric" value={pack} onChange={(event) => setPack(event.target.value)} placeholder="مثال: 40" />
                </label>
            </div>
            <div className="ds-field">
                <label className="ds-field-label" htmlFor="ds-np-cat">التصنيف</label>
                <div className="ds-cat-pick">
                    {cats.map((name) => (
                        <button type="button" key={name} className={`ds-catchip${category === name ? ' is-on' : ''}`} onClick={() => setCategory(name)}>{name}</button>
                    ))}
                </div>
                <input id="ds-np-cat" className="ds-input" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="اختار من فوق أو اكتب تصنيف جديد" />
            </div>
            {problem && <p className="ds-problem" role="alert">{problem}</p>}
            <div className="ds-save-row">
                <FileButton onClick={save}>أضف المنتج</FileButton>
                <span className="ds-save-note">{note || 'بعد الإضافة المنتج بيدخل القايمة والفواتير على طول.'}</span>
            </div>
        </>
    );
}

export const openSupplierFromSection = (name: string) => {
    supplierNav.pending = name;
    try { window.sessionStorage.setItem(OPEN_SUPPLIER_KEY, name); } catch (error) { /* المتصفح بيمنع التخزين جوه الفايل */ }
};

export const supplierLinkTo = (name: string) => `/suppliers?sup=${encodeURIComponent(name)}`;

export const logRowStored = (savedId: string, text: string) => {
    if (!savedId) return false;
    try {
        const raw = localStorage.getItem('abbasi-app-v2');
        if (raw) {
            const parsed = JSON.parse(raw) as { collections?: { price_log?: Array<{ id?: string; data?: string }> } };
            const list = parsed && parsed.collections ? parsed.collections.price_log : null;
            const row = Array.isArray(list) ? list.find((item) => String(item.id) === String(savedId)) : null;
            return !!row && String(row.data || '').length === text.length;
        }
    } catch (error) { /* الفايل: مفيش localStorage، بنعتمد على رد الـ SDK */ }
    return true;
};

// تعديل «الحد الأدنى» لصنف من جوه الفاتورة: بيقرا صف المخزون لحظتها، وبيغيّر الحد الأدنى بس.
// المتاح والأسعار مايتلمسوش، والقيمة بتفضل بعد أي حركة مخزون لأن stockDetailWith بيحافظ على الحد الأدنى.
export const saveMinForProduct = (name: string, code: string, rawValue: string) => {
    const cleanName = String(name ?? '').trim();
    const typed = String(rawValue ?? '').trim();
    if (!cleanName || typed === '') return '';
    const value = Math.max(0, Math.round(Number(typed.replace(/[^\d.]/g, '')) || 0));
    let rows: Item[] = [];
    try { rows = getRows('stock') as Item[]; } catch (error) { rows = []; }
    const row = rows.find((item) => norm(String(item.title ?? '')) === norm(cleanName));
    const currentMatch = /الحد الأدنى\s*(\d+)/.exec(String(row?.detail ?? ''));
    const current = currentMatch ? Number(currentMatch[1]) : null;
    if (current !== null && current === value) return '';
    const edits = invoiceEditsFor('stock');
    if (!edits) return '';
    const qty = row ? stockQty(row) : 0;
    try {
        if (row) edits.update(String(row.id), { detail: stockDetailWithMin(row, code, qty, value) });
        else edits.add({ title: cleanName, detail: stockDetailWithMin(undefined, code, qty, value) });
        return cleanName;
    } catch (error) {
        return '';
    }
};

export const stockDetailWithMin = (row: Record<string, unknown> | undefined, code: string, qty: number, min: number) => {
    const base = stockDetailWith(row, code, qty);
    if (/الحد الأدنى\s*\d+/.test(base)) return base.replace(/الحد الأدنى\s*\d+/, `الحد الأدنى ${min}`);
    return `${base} · الحد الأدنى ${min}`;
};

// مطابقة صف المخزون بالكود الأول وبعدها بالاسم (نفس ترتيب الرئيسية)
export const stockRowLookup = (stockRows: Array<Record<string, unknown>>) => {
    const byCode = new Map<string, Record<string, unknown>>();
    const byName = new Map<string, Record<string, unknown>>();
    for (const row of stockRows) {
        const code = String(row.detail ?? '').split('·')[0].trim();
        if (code && !byCode.has(code)) byCode.set(code, row);
        const key = norm(String(row.title ?? ''));
        if (!byName.has(key)) byName.set(key, row);
    }
    return (row: { code: string; title: string }) => (row.code ? byCode.get(row.code) : undefined) ?? byName.get(norm(row.title));
};

// سعر الشراء بيتخزن جوه وصف الصنف: شراء 12.5
export const costOf = (detail: unknown) => {
    const match = /شراء\s*([\d.]+)/.exec(String(detail ?? ''));
    return match ? match[1] : '';
};

export const detailWithCost = (detail: unknown, cost: string) => {
    const parts = String(detail ?? '').split('·').map((part) => part.trim()).filter(Boolean);
    const index = parts.findIndex((part) => /^شراء/.test(part));
    const clean = String(cost ?? '').replace(/[^\d.]/g, '');
    if (!clean) return parts.filter((part, i) => i !== index).join(' · ');
    if (index >= 0) return parts.map((part, i) => (i === index ? `شراء ${clean}` : part)).join(' · ');
    return [...parts, `شراء ${clean}`].join(' · ');
};

export const supplierNav: { pending: string } = { pending: '' };

export type ImportRow = { raw: string; name: string; qty: number | null; ws: string; rt: string };

export type ImportResult = { line: string; reason: string };

export const parseImportLine = (raw: string): ImportRow => {
    const line = toLatinDigits(raw).replace(/[·|;,\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    let parts = line.split(' ').filter(Boolean);
    const numbers: string[] = [];
    while (parts.length > 1) {
        const last = parts[parts.length - 1];
        if (/^-?\d+(?:\.\d+)?$/.test(last)) {
            numbers.unshift(parts.pop() as string);
        } else break;
    }
    const name = parts.join(' ').trim();
    const qty = numbers.length >= 2 ? Number(numbers[0]) : null;
    const ws = numbers.length >= 3 ? numbers[1] : '';
    const rt = numbers.length >= 3 ? numbers[2] : numbers.length === 2 ? numbers[1] : '';
    return { raw: raw.trim(), name, qty: Number.isFinite(qty as number) ? qty : null, ws, rt };
};

export type SupplierRow = { id: string; name: string; phone: string; area: string; notes: string; cats: string[] };

export const parseSupplierRow = (item: Item): SupplierRow => {
    let d: Record<string, unknown> = {};
    try { d = JSON.parse(String(item.data ?? '{}')) as Record<string, unknown>; } catch (error) { d = {}; }
    return {
        id: String(item.id ?? ''),
        name: String(item.title ?? ''),
        phone: String(d.phone ?? ''),
        area: String(d.area ?? ''),
        notes: String(d.notes ?? ''),
        cats: Array.isArray(d.cats) ? (d.cats as unknown[]).map((entry) => String(entry)) : [],
    };
};

// القسم الجديد اللي بيتكتب على منتج، أو اللي بيتضاف من زر «أضف قسم»، لازم يبقى له مورد بنفس الاسم
// عشان يبان في الموردين من غير ما يكتب الاسم مرتين. القسم القديم مايتلمسش، والمورد الموجود مايتكررش.
export const isKnownSection = (name: string) => {
    const key = norm(name);
    if (!key) return true;
    if (DEFAULT_CATS.some((entry) => norm(entry) === key)) return true;
    if (CAT_TREE.some((main) => norm(main.name) === key || main.subs.some((sub) => norm(sub) === key))) return true;
    try { if (getRows('categories').some((row) => norm(String(row.title ?? '')) === key)) return true; } catch (error) { /* مفيش مخزن */ }
    try { if (getRows('products').some((row) => norm(parseProduct(row as Item).category) === key)) return true; } catch (error) { /* مفيش مخزن */ }
    return false;
};

export const ensureSupplierForSection = (section: string) => {
    const name = String(section ?? '').trim().replace(/[·›]/g, ' ').replace(/\s+/g, ' ');
    if (!name) return 'empty';
    const key = norm(name);
    let rows: Item[] = [];
    try { rows = getRows('suppliers') as Item[]; } catch (error) { rows = []; }
    const exists = rows.map(parseSupplierRow).some((row) => norm(row.name) === key || row.cats.some((cat) => norm(cat) === key));
    if (exists) return 'exists';
    const edits = invoiceEditsFor('suppliers');
    if (!edits) return 'no-api';
    try {
        edits.add({ title: name, detail: '', data: JSON.stringify({ phone: '', area: '', notes: '', cats: [name] }) });
        return 'created';
    } catch (error) {
        return 'failed';
    }
};

export const asText = (value: unknown) =>
    typeof value === 'string' ? value : String((value as { target?: { value?: string } })?.target?.value ?? '');

export type DraftLine = { id: number; name: string; code: string; unit: string; section: string; qty: string; wholesale: string; retail: string; pack: string; qtyMode: 'piece' | 'carton' | 'roll'; rollSize: string; discount: string; note: string; min?: string };

export type SavedLine = { name: string; code: string; unit: string; section?: string; qty: number; wholesale: number; retail: number; cartons?: number; packSize?: number; discount?: number; note?: string; unitQty?: number; unitSize?: number; unitPrice?: number };

export type SavedInvoice = {
    id: string;
    number: string;
    date: string;
    dateText: string;
    customer: string;
    // رقم صف العميل — الربط الحقيقي. الاسم للعرض بس
    customerId?: string;
    supplier?: string;
    direction?: string;
    phone: string;
    address: string;
    rep: string;
    payment: string;
    kind: string;
    lines: SavedLine[];
    subtotal: number;
    discount: number;
    // خصم على إجمالي الفاتورة (مبلغ بالجنيه) — غير «خصم المرتجع» اللي فوق
    saleDiscount?: number;
    net: number;
    paid: number;
    due: number;
    returnDiscount?: number;
    additions?: number;
    prevBalance?: number;
    // المستحقات والمرتجعات اللي دخلت في رصيد الفاتورة دي، عشان ماتتحسبش مرتين
    carriedCharges?: string[];
    carriedReturns?: string[];
    quick?: boolean;
    saleId?: string;
};

// فهرس العملاء: بيربط المستند بالعميل برقمه (customerId) مش باسمه.
// الاسم بيتغيّر، والرقم ثابت — فأي مستند معاه رقم عميل بياخد الاسم الحالي وقت القراءة.
export const customerIndex: { byId: Map<string, string>; byName: Map<string, string> } = { byId: new Map(), byName: new Map() };

export const setCustomerIndex = (rows: Item[]) => {
    customerIndex.byId.clear();
    customerIndex.byName.clear();
    for (const row of rows || []) {
        const id = String(row?.id ?? '');
        const name = String(row?.title ?? '').trim();
        if (!id || !name) continue;
        customerIndex.byId.set(id, name);
        const key = norm(name);
        if (!customerIndex.byName.has(key)) customerIndex.byName.set(key, id);
    }
};

// رقم العميل من اسمه — وقت إنشاء مستند جديد
export const customerIdOf = (name: string) => customerIndex.byName.get(norm(name)) || '';

// الاسم الحالي للمستند: معاه رقم عميل؟ ناخد الاسم من الفهرس. لأ؟ نرجع للاسم المتسجل فيه
export const resolvedCustomerName = (customer: unknown, customerId: unknown) => {
    const id = String(customerId ?? '').trim();
    if (id) {
        const live = customerIndex.byId.get(id);
        if (live) return live;
    }
    return String(customer ?? '');
};

export const refreshCustomerIndex = () => {
    try { setCustomerIndex(getRows('customers') as Item[]); } catch (error) { /* لسه مفيش مخزن */ }
};

// الفهرس بيتحدّث مع أي تغيير في المخزن، فأي شاشة بتقرا فاتورة أو مستحق بتلاقي الأسماء الحالية
try { subscribe(refreshCustomerIndex); } catch (error) { /* قبل ما المخزن يجهز */ }
refreshCustomerIndex();

export const SESSION_INVOICES: SavedInvoice[] = [];

export const invoiceKey = (invoice: SavedInvoice) => invoice.number || invoice.saleId || invoice.id;

export const rememberInvoice = (invoice: SavedInvoice) => {
    const key = invoiceKey(invoice);
    if (SESSION_INVOICES.every((row) => invoiceKey(row) !== key)) SESSION_INVOICES.unshift(invoice);
};

export const forgetInvoice = (invoice: SavedInvoice) => {
    const key = invoiceKey(invoice);
    const index = SESSION_INVOICES.findIndex((row) => invoiceKey(row) === key);
    if (index >= 0) SESSION_INVOICES.splice(index, 1);
};

export const allInvoices = (items: Item[]) => {
    const stored = items.map((item, index) => parseInvoice(item, index));
    const keys = stored.map((inv) => invoiceKey(inv));
    return [...SESSION_INVOICES.filter((inv) => keys.indexOf(invoiceKey(inv)) === -1), ...stored];
};

export const monthKeyOf = (invoice: SavedInvoice) => {
    const match = /^(\d{4})\/(\d{1,2})/.exec(String(invoice.date ?? ''));
    return match ? `${match[1]}-${String(match[2]).padStart(2, '0')}` : '0000-00';
};

export const monthLabelOf = (key: string) => {
    const [year, month] = key.split('-');
    const index = Number(month) - 1;
    return AR_MONTHS[index] ? `${AR_MONTHS[index]} ${year}` : 'بدون تاريخ';
};

export const SALES_ORDER = (a: SavedInvoice, b: SavedInvoice) =>
    String(b.date ?? '').localeCompare(String(a.date ?? '')) || String(b.number ?? '').localeCompare(String(a.number ?? ''));

export const SHOP = {
    name: 'العباسي للأدوات الكهربائية',
    short: 'العباسي',
    place: 'بلطيم، كفر الشيخ',
    phones: '01208495520 · 01095605795 · 01068071666',
};

export const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export const PAYMENTS = ['كاش', 'آجل', 'دفعة مقدمة والباقي آجل', 'تحويل بنكي'];

export const kindShort = (kind: string) => (kind === 'purchase' ? 'مشتريات' : kind === 'wholesale' ? 'جملة' : 'قطاعي');

export const todayParts = () => {
    const d = new Date();
    const date = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
    const dateText = `${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    return { date, dateText, year: d.getFullYear() };
};

// لوجو الفاتورة المطبوعة بيتحمّل في وقت فراغ، عشان ما يتقلش أول شاشة

export let LOGO_DATA_URI = '';

export const loadInvoiceLogo = () => {
    const run = () => { import('./photos/logoData').then((mod) => { LOGO_DATA_URI = mod.LOGO_DATA_URI; }).catch(() => { /* الفاتورة هتستخدم اللوجو العادي */ }); };
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    if (idle) idle(run); else window.setTimeout(run, 1200);
};

export const esc = (value: string) =>
    String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export type BridgeInfo = { ready: boolean; owner: boolean };

export const BRIDGE: BridgeInfo = { ready: false, owner: true };

export const bridgeListeners = new Set<() => void>();

export const bumpBridge = () => bridgeListeners.forEach((listener) => { try { listener(); } catch (error) { /* ignore */ } });

export const bridgeProbe = (async () => {
    try {
        const api = (window as unknown as { appFileBridge?: { request?: (name: string, payload: unknown) => Promise<unknown> } }).appFileBridge;
        if (!api || typeof api.request !== 'function') {
            // ستاندالون: مفيش بريدج خالص، يعني التطبيق مفتوح على جهاز صاحبه ومفيش حساب تاني يتعارض معاه
            BRIDGE.ready = true;
            BRIDGE.owner = true;
        } else {
            const context = (await api.request('context', null)) as { isOwnerUser?: boolean } | null;
            BRIDGE.owner = !!(context && context.isOwnerUser === true);
            BRIDGE.ready = true;
        }
    } catch (error) {
        BRIDGE.ready = true;
        BRIDGE.owner = false;
    }
    bumpBridge();
    return BRIDGE;
})();

export const canSaveToFile = () => !BRIDGE.ready || BRIDGE.owner;

export const NO_BRIDGE_NOTE = 'الفاتورة مش هتتحفظ: الصفحة دي مفتوحة من غير حساب صاحب الملف، فالحفظ بيفضل على الشاشة بس ومش بيوصل للتخزين. افتح التطبيق من حسابك وبعدين احفظ.';

export const useBridgeOwner = () => {
    const [state, setState] = useState<BridgeInfo>({ ready: BRIDGE.ready, owner: BRIDGE.owner });
    useEffect(() => {
        const listener = () => setState({ ready: BRIDGE.ready, owner: BRIDGE.owner });
        bridgeListeners.add(listener);
        listener();
        return () => { bridgeListeners.delete(listener); };
    }, []);
    return state;
};

export const invoiceEditsFor = (collection: string) => {
    if (!canSaveToFile()) return null;
    const factory = (FilesKit as unknown as {
        liveListEdits?: (name: string) => {
            add: (props: Item, after?: string) => string;
            update: (id: string, props: Item) => void;
            remove: (id: string) => void;
        };
    }).liveListEdits;
    if (!factory) return null;
    try {
        const direct = factory(collection);
        if (collection !== 'products') return direct;
        const writeChunk = (itemId: string, rows: Array<Record<string, unknown>>) => {
            const catalog = factory(CATALOG_COLLECTION);
            catalog.update(itemId, { chunk: JSON.stringify(rows) });
        };
        return {
            add: (props: Item, after?: string) => {
                const last = catalogCache[catalogCache.length - 1];
                if (!last) return direct.add(props, after);
                const rows = last.rows.slice();
                const id = `p-new-${Date.now()}`;
                rows.push({ id, ...props });
                last.rows = rows;
                writeChunk(last.itemId, rows);
                return id;
            },
            update: (id: string, props: Item) => {
                const chunk = catalogCache.find((entry) => entry.rows.some((row) => String(row.id) === id));
                if (!chunk) { direct.update(id, props); return; }
                const rows = chunk.rows.map((row) => (String(row.id) === id ? { ...row, ...props } : row));
                chunk.rows = rows;
                writeChunk(chunk.itemId, rows);
            },
            remove: (id: string) => {
                const chunk = catalogCache.find((entry) => entry.rows.some((row) => String(row.id) === id));
                if (!chunk) { direct.remove(id); return; }
                const rows = chunk.rows.filter((row) => String(row.id) !== id);
                chunk.rows = rows;
                writeChunk(chunk.itemId, rows);
            },
        };
    } catch (error) {
        return null;
    }
};

// نسخة السجل بتتأكد من المخزن المحلي في الستاندالون، ومن رد الـ SDK في الفايل.

export const parseInvoice = (item: Item, index: number): SavedInvoice => {
    const title = String(item.title ?? '');
    const detail = String(item.detail ?? '');
    const numberMatch = /INV-\d{4}-\d+/.exec(title);
    const titleCustomer = title.includes('—') ? title.split('—').slice(1).join('—').trim() : '';
    let payload: Partial<SavedInvoice> = {};
    const raw = String(item.data ?? '');
    if (raw) {
        try {
            payload = JSON.parse(raw) as Partial<SavedInvoice>;
        } catch (error) {
            payload = {};
        }
    }
    return {
        id: String(item.id ?? index),
        number: payload.number ?? (numberMatch ? numberMatch[0] : ''),
        date: payload.date ?? detail.split('·')[0].trim(),
        dateText: payload.dateText ?? detail.split('·')[0].trim(),
        customer: resolvedCustomerName(payload.customer ?? (titleCustomer || 'بدون اسم عميل'), payload.customerId ?? ''),
        customerId: String(payload.customerId ?? ''),
        supplier: payload.supplier ?? '',
        direction: payload.direction ?? 'sale',
        phone: payload.phone ?? '',
        address: payload.address ?? '',
        rep: payload.rep ?? '',
        payment: payload.payment ?? 'كاش',
        kind: payload.kind ?? 'retail',
        lines: payload.lines ?? [],
        subtotal: payload.subtotal ?? num(item.price),
        discount: payload.discount ?? 0,
        saleDiscount: payload.saleDiscount ?? 0,
        net: payload.net ?? num(item.price),
        paid: payload.paid ?? 0,
        due: payload.due ?? Math.max(0, (payload.net ?? num(item.price)) - (payload.paid ?? 0)),
        returnDiscount: payload.returnDiscount ?? 0,
        additions: payload.additions ?? 0,
        prevBalance: payload.prevBalance ?? 0,
        carriedCharges: Array.isArray(payload.carriedCharges) ? payload.carriedCharges.map(String) : [],
        carriedReturns: Array.isArray(payload.carriedReturns) ? payload.carriedReturns.map(String) : [],
        quick: payload.quick === true,
        saleId: payload.saleId ?? '',
    };
};

export const invStamp = (inv: SavedInvoice) => `${String(inv.date ?? '')}|${String(inv.number ?? '')}`;

// كل أسماء العملاء اللي ليهم أي حاجة: قايمة العملاء + أي اسم على فاتورة أو مستحق أو مرتجع
export const customerNamesOf = (invoices: SavedInvoice[], charges: Charge[], returns: Item[], customers: Item[]) => {
    const names = new Map<string, string>();
    const add = (value: unknown) => {
        const name = String(value ?? '').trim();
        if (!name) return;
        const key = norm(name);
        if (!names.has(key)) names.set(key, name);
    };
    customers.forEach((row) => add((row as Item).title));
    invoices.forEach((inv) => { if (!inv.quick) add(inv.customer); });
    charges.forEach((row) => add(row.customer));
    (returns || []).forEach((row) => add((row as Item).customer ?? (row as Item).title));
    return [...names.values()];
};

// إجمالي «فلوس لسه ما اتحصلتش»: مجموع اللي على كل عميل بنفس حساب الفاتورة — مش مجموع فواتير
export const totalOutstanding = (invoices: SavedInvoice[], payments: Payment[], charges: Charge[], returns: Item[], customers: Item[]) =>
    Math.round(customerNamesOf(invoices, charges, returns, customers)
        .reduce((sum, name) => sum + customerBalance(invoices, payments, charges, returns, name).total, 0) * 100) / 100;

export const sortedForCustomer = (list: SavedInvoice[], customer: string) => {
    const key = norm(customer);
    return list
        .filter((inv) => !inv.quick && norm(inv.customer || '') === key)
        .sort((a, b) => (invStamp(a) < invStamp(b) ? -1 : 1));
};

export const lastInvoiceFor = (list: SavedInvoice[], customer: string): SavedInvoice | undefined => {
    const mine = sortedForCustomer(list, customer);
    return mine.length > 0 ? mine[mine.length - 1] : undefined;
};

// الرصيد على العملاء = آخر رصيد لكل عميل (رصيد جاري، مش مجموع الفواتير)

// المستحق الحقيقي: لكل فاتورة (إجمالي − المدفوع معاها − السداد اللي بعدها)
export const outstandingOf = (list: SavedInvoice[], payments: Payment[] = [], customer?: string) => {
    const sales = list.filter((inv) => inv.direction !== 'purchase' && !inv.quick);
    let total = 0;
    for (const inv of sales) {
        if (customer && norm(inv.customer) !== norm(customer)) continue;
        const paidWith = Number(inv.paid) || 0;
        const later = payments
            .filter((p) => p.direction !== 'purchase' && norm(p.customer) === norm(inv.customer) && p.after === String(inv.number || ''))
            .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        total += Math.max(0, (Number(inv.net) || 0) - paidWith - later);
    }
    return Math.round(total * 100) / 100;
};

export const owedOf = (list: SavedInvoice[], payments: Payment[] = []) => {
    const latest: Record<string, SavedInvoice> = {};
    list.forEach((inv) => {
        if (inv.quick) return;
        const key = norm(inv.customer || '');
        const cur = latest[key];
        if (!cur || invStamp(inv) > invStamp(cur)) latest[key] = inv;
    });
    return Object.keys(latest).reduce((sum, key) => {
        const inv = latest[key];
        const paid = payments.filter((x) => norm(x.customer) === key && x.after === invRef(inv)).reduce((t, x) => t + x.amount, 0);
        return sum + Math.max(0, (Number(inv.due) || 0) - paid);
    }, 0);
};

// سداد العميل: بيتخصم من رصيده الجاري، والفاتورة الجاية بتاخد الرصيد بعد الخصم

export type Payment = { id: string; customer: string; customerId?: string; amount: number; date: string; dateText: string; after: string; before: number; balanceAfter: number; supplier?: string; direction?: string };

export const SESSION_PAYMENTS: Payment[] = [];

export const DELETED_PAYMENTS: string[] = [];

export const parsePayment = (item: Item, index: number): Payment => {
    let p: Partial<Payment> = {};
    try { p = JSON.parse(String(item.data ?? '{}')) as Partial<Payment>; } catch (error) { p = {}; }
    return {
        id: String(item.id ?? index),
        customer: resolvedCustomerName(p.customer ?? '', p.customerId ?? ''),
        customerId: String(p.customerId ?? ''),
        amount: Number(p.amount ?? item.price) || 0,
        date: p.date ?? '',
        dateText: p.dateText ?? '',
        after: p.after ?? '',
        before: Number(p.before) || 0,
        balanceAfter: Number(p.balanceAfter) || 0,
        supplier: p.supplier ?? '',
        direction: p.direction ?? 'sale',
    };
};

export const allPayments = (items: Item[]) => {
    const stored = items.map(parsePayment);
    const ids = stored.map((x) => x.id);
    return [...SESSION_PAYMENTS.filter((x) => ids.indexOf(x.id) === -1), ...stored].filter((x) => DELETED_PAYMENTS.indexOf(x.id) === -1);
};

// مبلغ مضاف على العميل من غير فاتورة: بيتحسب في «عليه» وبيتخصم بالسداد، وعدد الفواتير ما بيتأثرش

export type Charge = { id: string; customer: string; customerId?: string; amount: number; note: string; date: string; dateText: string };

export const SESSION_CHARGES: Charge[] = [];

export const DELETED_CHARGES: string[] = [];

export const parseCharge = (item: Item, index: number): Charge => {
    let c: Partial<Charge> = {};
    try { c = JSON.parse(String(item.data ?? '{}')) as Partial<Charge>; } catch (error) { c = {}; }
    const detail = String(item.detail ?? '');
    return {
        id: String(item.id ?? index),
        customer: resolvedCustomerName(c.customer ?? String(item.customer ?? item.title ?? ''), c.customerId ?? ''),
        customerId: String(c.customerId ?? ''),
        amount: Number(c.amount ?? item.price) || 0,
        note: c.note ?? (detail.split('·')[1] || '').trim(),
        date: c.date ?? detail.split('·')[0].trim(),
        dateText: c.dateText ?? detail.split('·')[0].trim(),
    };
};

export const allCharges = (items: Item[]) => {
    const stored = items.map(parseCharge);
    const ids = stored.map((x) => x.id);
    return [...SESSION_CHARGES.filter((x) => ids.indexOf(x.id) === -1), ...stored].filter((x) => DELETED_CHARGES.indexOf(x.id) === -1);
};

export const chargesTotalFor = (charges: Charge[], customer: string) =>
    charges.filter((x) => norm(x.customer) === norm(customer)).reduce((sum, x) => sum + (Number(x.amount) || 0), 0);

export const invRef = (inv: SavedInvoice) => String(inv.number || inv.id);

// المستحقات والمرتجعات اللي اتغطّت جوه فاتورة: بطلت تتحسب لوحدها عشان ماتتعدّش مرتين
export const carriedByInvoices = (invoices: SavedInvoice[]) => {
    const charges = new Set<string>();
    const returns = new Set<string>();
    for (const inv of invoices) {
        for (const id of inv.carriedCharges || []) charges.add(String(id));
        for (const id of inv.carriedReturns || []) returns.add(String(id));
    }
    return { charges, returns };
};

export type CustomerBalance = { total: number; invoice: number; charges: number; credit: number; chargesPaid: number; last: SavedInvoice | undefined; openCharges: Charge[]; openReturns: Item[] };

// إجمالي اللي على العميل دلوقتي: رصيد آخر فاتورة + المستحقات اللي لسه مش على فاتورة − المرتجع − السداد اللي من غير فاتورة.
// الرقم ده هو اللي بيتعرض في شاشة العملاء، وهو نفسه اللي بينزل «رصيد سابق» في الفاتورة الجديدة.
export const customerBalance = (invoices: SavedInvoice[], payments: Payment[], charges: Charge[], returns: Item[], customer: string): CustomerBalance => {
    const bal = balanceFor(invoices, payments, customer);
    const carried = carriedByInvoices(invoices);
    const openCharges = charges.filter((row) => norm(row.customer) === norm(customer) && !carried.charges.has(String(row.id)));
    const openReturns = (returns || []).filter((row) => {
        const name = String((row as Item).customer ?? (row as Item).title ?? '');
        return norm(name) === norm(customer) && !carried.returns.has(String((row as Item).id ?? ''));
    });
    const chargesTotal = openCharges.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
    const credit = openReturns.reduce((sum, row) => sum + (Number((row as Item).amount ?? (row as Item).price ?? 0) || 0), 0);
    const chargesPaid = payments
        .filter((x) => norm(x.customer) === norm(customer) && !x.supplier && !String(x.after || '').trim())
        .reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
    const total = Math.max(0, Math.round((bal.balance - credit + chargesTotal - chargesPaid) * 100) / 100);
    return { total, invoice: bal.balance, charges: chargesTotal, credit, chargesPaid, last: bal.last, openCharges, openReturns };
};

export const balanceFor = (invoices: SavedInvoice[], payments: Payment[], customer: string) => {
    const last = lastInvoiceFor(invoices, customer);
    if (!last) return { balance: 0, paid: 0, last };
    const ref = invRef(last);
    const paid = payments.filter((x) => norm(x.customer) === norm(customer) && x.after === ref).reduce((sum, x) => sum + x.amount, 0);
    return { balance: Math.max(0, Math.round(((Number(last.due) || 0) - paid) * 100) / 100), paid, last };
};

// الفاتورة الأخيرة للعميل هي اللي عليها الرصيد الجاري؛ اللي قبلها رصيدها اترحّل عليها

export const isLatestFor = (inv: SavedInvoice, all: SavedInvoice[]) => {
    if (inv.quick) return true;
    const last = lastInvoiceFor(all, inv.customer || '');
    return !last || String(last.id) === String(inv.id);
};

export const dueLabel = (inv: SavedInvoice, all: SavedInvoice[], payments: Payment[] = []) => {
    const paidLater = isLatestFor(inv, all) && !inv.quick
        ? payments.filter((x) => norm(x.customer) === norm(inv.customer || '') && x.after === invRef(inv)).reduce((t, x) => t + x.amount, 0)
        : 0;
    const due = Math.max(0, (Number(inv.due) || 0) - paidLater);
    if (due <= 0) return 'مدفوعة';
    return isLatestFor(inv, all) ? `متبقي ${money(due)} ج.م` : 'مرحّل';
};

export const linePrice = (line: SavedLine, kind: string) => (kind === 'purchase' || kind === 'wholesale' ? line.wholesale : line.retail);

export const lineNetPrice = (line: SavedLine, kind: string) => {
    const price = linePrice(line, kind) || 0;
    const pct = Math.min(100, Math.max(0, Number(line.discount) || 0));
    return Math.round(price * (1 - pct / 100) * 100) / 100;
};
// سعر الوحدة اللي اتختارت على السطر (بعد الخصم). الفواتير القديمة ملهاش سعر وحدة، فبترجع لسعر القطعة

export const lineUnitNetPrice = (line: SavedLine, kind: string) => {
    if (line.unitPrice == null) return lineNetPrice(line, kind);
    const pct = Math.min(100, Math.max(0, Number(line.discount) || 0));
    return Math.round(Number(line.unitPrice) * (1 - pct / 100) * 100) / 100;
};

export const lineUnitCount = (line: SavedLine) => Number(line.unitQty ?? line.qty) || 0;

export const lineUnitName = (line: SavedLine) => String(line.unit || 'قطعة');

export const lineTotal = (line: SavedLine, kind: string) => {
    const count = lineUnitCount(line);
    return Math.round(count * lineUnitNetPrice(line, kind) * 100) / 100;
};

// وحدة السطر: القطعة أو الكرتونة أو اللفة، والتحويل للقطع بيتحسب ويتخزن مع السطر

export const unitSizeOf = (line: { qtyMode?: string; pack?: string; rollSize?: string }) => {
    if (line.qtyMode === 'carton') return Number(line.pack) || Number(line.rollSize) || 0;
    if (line.qtyMode === 'roll') return Number(line.rollSize) || 0;
    return 1;
};

export const pieceLabelOf = (line: { unit?: string }) => {
    const unit = String(line.unit || '').trim();
    return !unit || unit === 'وحدة' || unit === 'قطعة' ? 'قطعة' : unit;
};

export const unitLabelOf = (line: { qtyMode?: string; unit?: string }) =>
    line.qtyMode === 'carton' ? 'كرتونة' : line.qtyMode === 'roll' ? 'لفة' : pieceLabelOf(line);
// عدد الوحدات اللي اتكتبت في السطر (٢ كرتونة / ٥ قطعة / ٣ لفة)

export const lineUnits = (line: { qty: string; pack?: string; rollSize?: string; qtyMode?: string }) =>
    (Number(line.qty) || 0) * unitSizeOf(line);

// أسعار السطر قبل خصم السطر (للمجموع في فاتورة المشتريات)

export const lineUnitGrossPrice = (line: SavedLine, kind: string) => {
    if (line.unitPrice == null) return linePrice(line, kind) || 0;
    return Number(line.unitPrice) || 0;
};

export const lineGrossTotal = (line: SavedLine, kind: string) =>
    Math.round(lineUnitCount(line) * lineUnitGrossPrice(line, kind) * 100) / 100;

export const lineDiscountMoney = (line: SavedLine, kind: string) =>
    Math.round((lineGrossTotal(line, kind) - lineTotal(line, kind)) * 100) / 100;
// باقي الفاتورة لوحدها، والرصيد الحالي = السابق + الباقي (زي فاتورة المورد الورقية)

export const invoiceRest = (inv: SavedInvoice) => Math.max(0, Math.round(((Number(inv.net) || 0) - (Number(inv.paid) || 0)) * 100) / 100);

export const invoicePrevBalance = (inv: SavedInvoice) => Number(inv.prevBalance) || 0;

export const invoiceCurrentBalance = (inv: SavedInvoice) => Math.round((invoicePrevBalance(inv) + invoiceRest(inv)) * 100) / 100;

export type PurchaseDocProps = { invoice: SavedInvoice };

// شكل فاتورة المشتريات زي ورقة المورد: بياناته فوق، رقم وتاريخ، الحساب، جدول البنود، والإجماليات

export function PurchaseDoc({ invoice }: PurchaseDocProps) {
    const supplier = invoice.supplier || invoice.customer;
    const meta = [invoice.phone, invoice.address].filter(Boolean).join(' · ');
    return (
        <div className="ds-pur">
            <div className="ds-pur-head">
                <b className="ds-pur-sup">{SHOP.name}</b>
                <span className="ds-pur-meta-line">{`${SHOP.place} · ${SHOP.phones}`}</span>
            </div>
            <div className="ds-pur-row">
                <span>فاتورة مشتريات: <b dir="ltr">{invoice.number}</b></span>
                <span>تاريخ: <b>{invoice.dateText}</b></span>
            </div>
            <div className="ds-pur-acc">الحساب: <b>{supplier}</b>{meta ? <i dir="auto">{meta}</i> : null}</div>
            <div className="ds-pur-scroll">
            <table className="ds-pur-table">
                <thead>
                    <tr>
                        <th className="c-no">#</th>
                        <th className="c-item">البند</th>
                        <th className="c-num">السعر</th>
                        <th className="c-num">الكمية</th>
                        <th className="c-num">المجموع</th>
                        <th className="c-num">الخصم</th>
                        <th className="c-num">الاجمالي</th>
                    </tr>
                </thead>
                <tbody>
                    {invoice.lines.map((line, index) => (
                        <tr key={`${line.name}-${index}`}>
                            <td className="c-no">{index + 1}</td>
                            <td className="c-item">
                                {line.name}
                                {line.unitQty && Number(line.unitSize) > 1 ? <small>{` · ${lineUnitCount(line)} × ${line.unitSize}`}</small> : null}
                            </td>
                            <td className="c-num" dir="ltr">{money(lineUnitGrossPrice(line, invoice.kind))}</td>
                            <td className="c-num" dir="ltr">{lineUnitCount(line)}</td>
                            <td className="c-num" dir="ltr">{money(lineGrossTotal(line, invoice.kind))}</td>
                            <td className="c-num" dir="ltr">{lineDiscountMoney(line, invoice.kind) > 0 ? money(lineDiscountMoney(line, invoice.kind)) : '0'}</td>
                            <td className="c-num is-strong" dir="ltr">{money(lineTotal(line, invoice.kind))}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            </div>
            <div className="ds-pur-totals">
                <div><span>المجموع:</span><b dir="ltr">{money(invoice.subtotal)}</b></div>
                <div><span>خصم مرتجع:</span><b dir="ltr">{money(invoice.discount)}</b></div>
                {Number(invoice.saleDiscount) > 0 && (
                    <div><span>خصم:</span><b dir="ltr">{`− ${money(Number(invoice.saleDiscount))}`}</b></div>
                )}
                <div className="is-strong"><span>الاجمالي:</span><b dir="ltr">{money(invoice.net)}</b></div>
                <div><span>دفع:</span><b dir="ltr">{money(Number(invoice.paid) || 0)}</b></div>
                <div><span>باقي:</span><b dir="ltr">{money(invoiceRest(invoice))}</b></div>
                <div><span>سابق رصيد مستحق:</span><b dir="ltr">{money(invoicePrevBalance(invoice))}</b></div>
                <div className="is-due"><span>حالي رصيد مستحق:</span><b dir="ltr">{money(invoiceCurrentBalance(invoice))}</b></div>
            </div>
        </div>
    );
}

export const purchaseDocHtml = (inv: SavedInvoice, doc: string = 'purchase') => {
    const isPurchase = doc === 'purchase';
    const supplier = isPurchase ? (inv.supplier || inv.customer) : inv.customer;
    const meta = [inv.phone, inv.address].filter(Boolean).join(' · ');
    const rows = inv.lines.map((line, index) => `<tr>
        <td class="c-no">${index + 1}</td>
        <td class="c-item">${esc(line.name)}${line.unitQty && Number(line.unitSize) > 1 ? `<small> · ${lineUnitCount(line)} ${esc(lineUnitName(line))} × ${Number(line.unitSize)}</small>` : ''}</td>
        <td class="c-num" dir="ltr">${money(lineUnitGrossPrice(line, inv.kind))}</td>
        <td class="c-num" dir="ltr">${lineUnitCount(line)}</td>
        <td class="c-num" dir="ltr">${money(lineGrossTotal(line, inv.kind))}</td>
        <td class="c-num" dir="ltr">${lineDiscountMoney(line, inv.kind) > 0 ? money(lineDiscountMoney(line, inv.kind)) : '0'}</td>
        <td class="c-num strong" dir="ltr">${money(lineTotal(line, inv.kind))}</td>
    </tr>`).join('');
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(inv.number)}</title>
<style>
@page { size: A4; margin: 12mm 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif; color: #111827; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pur-head { text-align: center; border-bottom: 2px solid #1f3a8a; padding-bottom: 8px; }
.pur-head b { display: block; font-size: 17px; font-weight: 800; color: #123f9c; }
.pur-head span { display: block; margin-top: 3px; font-size: 10.5px; color: #4b5563; line-height: 1.6; }
.pur-row { display: flex; justify-content: space-between; gap: 12px; margin-top: 10px; font-size: 11.5px; color: #374151; }
.pur-row b { color: #111827; }
.pur-title { font-size: 18px; font-weight: 800; color: #123f9c; }
.pur-sub { margin-top: 2px; }
.pur-sub b { color: #123f9c; font-weight: 800; }
.pur-acc { margin-top: 6px; font-size: 11.5px; color: #374151; }
.pur-acc b { color: #123f9c; font-weight: 800; }
.pur-acc i { font-style: normal; color: #6b7280; font-size: 10.5px; }
table { width: 100%; border-collapse: collapse; margin-top: 10px; table-layout: fixed; font-size: 10.5px; }
thead th { background: #1f3a8a; color: #ffffff; font-weight: 700; padding: 6px 5px; border: 1px solid #1f3a8a; }
tbody td { padding: 4.5px 5px; border: 1px solid #d1d5db; height: 22px; }
tbody tr:nth-child(even) td { background: #f8fafc; }
th.c-no, td.c-no { width: 6%; text-align: center; }
th.c-item, td.c-item { width: 40%; text-align: right; }
th.c-num, td.c-num { width: 11%; text-align: center; font-variant-numeric: tabular-nums; }
td.c-item small { font-size: 9px; color: #6b7280; }
td.c-num.strong { font-weight: 800; }
.pur-totals { margin-top: 10px; width: 58%; margin-right: auto; }
.pur-totals div { display: flex; justify-content: space-between; gap: 10px; padding: 4px 9px; font-size: 11px; border: 1px solid #d1d5db; border-top: 0; background: #fbfcfe; }
.pur-totals div:first-child { border-top: 1px solid #d1d5db; }
.pur-totals span { color: #4b5563; }
.pur-totals b { color: #111827; font-variant-numeric: tabular-nums; }
.pur-totals .is-strong { background: #eef3fc; }
.pur-totals .is-strong b { color: #123f9c; font-weight: 800; }
.pur-totals .is-due { background: #fff7d6; }
.pur-totals .is-due b { color: #6b4e00; font-weight: 800; }
.foot { margin-top: 12px; border-top: 1px solid #d1d5db; padding-top: 6px; font-size: 10px; color: #6b7280; display: flex; justify-content: space-between; gap: 8px; }
.noprint { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); }
.noprint button { font-family: inherit; font-size: 14px; font-weight: 700; border: 0; border-radius: 12px; padding: 12px 22px; background: #123f9c; color: #ffffff; cursor: pointer; }
@media print { .noprint { display: none; } }
</style></head><body>
<div class="pur-head"><b>${esc(SHOP.name)}</b><span>${esc(SHOP.place)} · <span dir="ltr">${esc(SHOP.phones)}</span></span></div>
<div class="pur-row"><span class="pur-title">فاتورة</span><span>تاريخ: <b>${esc(inv.dateText)}</b></span></div>
<div class="pur-row pur-sub"><span>${isPurchase ? 'مشتريات' : 'بيع'}: <b dir="ltr">${esc(inv.number)}</b></span>${isPurchase ? '' : `<span>${kindShort(inv.kind)}${inv.rep ? ` · مندوب: ${esc(inv.rep)}` : ''}</span>`}</div>
<div class="pur-acc">الحساب: <b>${esc(supplier)}</b>${meta ? ` <i dir="auto">${esc(meta)}</i>` : ''}</div>
<table>
  <thead><tr><th class="c-no">#</th><th class="c-item">البند</th><th class="c-num">السعر</th><th class="c-num">الكمية</th><th class="c-num">المجموع</th><th class="c-num">الخصم</th><th class="c-num">الاجمالي</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="pur-totals">
  <div><span>المجموع:</span><b dir="ltr">${money(inv.subtotal)}</b></div>
  <div><span>خصم مرتجع:</span><b dir="ltr">${money(inv.discount)}</b></div>
  ${Number(inv.saleDiscount) > 0 ? `<div><span>خصم:</span><b dir="ltr">− ${money(Number(inv.saleDiscount))}</b></div>` : ''}
  <div class="is-strong"><span>الاجمالي:</span><b dir="ltr">${money(inv.net)}</b></div>
  <div><span>دفع:</span><b dir="ltr">${money(Number(inv.paid) || 0)}</b></div>
  <div><span>باقي:</span><b dir="ltr">${money(invoiceRest(inv))}</b></div>
  <div><span>سابق رصيد مستحق:</span><b dir="ltr">${money(invoicePrevBalance(inv))}</b></div>
  <div class="is-due"><span>حالي رصيد مستحق:</span><b dir="ltr">${money(invoiceCurrentBalance(inv))}</b></div>
</div>
<div class="foot"><span>${esc(SHOP.name)}</span><span dir="ltr">${esc(SHOP.phones)}</span></div>
<div class="noprint"><button onclick="window.print()">اطبع / احفظ PDF</button></div>
<script>window.addEventListener('load', function () { setTimeout(function () { try { window.print(); } catch (e) {} }, 500); });</script>
</body></html>`;
};

export const invoiceHtml = (inv: SavedInvoice, doc: string = 'sale') => {
    if (doc === 'purchase' || doc === 'sale') return purchaseDocHtml(inv, doc);
    const logoUrl = LOGO_DATA_URI || logo;
    const rows = inv.lines
        .map((line, index) => `<tr>
            <td class="name">${esc(line.name)}${line.section ? `<div class="sect">${esc(line.section)}</div>` : ''}${line.code ? ` <small class="code">${esc(line.code)}</small>` : ''}${line.unit ? ` <small class="code">${esc(line.unit)}</small>` : ''}</td>
            <td class="num">${lineUnitCount(line)}${line.unitQty && Number(line.unitSize) > 1 ? ` <small>(${line.qty})</small>` : ''}</td>
            <td class="num">${money(lineUnitNetPrice(line, inv.kind))}</td>
            <td class="disc">${Number(line.discount) > 0 ? `${line.discount}%` : '—'}</td>
            <td class="num">${money(lineUnitNetPrice(line, inv.kind))}</td>
            <td class="num lt">${money(lineTotal(line, inv.kind))}</td>
        </tr>`)
        .join('');
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(inv.number)}</title>
<style>
@page { size: A4; margin: 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif; color: #0b1a33; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.topstrip { height: 8px; background: #ffd43b; }
.band { background: linear-gradient(120deg, #0d2c72 0%, #14459f 55%, #1a57b8 100%); color: #ffffff; padding: 18px 20px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.band-title b { display: block; font-size: 26px; font-weight: 800; letter-spacing: 0; }
.band-title span { display: block; margin-top: 4px; font-size: 12.5px; color: #c3d6ff; direction: ltr; text-align: right; }
.band-shop { text-align: center; }
.band-shop b { display: block; font-size: 19px; font-weight: 800; }
.band-shop span { display: block; margin-top: 4px; font-size: 11.5px; color: #c3d6ff; }
.band-logo { height: 58px; background: #ffffff; border-radius: 12px; padding: 5px 7px; }
.cards { display: table; width: 100%; border-collapse: separate; border-spacing: 14px 0; margin-top: 18px; }
.card { display: table-cell; width: 50%; vertical-align: top; border: 1px solid #d7e0ef; border-radius: 14px; padding: 14px 16px; background: #ffffff; }
.card h3 { margin: 0 0 10px; font-size: 13.5px; font-weight: 800; color: #123f9c; }
.row { display: flex; justify-content: space-between; gap: 10px; padding: 5px 0; font-size: 12px; }
.row span { color: #7d8aa3; }
.row b { color: #0b1a33; font-weight: 700; }
.pill { display: inline-block; background: #123f9c; color: #ffffff; border-radius: 999px; padding: 3px 12px; font-size: 11px; font-weight: 700; }
table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 11.5px; }
thead th { background: #eaf1fb; color: #123f9c; font-weight: 700; padding: 9px 7px; text-align: right; border-bottom: 1px solid #d7e0ef; white-space: nowrap; }
tbody td { padding: 9px 7px; border-bottom: 1px solid #eef2f9; }
tbody tr:nth-child(even) td { background: #fafcff; }
td.name { font-weight: 600; }
td.code { color: #4a5872; direction: ltr; text-align: right; }
td.lt { font-weight: 700; color: #0b1a33; }
td.disc, th.disc, td.num, th.num { text-align: center; }
td small.code { font-size: 9px; color: #7d8aa3; }
td.name .sect { font-size: 9px; font-weight: 600; color: #555f70; margin-top: 2px; }
.totals { width: 48%; margin: 12px auto 0 0; border: 1px solid #d7e0ef; border-radius: 14px; overflow: hidden; }
.t-row { display: flex; justify-content: space-between; gap: 10px; padding: 6px 11px; font-size: 11.5px; color: #4a5872; border-bottom: 1px solid #eef2f9; }
.t-row b { color: #0b1a33; font-weight: 700; }
.t-net { background: #123f9c; border-bottom: 0; }
.t-net span, .t-net b { color: #ffffff; font-size: 13.5px; font-weight: 800; }
.t-due { background: #fff7d6; border-bottom: 0; }
.t-due span, .t-due b { color: #6b4e00; font-weight: 800; }
.notes { font-size: 11px; line-height: 1.9; color: #7d8aa3; padding: 0 0 0 18px; }
.foot { margin-top: 22px; border-top: 1px solid #d7e0ef; padding-top: 10px; font-size: 11.5px; color: #4a5872; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.foot .addr { width: 100%; text-align: center; color: #7d8aa3; font-size: 10.5px; margin-top: 4px; }
.acc-line { margin-top: 12px; font-size: 12px; color: #374151; }
.acc-line b { color: #123f9c; font-weight: 800; }
.acc-line i { font-style: normal; color: #6b7280; font-size: 11px; }
.noprint { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); }
.noprint button { font-family: inherit; font-size: 14px; font-weight: 700; border: 0; border-radius: 12px; padding: 12px 22px; background: #123f9c; color: #ffffff; box-shadow: 0 12px 26px rgba(11, 26, 51, 0.28); cursor: pointer; }
@media print { .noprint { display: none; } }
@media screen and (max-width: 640px) {
  .band { padding: 14px; }
  .band-title b { font-size: 20px; }
  .cards { display: block; border-spacing: 0; }
  .card { display: block; width: auto; margin-bottom: 10px; }
  .totals { width: auto; margin: 10px 0 0; }
  table { font-size: 10.5px; }
  thead th, tbody td { padding: 7px 4px; }
  td.other, th.other { display: none; }
}
</style></head><body>
<div class="topstrip"></div>
<div class="band">
  <div class="band-title"><b>${doc === 'purchase' ? 'فاتورة مشتريات' : 'فاتورة'}</b><span>${esc(inv.number)}</span></div>
  <div class="band-shop"><b>${SHOP.short}</b><span>للأدوات الكهربائية · ${SHOP.place}</span></div>
  <img class="band-logo" src="${esc(logoUrl)}" alt="">
</div>
<div class="cards">
  <div class="card">
    <h3>${doc === 'purchase' ? 'بيانات المورد' : 'بيانات العميل'}</h3>
    <div class="row"><span>الاسم</span><b>${esc(inv.customer)}</b></div>
    <div class="row"><span>التليفون</span><b dir="ltr">${esc(inv.phone || '—')}</b></div>
    <div class="row"><span>العنوان</span><b>${esc(inv.address || '—')}</b></div>
  </div>
  <div class="card">
    <h3>بيانات الفاتورة</h3>
    <div class="row"><span>رقم الفاتورة</span><b dir="ltr">${esc(inv.number)}</b></div>
    <div class="row"><span>التاريخ</span><b>${esc(inv.dateText)}</b></div>
    <div class="row"><span>${doc === 'purchase' ? 'نوع الحركة' : 'نوع البيع'}</span><b><span class="pill">${kindShort(inv.kind)}</span></b></div>
    ${doc === 'purchase' ? '' : `<div class="row"><span>المندوب</span><b>${esc(inv.rep || '—')}</b></div>`}
  </div>
</div>
<div class="acc-line">الحساب: <b>${esc(inv.customer)}</b>${inv.phone ? ` <i dir="ltr">${esc(inv.phone)}</i>` : ''}</div>
<table>
  <thead><tr><th>اسم الصنف</th><th class="num">الكمية</th><th class="num">${doc === 'purchase' ? 'السعر الفعلي' : 'السعر'}</th><th class="disc">خصم %</th><th class="num">سعر الوحدة بعد الخصم</th><th class="num">الإجمالي</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="totals">
    <div class="t-row"><span>قيمة الفاتورة</span><b dir="ltr">${money(inv.subtotal)} ج.م</b></div>
    <div class="t-row"><span>خصم مرتجع</span><b dir="ltr">${money(inv.discount)} ج.م</b></div>
    <div class="t-row t-net"><span>قيمة بعد الخصم</span><b dir="ltr">${money(inv.net)} ج.م</b></div>
    <div class="t-row"><span>الرصيد السابق</span><b dir="ltr">${money(Number(inv.prevBalance) || 0)} ج.م</b></div>
    <div class="t-row"><span>الرصيد السابق</span><b dir="ltr">${money(inv.net + (Number(inv.prevBalance) || 0))} ج.م</b></div>
    <div class="t-row"><span>المدفوع</span><b dir="ltr">${money(Number(inv.paid) || 0)} ج.م</b></div>
    <div class="t-row t-due"><span>الباقي</span><b dir="ltr">${money(inv.due)} ج.م</b></div>
</div>
<div class="foot">
  <span>${SHOP.name}</span>
  <span dir="ltr">${SHOP.phones}</span>
  <span class="addr">${SHOP.place}</span>
</div>
<div class="noprint"><button onclick="window.print()">اطبع / احفظ PDF</button></div>
<script>window.addEventListener('load', function () { setTimeout(function () { try { window.print(); } catch (e) {} }, 500); });</script>
</body></html>`;
};

export const printInvoice = (inv: SavedInvoice, doc: string = 'sale') => {
    const html = invoiceHtml(inv, doc);
    let url = '';
    try {
        url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    } catch (error) {
        url = '';
    }
    const win = window.open(url || 'about:blank', '_blank');
    if (!win) return false;
    if (!url) {
        try {
            win.document.open();
            win.document.write(html);
            win.document.close();
        } catch (error) {
            return false;
        }
    }
    return true;
};

export function CompactInvoiceRow({ name, amount, number, dateText, item, more, due, onOpen, actions }: {
    name: string;
    amount: number;
    number: string;
    dateText: string;
    item: string;
    more: number;
    due?: boolean;
    onOpen?: () => void;
    actions?: React.ReactNode;
}) {
    const short = /-(\d+)$/.test(number) ? number.replace(/^.*-(\d+)$/, '$1') : number;
    const body = (
        <>
            <span className="ds-row-top">
                <span className="ds-row-no" dir="ltr" title={number}>{short || '—'}</span>
                <b className="ds-row-name">{name || 'بدون اسم'}</b>
                <b className={`ds-row-amt${due ? ' is-due' : ''}`} dir="ltr">{`${money(amount)} ج.م`}</b>
            </span>
            <span className="ds-row-bot">
                <span className="ds-row-date">{dateText}</span>
                <span className="ds-row-items">{item}</span>
                {more > 0 ? <span className="ds-row-more">{`+${more}`}</span> : null}
            </span>
        </>
    );
    return (
        <div className="ds-row">
            {onOpen ? (
                <button type="button" className="ds-row-hit" onClick={onOpen}>{body}</button>
            ) : (
                <div className="ds-row-hit">{body}</div>
            )}
            {actions ? <span className="ds-row-acts">{actions}</span> : null}
        </div>
    );
}


export function InvoiceSheet({ invoice, onClose, doc = 'sale', onDelete }: { invoice: SavedInvoice; onClose: () => void; doc?: string; onDelete?: () => void }) {
    const [note, setNote] = useState('');
    const qtyText = (line: SavedLine) => `${lineUnitCount(line)}`;
    const unitText = (line: SavedLine) => line.unit || '—';
    return (
        <div className="ds-sheet-wrap" role="dialog" aria-modal="true">
            <div className="ds-doc">
                <div className="ds-doc-head">
                    <div className="ds-doc-brand">
                        <img className="ds-doc-logo" src={logo} alt="شعار العباسي للأدوات الكهربائية" />
                        <span className="ds-doc-brand-txt">
                            <b>{SHOP.name}</b>
                            <small>{SHOP.place}</small>
                        </span>
                    </div>
                    <div className="ds-doc-no">
                        <b dir="ltr">{invoice.number}</b>
                        <small>{invoice.dateText}</small>
                    </div>
                    <div className="ds-doc-tools">
                        <button
                            type="button"
                            className="ds-doc-btn"
                            aria-label="طباعة"
                            title="طباعة"
                            onClick={() => {
                                const opened = printInvoice(invoice, doc);
                                if (!opened) setNote('المتصفح منع فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة وجرب تاني.');
                            }}
                        >🖨</button>
                        {onDelete && (
                            <button type="button" className="ds-doc-btn is-del" aria-label="حذف الفاتورة" title="حذف الفاتورة" onClick={onDelete}>🗑</button>
                        )}
                        <button type="button" className="ds-doc-btn is-close" aria-label="قفل" title="قفل" onClick={onClose}>✕</button>
                    </div>
                </div>
                {doc === 'purchase' ? (
                    <PurchaseDoc invoice={invoice} />
                ) : (
                <>
                <div className="ds-doc-cards">
                    <div className="ds-doc-card">
                        <h4>{doc === 'purchase' ? 'بيانات المورد' : 'بيانات العميل'}</h4>
                        <div className="ds-doc-line">
                            <span><i>الاسم</i><b>{invoice.customer}</b></span>
                            <span><i>التليفون</i><b dir="ltr">{invoice.phone || '—'}</b></span>
                        </div>
                        <div className="ds-doc-line">
                            <span><i>العنوان</i><b>{invoice.address || '—'}</b></span>
                        </div>
                    </div>
                    <div className="ds-doc-card">
                        <h4>بيانات الفاتورة</h4>
                        <div className="ds-doc-line">
                            <span><i>الرقم</i><b dir="ltr">{invoice.number}</b></span>
                            <span><i>التاريخ</i><b>{invoice.dateText}</b></span>
                        </div>
                    </div>
                </div>
                <div className="ds-pur-acc">الحساب: <b>{invoice.customer}</b>{invoice.phone ? <i dir="ltr">{invoice.phone}</i> : null}</div>
                <table className="ds-doc-table">
                    <thead>
                        <tr>
                            <th className="c-name">اسم الصنف</th>
                            <th className="c-qty">الكمية</th>
                            <th className="c-price">{doc === 'purchase' ? 'السعر الفعلي' : 'السعر'}</th>
                            <th className="c-disc">خصم%</th>
                            <th className="c-net">بعد خصم</th>
                            <th className="c-sum">الإجمالي</th>
                        </tr>
                    </thead>
                    <tbody>
                        {invoice.lines.map((line, index) => (
                            <tr key={`${line.name}-${index}`}>
                                <td className="c-name">
                                    <b>{line.name}</b>
                                    {line.section && <small className="ds-doc-cat">{line.section}</small>}
                                    <small dir="ltr">{`${line.code || ''}${line.unit ? ` · ${line.unit}` : ''}` || '—'}</small>
                                </td>
                                <td className="c-qty">
                                    {qtyText(line)}
                                    {line.unitQty && Number(line.unitSize) > 1 ? <small>{`(${line.qty})`}</small> : null}
                                </td>
                                <td className="c-price" dir="ltr">{money(lineUnitNetPrice(line, invoice.kind))}</td>
                                <td className="c-disc" dir="ltr">{Number(line.discount) > 0 ? `${line.discount}%` : '—'}</td>
                                <td className="c-net" dir="ltr">{money(lineUnitNetPrice(line, invoice.kind))}</td>
                                <td className="c-sum" dir="ltr">{money(lineTotal(line, invoice.kind))}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="ds-doc-totals">
                    <div className="ds-doc-trow"><span>قيمة الفاتورة</span><b dir="ltr">{money(invoice.subtotal)} ج.م</b></div>
                    <div className="ds-doc-trow"><span>خصم مرتجع</span><b dir="ltr">{money(invoice.discount)} ج.م</b></div>
                    <div className="ds-doc-trow is-net"><span>قيمة بعد الخصم</span><b dir="ltr">{money(invoice.net)} ج.م</b></div>
                    <div className="ds-doc-trow"><span>الرصيد السابق</span><b dir="ltr">{money(Number(invoice.prevBalance) || 0)} ج.م</b></div>
                    <div className="ds-doc-trow"><span>المدفوع</span><b dir="ltr">{money(Number(invoice.paid) || 0)} ج.م</b></div>
                    <div className="ds-doc-trow is-due"><span>الباقي</span><b dir="ltr">{money(invoice.due)} ج.م</b></div>
                </div>
                </>
                )}
                <div className="ds-doc-foot">
                    <span>{`شكراً لتعاملكم · ${SHOP.name}`}</span>
                    <span dir="ltr">{SHOP.phones}</span>
                </div>
                {note && <p className="ds-hint">{note}</p>}
            </div>
        </div>
    );
}

export const productParts = (product: Record<string, unknown> | undefined) => {
    const detail = String(product?.detail ?? '');
    const parts = detail.split('·').map((part) => part.trim()).filter(Boolean);
    const unit = parts.find((part) => /^(قطعة|وحدة|لفة|متر|كيلو|علبة|عدد|طن|كرتونة|كيس|زوج)$/.test(part)) ?? '';
    const code = parts.find((part) => part !== unit && /^[A-Za-z0-9][A-Za-z0-9\-\/.]*$/.test(part)) ?? '';
    const wholesaleMatch = /جملة\s*([\d.]+)/.exec(detail);
    const wholesale = wholesaleMatch ? wholesaleMatch[1] : '';
    const cost = costOf(detail);
    const retail = String(product?.price ?? '').replace(/[^\d.]/g, '');
    const packMatch = /الكرتونة\s*([\d.]+)/.exec(detail);
    const packFromProp = String((product as Record<string, unknown> | undefined)?.carton ?? '').replace(/[^\d.]/g, '');
    const catMatch = /تصنيف\s*([^·]+)/.exec(detail);
    return { code, unit, wholesale, retail, cost, pack: packMatch ? packMatch[1] : packFromProp, section: catMatch ? catMatch[1].trim() : '' };
};

export const customerParts = (row: Record<string, unknown> | undefined) => {
    const detail = String(row?.detail ?? '');
    const parts = detail.split('·').map((part) => part.trim()).filter(Boolean);
    const phonePart = parts.find((part) => part.replace(/[^\d]/g, '').length >= 9) ?? '';
    const repPart = parts.find((part) => part.includes('مندوب')) ?? '';
    const rep = repPart.replace(/مندوب\s*:?/, '').trim();
    const address = parts.filter((part) => part && part !== phonePart && part !== repPart).join('، ');
    return { phone: phonePart.replace(/[^\d+]/g, ''), address, rep };
};

// صف العميل في مجموعة العملاء: الاسم والنوع، والتليفون والمنطقة والمندوب
export const customerProps = (c: { name: string; type: string; phone: string; area: string; rep: string }) => ({
    title: c.name,
    badge: c.type === 'wholesale' ? 'جملة' : 'قطاعي',
    detail: [c.phone, c.area, c.rep ? `مندوب: ${c.rep}` : ''].filter(Boolean).join(' · '),
});

export const stockQty = (row: Record<string, unknown> | undefined) => {
    const match = /المتاح\s*(-?[\d.]+)/.exec(String(row?.detail ?? ''));
    return match ? Number(match[1]) : 0;
};

// نقل الصنف: بيغيّر جزء «تصنيف ...» بس في وصف الصنف، ويسيب الكود والوحدة والأسعار زي ما هي
export const detailWithSection = (detail: string, section: string) => {
    const parts = String(detail || '').split('·').map((part) => part.trim()).filter(Boolean);
    const clean = String(section || '').trim().replace(/·/g, ' ');
    const rest = parts.filter((part) => !/^تصنيف\s/.test(part));
    if (clean) rest.push(`تصنيف ${clean}`);
    return rest.join(' · ');
};

// فهرس المخزون: صف المخزون بيتحدد بالكود الأول، وبعدها بالاسم لو الاسم مش متكرر.
// الاسم لوحده مش مفتاح أمين: لو اتنين أصناف بنفس الاسم، كمية واحد كانت بتتحسب للاتنين.
export type StockIndex = {
    byCode: Map<string, Record<string, unknown>>;
    byName: Map<string, Record<string, unknown>>;
    nameCount: Map<string, number>;
    firstIdByName: Map<string, string>;
};

export const buildStockIndex = (products: Item[], stockRows: Item[]): StockIndex => {
    const byCode = new Map<string, Record<string, unknown>>();
    const byName = new Map<string, Record<string, unknown>>();
    const nameCount = new Map<string, number>();
    const firstIdByName = new Map<string, string>();
    for (const item of products) {
        const key = norm(String(item.title ?? ''));
        nameCount.set(key, (nameCount.get(key) || 0) + 1);
        const id = String(item.id ?? '');
        const seen = firstIdByName.get(key);
        if (seen === undefined || id < seen) firstIdByName.set(key, id);
    }
    for (const item of stockRows) {
        const code = String(item.detail ?? '').split('·')[0].trim();
        if (code && !byCode.has(code)) byCode.set(code, item);
        const key = norm(String(item.title ?? ''));
        if (!byName.has(key)) byName.set(key, item);
    }
    return { byCode, byName, nameCount, firstIdByName };
};

export const stockRowFor = (index: StockIndex, row: { id?: string; code?: string; title?: string }) => {
    const code = String(row.code ?? '').trim();
    if (code) {
        const hit = index.byCode.get(code);
        if (hit) return hit;
    }
    const key = norm(String(row.title ?? ''));
    if ((index.nameCount.get(key) || 0) > 1 && index.firstIdByName.get(key) !== String(row.id ?? '')) return undefined;
    return index.byName.get(key);
};

// سطور مخزون فيها كمية ومفيش لها صنف في القايمة — الكمية دي بتقع من الجرد وقيمة المخزون
// الوصل بين السطر والصنف زي باقي الشاشات: بالكود الأول، وبعدها بالاسم
export type OrphanStockRow = { id: string; title: string; code: string; qty: number; min: string; wholesale: string; retail: string; cost: string; detail: string };

export const orphanStockRows = (products: Item[], stockRows: Item[], hidden?: Set<string>): OrphanStockRow[] => {
    const codes = new Set<string>();
    const names = new Set<string>();
    for (const item of products) {
        const row = parseProduct(item);
        if (row.code) codes.add(row.code);
        names.add(norm(row.title));
    }
    const seen = new Set<string>();
    const out: OrphanStockRow[] = [];
    for (const row of stockRows) {
        const title = String(row.title ?? '');
        const key = norm(title);
        if (!title || seen.has(key)) continue;
        // سطر مخزون تابع لصنف اتحذف: مش مشكلة بيانات، بيتجاهل
        if (hidden && hidden.has(key)) continue;
        const detail = String(row.detail ?? '');
        const head = detail.split('·')[0].trim();
        const code = /^[A-Za-z0-9][A-Za-z0-9\-\/.]*$/.test(head) ? head : '';
        if ((code && codes.has(code)) || names.has(key)) continue;
        const qty = stockQty(row);
        if (!(qty > 0)) continue;
        seen.add(key);
        out.push({
            id: String(row.id ?? ''),
            title,
            code,
            qty,
            min: (/الحد الأدنى\s*(-?[\d.]+)/.exec(detail) || [])[1] || '',
            wholesale: (/جملة\s*([\d.]+)/.exec(detail) || [])[1] || '',
            retail: (/(?:قطاعي|سعر)\s*([\d.]+)/.exec(detail) || [])[1] || '',
            cost: costOf(detail),
            detail,
        });
    }
    out.sort((a, b) => b.qty - a.qty);
    return out;
};

// الصنف متوفر لو كميته أكبر من صفر، أو مفيش له صف مخزون وهو معلّم «متوفر» بنفسه
export const productAvailable = (row: { available?: string }, stockRow: Record<string, unknown> | undefined, qty: number) =>
    qty > 0 || (!stockRow && String(row.available ?? '') === 'yes');

// عدد القطع اللي بتتحسب في الجرد: سطور المخزون اللي ليها صنف موجود في القايمة بس.
// سطر صنف اتحذف مايفضلش محسوب في العدد.
export const stockPiecesFor = (index: StockIndex, products: Item[], stockRows: Item[]) => {
    const used = new Set<string>();
    for (const item of products) {
        const hit = stockRowFor(index, parseProduct(item));
        const id = String(hit?.id ?? '');
        if (id) used.add(id);
    }
    return stockRows.reduce((sum, row) => (used.has(String(row.id ?? '')) ? sum + stockQty(row) : sum), 0);
};

export const stockDetailWith = (row: Record<string, unknown> | undefined, code: string, value: number) => {
    const detail = String(row?.detail ?? '');
    if (/المتاح\s*-?[\d.]+/.test(detail)) return detail.replace(/المتاح\s*-?[\d.]+/, `المتاح ${value}`);
    return [code, `المتاح ${value}`, 'الحد الأدنى 0'].filter(Boolean).join(' · ');
};

export const deductStock = (lines: Array<{ name: string; qty: number; code: string }>, stockRows: Item[]) => {
    const notes: string[] = [];
    try {
        const edits = invoiceEditsFor('stock');
        if (!edits) throw new Error('no live edits api');
        lines.forEach((line) => {
            const row = stockRows.find((item) => norm(String(item.title ?? '')) === norm(line.name));
            if (!row) {
                edits.add({ title: line.name, detail: stockDetailWith(undefined, line.code, 0) });
                notes.push(`${line.name}: ماكانش في المخزون، عملتله سطر بالمتاح 0`);
                return;
            }
            const available = stockQty(row);
            const left = Math.max(0, available - line.qty);
            edits.update(String(row.id), { detail: stockDetailWith(row, line.code, left) });
            notes.push(line.qty > available
                ? `${line.name}: المتاح كان ${available} والكمية ${line.qty}، المخزون اتصفّر`
                : `${line.name}: باقي ${left}`);
        });
    } catch (error) {
        notes.push(`المخزون ما اتخصمش (${String(error)})`);
    }
    return notes;
};

// رجوع الكمية للمخزون بعد حذف فاتورة بيع: كل سطر بيرجع بنفس الكمية اللي اتخصمت منه

export const returnStock = (lines: Array<{ name: string; qty: number; code: string }>, stockRows: Item[]) => {
    const notes: string[] = [];
    try {
        const edits = invoiceEditsFor('stock');
        if (!edits) throw new Error('no live edits api');
        lines.forEach((line) => {
            const name = String(line.name ?? '').trim();
            if (!name || !(line.qty > 0)) return;
            const row = stockRows.find((item) => norm(String(item.title ?? '')) === norm(name));
            if (!row) {
                edits.add({ title: name, detail: stockDetailWith(undefined, line.code, line.qty) });
                notes.push(`${name}: ماكانش في المخزون، عملتله سطر بالمتاح ${line.qty}`);
                return;
            }
            const total = stockQty(row) + line.qty;
            edits.update(String(row.id), { detail: stockDetailWith(row, line.code, total) });
            notes.push(`${name}: المتاح بقى ${total}`);
        });
    } catch (error) {
        notes.push(`المخزون ما رجعش (${String(error)})`);
    }
    return notes;
};

// سحب الكمية من المخزون بعد حذف فاتورة مشتريات: عكس اللي الفاتورة زوّدته

export const takeStockOut = (lines: Array<{ name: string; qty: number; code: string }>, stockRows: Item[]) => {
    const notes: string[] = [];
    try {
        const edits = invoiceEditsFor('stock');
        if (!edits) throw new Error('no live edits api');
        lines.forEach((line) => {
            const name = String(line.name ?? '').trim();
            if (!name || !(line.qty > 0)) return;
            const row = stockRows.find((item) => norm(String(item.title ?? '')) === norm(name));
            if (!row) {
                notes.push(`${name}: مش في المخزون، مفيش كمية تتشال`);
                return;
            }
            const available = stockQty(row);
            const left = Math.max(0, available - line.qty);
            edits.update(String(row.id), { detail: stockDetailWith(row, line.code, left) });
            notes.push(line.qty > available
                ? `${name}: المتاح كان ${available} والكمية ${line.qty}، المخزون اتصفّر`
                : `${name}: باقي ${left}`);
        });
    } catch (error) {
        notes.push(`المخزون ما اتخصمش (${String(error)})`);
    }
    return notes;
};


// ربح الفواتير المباعة: سعر الجملة وسعر القطاعي والسعر اللي اتباع بيه فعلاً، كلهم مقابل سعر الشراء
export type ProductCost = { cost: number; ws: number; rt: number };

export const productCostLookup = (products: Item[]) => {
    const byCode = new Map<string, ProductCost>();
    const byName = new Map<string, ProductCost>();
    for (const item of products) {
        const row = parseProduct(item);
        const entry: ProductCost = { cost: num(row.cost), ws: num(row.wholesale), rt: num(row.retail) };
        if (row.code) byCode.set(norm(row.code), entry);
        byName.set(norm(row.title || ''), entry);
    }
    return (name: string, code: string): ProductCost | undefined => (code ? byCode.get(norm(code)) : undefined) ?? byName.get(norm(name));
};

export type LineProfit = { pieces: number; cost: number; ws: number; rt: number; actual: number; wsProfit: number; rtProfit: number; actualProfit: number; wsBase: number; rtBase: number; actualBase: number; hasCost: boolean };

export const soldLineProfit = (line: SavedLine, kind: string, find: (name: string, code: string) => ProductCost | undefined): LineProfit => {
    const name = String(line.name || '').trim();
    const pieces = Number(line.qty) || lineUnitCount(line);
    const actualBase = lineTotal(line, kind);
    const hit = name ? find(name, String(line.code || '')) : undefined;
    const cost = hit ? hit.cost : 0;
    // سعر الجملة وسعر القطاعي من الصنف نفسه في القايمة، واللي اتباع بيه فعلاً من سطر الفاتورة
    const ws = hit && hit.ws > 0 ? hit.ws : (Number(line.wholesale) || 0);
    const rt = hit && hit.rt > 0 ? hit.rt : (Number(line.retail) || 0);
    const actual = pieces > 0 ? actualBase / pieces : 0;
    const priced = cost > 0 && pieces > 0 && actualBase > 0;
    return {
        pieces,
        cost,
        ws,
        rt,
        actual,
        hasCost: priced,
        wsProfit: priced && ws > 0 ? (ws - cost) * pieces : 0,
        rtProfit: priced && rt > 0 ? (rt - cost) * pieces : 0,
        actualProfit: priced ? (actual - cost) * pieces : 0,
        wsBase: ws > 0 ? ws * pieces : 0,
        rtBase: rt > 0 ? rt * pieces : 0,
        actualBase,
    };
};

export const purchaseInvoices = (items: Item[]) => items.map((item, index) => parseInvoice(item, index)).filter((inv) => inv.direction === 'purchase');

export const supplierPayments = (items: Item[]) => items.map(parsePayment).filter((pay) => pay.direction === 'purchase');

export const purchasesFor = (list: SavedInvoice[], supplier: string) => {
    const key = norm(supplier);
    return list
        .filter((inv) => inv.direction === 'purchase' && norm(inv.supplier || inv.customer || '') === key)
        .sort((a, b) => (invStamp(a) < invStamp(b) ? -1 : 1));
};

export const supplierLedger = (purchases: SavedInvoice[], payments: Payment[], supplier: string) => {
    const mine = purchasesFor(purchases, supplier);
    const key = norm(supplier);
    const pays = payments.filter((pay) => pay.direction === 'purchase' && norm(pay.supplier || pay.customer || '') === key);
    const last = mine.length > 0 ? mine[mine.length - 1] : undefined;
    const paidAfter = last ? pays.filter((pay) => pay.after === invRef(last)).reduce((sum, pay) => sum + pay.amount, 0) : 0;
    const total = Math.round(mine.reduce((sum, inv) => sum + (Number(inv.net) || 0), 0) * 100) / 100;
    const balance = last ? Math.max(0, Math.round(((Number(last.due) || 0) - paidAfter) * 100) / 100) : 0;
    const paidTotal = Math.round(pays.reduce((sum, pay) => sum + pay.amount, 0) * 100) / 100;
    const lastPay = pays.slice().sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1)).pop();
    return { count: mine.length, total, balance, paidTotal, last, lastPay, mine, known: mine.length > 0 || pays.length > 0 };
};

export const stockIssueFor = (stockRows: Item[], line: { name: string; qty: number }) => {
    const row = stockRows.find((item) => norm(String(item.title ?? '')) === norm(line.name));
    if (!row) return '';
    const available = stockQty(row);
    if (line.qty <= available) return '';
    return `${line.name}: المتاح ${available} بس وإنت كاتب ${line.qty}`;
};

export const shownName = (name: string) => {
    const clean = name.trim();
    if (!clean) return clean;
    if (clean.indexOf('/') !== -1) return clean;
    return `أ/ ${clean}`;
};

export function CustomerPicker({ id, customers, value, onPick, emptyLabel, noun = 'عميل' }: { id: string; customers: Item[]; value: string; onPick: (name: string) => void; emptyLabel: string; noun?: string }) {
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(false);
    const [manual, setManual] = useState('');
    const nq = norm(q);
    const list = customers.filter((row) => !nq || norm(`${String(row.title ?? '')} ${String(row.detail ?? '')} ${String(row.badge ?? '')}`).indexOf(nq) !== -1);
    const choose = (name: string) => { onPick(name); setQ(''); setOpen(false); };
    return (
        <div className="ds-cpick" id={id}>
            <button type="button" className={`ds-cpick-btn${open ? ' is-open' : ''}`} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                <span className="ds-cpick-arrow">▾</span>
                <span className="ds-cpick-text">{value ? (noun === 'عميل' ? shownName(value) : value) : emptyLabel}</span>
            </button>
            {open && (
            <div className="ds-cpick-panel">
                <input className="ds-input ds-cpick-search" value={q} onChange={(event) => setQ(asText(event))} placeholder={`ابحث باسم ${noun} أو التليفون`} />
                <div className="ds-cpick-list">
                    <button type="button" className={`ds-cpick-item${value === '' ? ' is-on' : ''}`} onClick={() => choose('')}><b>{emptyLabel}</b></button>
                    {list.map((row, index) => (
                        <button type="button" className={`ds-cpick-item${String(row.title ?? '') === value ? ' is-on' : ''}`} key={String(row.id ?? index)} onClick={() => choose(String(row.title ?? ''))}>
                            <b>{noun === 'عميل' ? shownName(String(row.title ?? '')) : String(row.title ?? '')}</b>
                            {row.badge ? <small>{String(row.badge)}</small> : null}
                        </button>
                    ))}
                    {list.length === 0 && <span className="ds-cpick-none">{`مفيش ${noun} بالاسم ده.`}</span>}
                </div>
                <div className="ds-cpick-new">
                    <input className="ds-input" value={manual} onChange={(event) => setManual(asText(event))} placeholder={`أو اكتب اسم ${noun} جديد`} />
                    <button type="button" className="ds-cpick-newbtn" disabled={!manual.trim()} onClick={() => { const name = manual.trim(); if (!name) return; setManual(''); choose(name); }}>استخدمه</button>
                </div>
            </div>
            )}
        </div>
    );
}

export const squashText = (value: string) => norm(value).replace(/\s+/g, '').replace(/(.)\1+/g, '$1');

export const isPianoSection = (section?: string) => norm(String(section ?? '')).indexOf(norm('بيانو')) !== -1;

// لافتة «بيانو» جنب اسم الصنف — عرض بس، مش بتغيّر الاسم ولا أي بيانات مخزنة
export function PianoTag({ section }: { section?: string }) {
    if (!isPianoSection(section)) return null;
    return <span className="ds-piano-tag">بيانو</span>;
}

export function ProductPicker({ id, products, value, onPick, emptyLabel, section, showQty }: { id: string; products: Item[]; value: string; onPick: (name: string) => void; emptyLabel: string; section?: string | string[]; showQty?: boolean }) {
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(false);
    const [allSections, setAllSections] = useState(false);
    const secs = (Array.isArray(section) ? section : [section ?? '']).map((entry) => String(entry).trim()).filter(Boolean);
    const sec = secs.join(' · ');
    const inSec = (category: string) => secs.some((entry) => norm(entry) === norm(category));
    const scoped = secs.length > 0 && !allSections;
    const inputRef = React.useRef<HTMLInputElement | null>(null);
    const qn = norm(q);
    const tokens = qn.split(' ').filter(Boolean);
    // كمية المخزون جنب اسم الصنف (بنفس حساب المخزون الموحّد)
    const stockRows = useLiveItems('stock');
    const stockIndex = React.useMemo(() => buildStockIndex(products, stockRows), [products, stockRows]);
    const rows = products.map((row) => {
        const parts = parseProduct(row);
        const title = String(row.title ?? '');
        return {
            row,
            title,
            code: parts.code,
            category: parts.category,
            qty: stockQty(stockRowFor(stockIndex, parts)),
            flat: squashText(`${title} ${parts.code}`),
            spaced: `${norm(title)} ${norm(parts.code)}`,
        };
    });
    const inScope = scoped ? rows.filter((entry) => inSec(entry.category)) : rows;
    const pick = (entry: { title: string; code: string; category: string }) => tokens.length === 0 || tokens.every((token) => {
            if (entry.spaced.indexOf(token) !== -1) return true;
            const squashed = squashText(token);
            return squashed.length >= 2 && entry.flat.indexOf(squashed) !== -1;
        });
    const elsewhere = scoped && tokens.length > 0 ? rows.filter((entry) => !inSec(entry.category) && pick(entry)) : [];
    const matched = tokens.length === 0
        ? inScope
        : inScope.filter((entry) => tokens.every((token) => {
            if (entry.spaced.indexOf(token) !== -1) return true;
            const squashed = squashText(token);
            return squashed.length >= 2 && entry.flat.indexOf(squashed) !== -1;
        }));
    const rankOf = (entry: { title: string; code: string }) => {
        const name = norm(entry.title);
        if (name.indexOf(qn) === 0) return 0;
        if (name.indexOf(qn) !== -1) return 1;
        if (norm(entry.code).indexOf(qn) === 0) return 2;
        return 3;
    };
    const sorted = tokens.length === 0 ? matched : matched.slice().sort((a, b) => rankOf(a) - rankOf(b));
    // لو النطاق فيه أكتر من قسم (زي مورد عنده قسمين): بنعرض من كل قسم نصيب، مش قسم واحد بس
    const shown = (() => {
        if (tokens.length > 0 || !scoped || secs.length < 2) return sorted.slice(0, 60);
        const buckets = new Map<string, typeof sorted>();
        for (const entry of sorted) {
            const key = String(entry.category ?? '');
            const list = buckets.get(key) || [];
            list.push(entry);
            buckets.set(key, list);
        }
        if (buckets.size < 2) return sorted.slice(0, 60);
        const per = Math.max(6, Math.floor(60 / buckets.size));
        const out: typeof sorted = [];
        for (const list of buckets.values()) out.push(...list.slice(0, per));
        return out.slice(0, 60);
    })();
    React.useLayoutEffect(() => {
        if (!open) return;
        const node = inputRef.current;
        if (node) node.focus({ preventScroll: true });
    }, [open]);
    const choose = (name: string) => { onPick(name); setQ(''); setOpen(false); };
    return (
        <div className={`ds-cpick ds-ppick${open ? ' is-open' : ''}`} id={id}>
            <button type="button" className={`ds-cpick-btn${open ? ' is-open' : ''}`} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                <span className="ds-cpick-arrow">▾</span>
                <span className="ds-cpick-text">{value || emptyLabel}</span>
            </button>
            {open && (
                <div className="ds-cpick-panel">
                    <input ref={inputRef} className="ds-input ds-cpick-search" value={q} onChange={(event) => setQ(asText(event))} placeholder="ابحث باسم الصنف أو الكود" autoFocus />
                    {sec && (
                        <div className="ds-scope-line is-panel">
                            <button type="button" className={`ds-scope-toggle${allSections ? ' is-on' : ''}`} onClick={() => setAllSections((v) => !v)}>
                                {allSections ? 'كل الأقسام ✓' : 'كل الأقسام'}
                            </button>
                            <span className="ds-scope-note">{allSections ? 'بتشوف كل الأقسام' : `بس أصناف قسم ${sec}`}</span>
                        </div>
                    )}
                    {elsewhere.length > 0 && !allSections && (
                        <div className="ds-scope-note is-wide">{`فيه ${elsewhere.length} صنف بالاسم ده في قسم تاني — دوس «كل الأقسام».`}</div>
                    )}
                    <div className="ds-ppick-count">{tokens.length === 0 ? `${inScope.length} صنف${scoped ? ` في قسم ${sec}` : ' في القايمة'}` : matched.length === 0 ? 'مفيش نتايج' : `${matched.length} نتيجة`}</div>
                    <div className="ds-cpick-list ds-ppick-list">
                        {shown.map((entry, index) => (
                            <button type="button" className={`ds-cpick-item${entry.title === value ? ' is-on' : ''}`} key={String(entry.row.id ?? index)} onClick={() => choose(entry.title)}>
                                <b className="ds-ppick-title">
                                    <span className="ds-ppick-name">{entry.title}</span>
                                    <PianoTag section={entry.category} />
                                    {showQty ? <span className="ds-pl-qty"><i className="ds-pl-qty-dot" aria-hidden="true" />{`${entry.qty}`}</span> : null}
                                </b>
                                <small>{[entry.category, entry.code].filter(Boolean).join(' · ')}</small>
                            </button>
                        ))}
                        {matched.length === 0 && <span className="ds-cpick-none">مفيش صنف بالاسم أو الكود ده. عدّل الكلمة وجرب تاني.</span>}
                        {matched.length > shown.length && <span className="ds-cpick-none">{`بيتعرض أول ${shown.length} من ${matched.length} — كمّل كتابة عشان توصل للباقي.`}</span>}
                    </div>
                </div>
            )}
        </div>
    );
}

export const dayLabelOf = (key: string) => {
    const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(key);
    if (!match) return key === 'غير محدد' ? 'بدون تاريخ' : key;
    return `${Number(match[3])} ${AR_MONTHS[Number(match[2]) - 1] ?? ''} ${match[1]}`.trim();
};

export const quarterKeyOfMonth = (monthKey: string) => {
    const [year, month] = monthKey.split('-');
    if (!year || year === '0000') return 'غير محدد';
    return `${year}-Q${Math.floor((Number(month) - 1) / 3) + 1}`;
};

export const quarterLabelOf = (key: string) => {
    const match = /^(\d{4})-Q([1-4])$/.exec(key);
    if (!match) return 'بدون تاريخ';
    const first = (Number(match[2]) - 1) * 3;
    return `${AR_MONTHS[first]} – ${AR_MONTHS[first + 2]} ${match[1]}`;
};

export const weekStartOf = (key: string) => {
    const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(key);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const offset = (date.getDay() + 1) % 7;
    date.setDate(date.getDate() - offset);
    return date;
};

export const weekKeyOf = (invoice: SavedInvoice) => {
    const start = weekStartOf(String(invoice.date ?? ''));
    if (!start) return 'غير محدد';
    return `${start.getFullYear()}/${String(start.getMonth() + 1).padStart(2, '0')}/${String(start.getDate()).padStart(2, '0')}`;
};

export const weekLabelOf = (key: string) => {
    const start = weekStartOf(key);
    if (!start) return 'بدون تاريخ';
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return `${start.getDate()} ${AR_MONTHS[start.getMonth()]} – ${end.getDate()} ${AR_MONTHS[end.getMonth()]}`;
};

export const setAppIcons = (doc: Document) => {
    const put = (rel: string, href: string, sizes?: string) => {
        doc.querySelectorAll(`link[rel="${rel}"]`).forEach((el) => el.parentNode && el.parentNode.removeChild(el));
        const link = doc.createElement('link');
        link.rel = rel;
        link.href = href;
        if (sizes) link.setAttribute('sizes', sizes);
        doc.head.appendChild(link);
    };
    put('icon', icon32, '32x32');
    put('icon', icon192, '192x192');
    put('apple-touch-icon', icon180, '180x180');
};

export function GlobalSearch() {
    const products = useLiveItems('products');
    const customers = useLiveItems('customers');
    const invoices = useLiveItems('invoices');
    const [query, setQuery] = useState('');
    const q = norm(query);
    const groups = q
        ? [
              { key: 'products', label: 'منتجات', to: '/products', icon: 'box', items: products.filter((item) => !softDeleted(item)).filter((item) => matchItem(item, q)) },
              { key: 'customers', label: 'عملاء', to: '/customers', icon: 'users', items: customers.filter((item) => matchItem(item, q)) },
              { key: 'invoices', label: 'فواتير', to: '/sales', icon: 'receipt', items: invoices.filter((item) => matchItem(item, q)) },
          ]
        : [];
    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    return (
        <div className="ds-goldbar">
            <img className="ds-goldbar-icon" src={icon192} alt="" />
            <div className="ds-gsearch">
                <input
                    className="ds-gsearch-input"
                    type="search"
                    dir="rtl"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="ابحث عن منتج أو عميل أو فاتورة"
                    aria-label="بحث في النظام"
                />
                {query && (
                    <button type="button" className="ds-gsearch-x" onClick={() => setQuery('')} aria-label="مسح">×</button>
                )}
            </div>
            {q && (
                <div className="ds-gsearch-panel" dir="rtl">
                    {total === 0 && <div className="ds-gsearch-empty">مفيش نتيجة بالكلمة دي. جرب جزء من الاسم.</div>}
                    {groups.filter((group) => group.items.length > 0).map((group) => (
                        <div key={group.key} className="ds-gsearch-group">
                            <div className="ds-gsearch-head">{group.label} <i>{group.items.length}</i></div>
                            {group.items.slice(0, 5).map((item, index) => (
                                <NavLink key={`${group.key}-${String(item.id ?? index)}`} to={group.to} className="ds-gsearch-row" onClick={() => setQuery('')}>
                                    <span className="ds-gsearch-ico"><Icon name={group.icon} size={16} /></span>
                                    <span className="ds-gsearch-txt">
                                        <b>{String(item.title ?? '')}</b>
                                        <small>{[item.badge, item.detail].map((part) => String(part ?? '')).filter(Boolean).join(' · ')}</small>
                                    </span>
                                    {group.key === 'products' && item.price ? <em>{String(item.price)}</em> : null}
                                </NavLink>
                            ))}
                            {group.items.length > 5 && <div className="ds-gsearch-more">و {group.items.length - 5} كمان، كمّل كتابة عشان تضيّق</div>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
