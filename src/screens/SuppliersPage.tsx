import { FileButton, NavLink } from '@app/files';
import React, { useState, useEffect } from 'react';

import { CAT_SEP, CAT_TREE, EmptyHint, Icon, InvoiceSheet, OPEN_SUPPLIER_KEY, ProductRows, SearchPanel, SectionCard, asText, invRef, invoiceEditsFor, matchItem, money, norm, parseProduct, parseSupplierRow, purchaseInvoices, purchasesFor, stockQty, supplierLedger, supplierNav, supplierPayments, todayParts, useLiveItems } from '../shared';

import type { ProductRow, SavedInvoice, SupplierRow } from '../shared';

export function SupplierForm({ initial, sections, onSave, onCancel }: {
    initial?: SupplierRow;
    sections: string[];
    onSave: (value: { name: string; phone: string; area: string; notes: string; cats: string[] }) => void;
    onCancel?: () => void;
}) {
    const [name, setName] = useState(initial?.name ?? '');
    const [phone, setPhone] = useState(initial?.phone ?? '');
    const [area, setArea] = useState(initial?.area ?? '');
    const [notes, setNotes] = useState(initial?.notes ?? '');
    const [cats, setCats] = useState<string[]>(initial?.cats ?? []);
    const [problem, setProblem] = useState('');
    const toggle = (entry: string) => setCats((prev) => (prev.indexOf(entry) >= 0 ? prev.filter((item) => item !== entry) : [...prev, entry]));
    const save = () => {
        if (!name.trim()) { setProblem('اكتب اسم المورد الأول.'); return; }
        onSave({ name: name.trim(), phone: phone.trim(), area: area.trim().replace(/·/g, ' '), notes: notes.trim().replace(/·/g, ' '), cats });
        if (!initial) { setName(''); setPhone(''); setArea(''); setNotes(''); setCats([]); }
        setProblem('');
    };
    return (
        <div className="ds-add-panel">
            <label className="ds-field">
                <span className="ds-field-label">اسم المورد</span>
                <input className="ds-input" value={name} onChange={(event) => { setName(event.target.value); setProblem(''); }} placeholder="اسم الشركة أو المورد" />
            </label>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">التليفون</span>
                    <input className="ds-input" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="01012345678" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">المنطقة</span>
                    <input className="ds-input" value={area} onChange={(event) => setArea(event.target.value)} placeholder="بلطيم" />
                </label>
            </div>
            <div className="ds-field">
                <span className="ds-field-label">الأقسام اللي بيوفرها</span>
                {sections.length === 0 && <span className="ds-sup-hint">لسه مفيش أقسام في المنتجات.</span>}
                {sections.length > 0 && (
                    <div className="ds-cat-pick">
                        {sections.map((entry) => (
                            <button type="button" key={entry} className={`ds-catchip${cats.indexOf(entry) >= 0 ? ' is-on' : ''}`} onClick={() => toggle(entry)}>{entry}</button>
                        ))}
                    </div>
                )}
            </div>
            <label className="ds-field">
                <span className="ds-field-label">ملاحظات</span>
                <input className="ds-input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="ميعاد التوريد، شروط الدفع، أي حاجة تحب تفتكرها" />
            </label>
            {problem && <p className="ds-problem" role="alert">{problem}</p>}
            <div className="ds-save-row">
                <FileButton onClick={save}>{initial ? 'احفظ التعديل' : 'أضف المورد'}</FileButton>
                {onCancel && <button type="button" className="ds-link-btn" onClick={onCancel}>إلغاء</button>}
            </div>
        </div>
    );
}

export const supplierProps = (row: { name: string; phone: string; area: string; notes: string; cats: string[] }) => ({
    title: row.name,
    detail: [row.phone, row.area, row.cats.length > 0 ? `أقسام: ${row.cats.join('، ')}` : '', row.notes].filter(Boolean).join(' · '),
    data: JSON.stringify({ phone: row.phone, area: row.area, notes: row.notes, cats: row.cats }),
});

export function SuppliersPage() {
    const live = useLiveItems('suppliers');
    const productItems = useLiveItems('products');
    const stockItems = useLiveItems('stock');
    const purchaseItems = useLiveItems('purchases');
    const paymentItems = useLiveItems('payments');
    const [added, setAdded] = useState<SupplierRow[]>([]);
    const [patches, setPatches] = useState<Record<string, SupplierRow>>({});
    const [removed, setRemoved] = useState<Record<string, true>>({});
    const [query, setQuery] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [selId, setSelId] = useState('');
    const [pendingSel, setPendingSel] = useState(() => {
        let name = supplierNav.pending;
        supplierNav.pending = '';
        if (!name) {
            try { name = window.sessionStorage.getItem(OPEN_SUPPLIER_KEY) || ''; window.sessionStorage.removeItem(OPEN_SUPPLIER_KEY); } catch (error) { name = ''; }
        }
        if (!name) {
            try {
                const raw = decodeURIComponent(String(window.location.hash || '') + String(window.location.search || ''));
                const match = /[#/?&]sup=([^&]+)/.exec(raw);
                if (match) name = match[1];
            } catch (error) { name = ''; }
        }
        return name;
    });
    const [editingId, setEditingId] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [note, setNote] = useState('');
    const [productQuery, setProductQuery] = useState('');
    const [payOpen, setPayOpen] = useState('');
    const [payAmount, setPayAmount] = useState('');
    const [openedInvoice, setOpenedInvoice] = useState<SavedInvoice | null>(null);

    const products = productItems.map(parseProduct);
    const liveRows = live.map(parseSupplierRow);
    const rows = [
        ...added.filter((row) => !liveRows.some((entry) => norm(entry.name) === norm(row.name) && entry.phone === row.phone)),
        ...liveRows,
    ].map((row) => patches[row.id] ?? row).filter((row) => !removed[row.id]);
    // الأقسام هنا من نفس مصدر أقسام المنتجات: شجرة الأقسام + أي قسم موجود على منتج
    const catItems = useLiveItems('categories');
    const sections = (() => {
        const tree: { name: string; subs: string[] }[] = CAT_TREE.map((main) => ({ name: main.name, subs: [...main.subs] }));
        catItems.forEach((entry) => {
            const name = String(entry.title ?? '').trim();
            const parent = String(entry.detail ?? '').trim();
            if (!name) return;
            if (!parent) {
                if (!tree.some((main) => norm(main.name) === norm(name))) tree.push({ name, subs: [] });
                return;
            }
            let main = tree.find((candidate) => candidate.name === parent);
            if (!main) { main = { name: parent, subs: [] }; tree.push(main); }
            if (!main.subs.some((sub) => norm(sub) === norm(name))) main.subs.push(name);
        });
        const leaves = tree.flatMap((main) => (main.subs.length ? main.subs.map((sub) => main.name + CAT_SEP + sub) : [main.name]));
        return [...leaves, ...products.map((row) => row.category).filter((name) => name && leaves.indexOf(name) === -1)]
            .filter((name, index, all) => all.indexOf(name) === index);
    })();
    const qtyOf = (row: ProductRow) => stockQty(stockItems.find((item) => norm(String(item.title ?? '')) === norm(row.title)));
    const productsOf = (row: SupplierRow) => (row.cats.length === 0 ? [] : products.filter((product) => row.cats.some((cat) => product.category === cat || product.category.indexOf(cat + CAT_SEP) === 0)));
    const statsOf = (row: SupplierRow) => {
        const mine = productsOf(row);
        const priced = mine.filter((product) => product.retail && product.wholesale).length;
        const partial = mine.filter((product) => (product.retail || product.wholesale) && !(product.retail && product.wholesale)).length;
        const available = mine.filter((product) => qtyOf(product) > 0).length;
        return { count: mine.length, priced, partial, noPrice: mine.length - priced - partial, available };
    };

    const purchases = purchaseInvoices(purchaseItems);
    const supPays = supplierPayments(paymentItems);
    const ledgerOf = (row: SupplierRow) => supplierLedger(purchases, supPays, row.name);
    const ledgers = rows.map((row) => ({ row, led: ledgerOf(row) }));
    const withAccount = ledgers.filter((entry) => entry.led.known);
    const totalBalance = Math.round(withAccount.reduce((sum, entry) => sum + entry.led.balance, 0) * 100) / 100;

    const saveSupplierPayment = (row: SupplierRow) => {
        const value = Math.round((Number(payAmount) || 0) * 100) / 100;
        if (!(value > 0)) { setNote('اكتب مبلغ السداد بالأرقام.'); return; }
        const led = ledgerOf(row);
        const { date, dateText } = todayParts();
        const pay = {
            id: '',
            customer: '',
            supplier: row.name,
            direction: 'purchase',
            amount: value,
            date,
            dateText,
            after: led.last ? invRef(led.last) : '',
            before: led.balance,
            balanceAfter: Math.max(0, Math.round((led.balance - value) * 100) / 100),
        };
        try {
            const edits = invoiceEditsFor('payments');
            if (!edits) throw new Error('no live edits api');
            edits.add({ title: `سداد للمورد — ${row.name}`, detail: `${dateText} · ${money(value)} ج.م`, price: String(value), data: JSON.stringify(pay) });
        } catch (error) {
            setNote(`مش قادر أسجل السداد: ${String(error)}`);
            return;
        }
        setPayAmount('');
        setPayOpen('');
        setNote(`اتسجل سداد ${money(value)} ج.م للمورد "${row.name}". الرصيد بقى ${money(pay.balanceAfter)} ج.م.`);
    };

    const addSupplier = (value: { name: string; phone: string; area: string; notes: string; cats: string[] }) => {
        let id = `sup-${Date.now()}`;
        const edits = invoiceEditsFor('suppliers');
        if (edits) {
            try { id = edits.add(supplierProps(value)) || id; } catch (error) { /* stays on screen */ }
        }
        setAdded((prev) => [{ id, ...value }, ...prev]);
        // المورد هو نفسه القسم: ضيف قسم بنفس الاسم لو مش موجود
        if (!sections.some((entry) => norm(entry) === norm(value.name))) {
            const catEdits = invoiceEditsFor('categories');
            if (catEdits) { try { catEdits.add({ title: value.name, detail: '' }); } catch (error) { /* stays on screen */ } }
        }
        setNote(`اتضاف "${value.name}" في الموردين، وبقى قسم في المنتجات.`);
    };

    const saveEdit = (row: SupplierRow, value: { name: string; phone: string; area: string; notes: string; cats: string[] }) => {
        const edits = invoiceEditsFor('suppliers');
        if (edits && !row.id.startsWith('sup-')) {
            try { edits.update(row.id, supplierProps(value)); } catch (error) { /* stays on screen */ }
        }
        setPatches((prev) => ({ ...prev, [row.id]: { id: row.id, ...value } }));
        setEditingId('');
        // لو الاسم اتغيّر: القسم بيتغيّر معاه، والأصناف اللي فيه بتتنقل للاسم الجديد
        if (norm(row.name) !== norm(value.name)) {
            const catRow = catItems.find((entry) => norm(String(entry.title ?? '')) === norm(row.name));
            const catEdits = invoiceEditsFor('categories');
            if (catEdits) {
                try {
                    if (catRow && !String(catRow.id).startsWith('cat-')) catEdits.update(String(catRow.id), { title: value.name, detail: String(catRow.detail ?? '') });
                    else catEdits.add({ title: value.name, detail: '' });
                } catch (error) { /* stays on screen */ }
            }
            const productEdits = invoiceEditsFor('products');
            let moved = 0;
            if (productEdits) {
                for (const item of productItems) {
                    const detail = String(item.detail ?? '');
                    if (norm(String(item.title ?? '')) === '') continue;
                    if (!detail.includes(`تصنيف ${row.name}`)) continue;
                    try {
                        productEdits.update(String(item.id), { detail: detail.split(`تصنيف ${row.name}`).join(`تصنيف ${value.name}`) });
                        moved += 1;
                    } catch (error) { /* stays on screen */ }
                }
            }
            setNote(`اتعدّل "${row.name}" لـ "${value.name}". القسم اتغيّر معاه${moved > 0 ? `، و${moved} صنف اتنقلوا للقسم الجديد` : ''}.`);
        } else {
            setNote(`اتعدّل "${value.name}".`);
        }
    };

    const deleteSupplier = (row: SupplierRow) => {
        const edits = invoiceEditsFor('suppliers');
        if (edits && !row.id.startsWith('sup-')) {
            try { edits.remove(row.id); } catch (error) { /* stays hidden on screen */ }
        }
        setRemoved((prev) => ({ ...prev, [row.id]: true }));
        setSelId('');
        setConfirming(false);
        setNote(`اتحذف المورد "${row.name}". أصنافه وأسعاره زي ما هي.`);
    };

    const q = norm(query);
    const shown = q ? rows.filter((row) => matchItem({ title: row.name, detail: `${row.phone} ${row.area} ${row.cats.join(' ')} ${row.notes}` }, q)) : rows;
    const sel = selId ? rows.find((row) => (row.id || row.name) === selId) : undefined;
    useEffect(() => {
        if (!pendingSel) return;
        const row = rows.find((entry) => entry.name === pendingSel || (entry.id || entry.name) === pendingSel);
        if (row) { setSelId(row.id || row.name); setPendingSel(''); }
    }, [pendingSel, rows]);

    return (
        <SectionCard title="الموردين" chip={q ? `${shown.length} من ${rows.length}` : `${rows.length} مورد`} lead="كل مورد بتليفونه ومنطقته، والأقسام اللي بيوفرها، وأصنافه وأسعاره ومخزونه من نفس بيانات المنتجات.">
            {!sel && (
                <SearchPanel label="ابحث في الموردين" placeholder="اسم المورد أو التليفون" value={query} onChange={setQuery} shown={shown.length} total={rows.length} variant="nav" />
            )}
            {!sel && (
                <div className="ds-sup-sum">
                    <span className="ds-sup-sum-item"><small>العدد</small><b>{`${rows.length} مورد`}</b></span>
                    <span className={`ds-sup-sum-item${totalBalance > 0 ? ' is-due' : ''}`}>
                        <small>إجمالي الرصيد</small>
                        <b dir="ltr">{withAccount.length > 0 ? `${money(totalBalance)} ج.م` : 'لسه مفيش أرصدة'}</b>
                    </span>
                </div>
            )}
            {!sel && (
                <button type="button" className="ds-add-btn" onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>
                    <Icon name={showForm ? 'check' : 'plus'} size={18} />
                    <span>{showForm ? 'اقفل الفورم' : 'أضف مورد جديد'}</span>
                </button>
            )}
            {!sel && showForm && <SupplierForm sections={sections} onSave={addSupplier} />}
            {note && <p className="ds-save-note ds-cust-note">{note}</p>}
            {rows.length === 0 && <EmptyHint text="لسه مفيش موردين. دوس أضف مورد جديد، واكتب اسمه وتليفونه، وحدد الأقسام اللي بيوفرها عشان أصنافه تظهر هنا." />}
            {rows.length > 0 && shown.length === 0 && <EmptyHint text="مفيش مورد بالكلمة دي. جرب اسم أو تليفون تاني." />}
            <div className="ds-cust-list">
                {!sel && shown.length > 0 && (
                    <div className="ds-cust-names">
                        {shown.map((row) => {
                            const led = ledgerOf(row);
                            return (
                                <button type="button" className="ds-sup-row" key={row.id || row.name} onClick={() => { setSelId(row.id || row.name); setNote(''); setEditingId(''); setConfirming(false); setProductQuery(''); setPayOpen(''); }}>
                                    <span className="ds-sup-row-top">
                                        <b>{row.name}</b>
                                        {led.balance > 0 && <em className="ds-sup-due-pill">{`رصيد مستحق ${money(led.balance)}`}</em>}
                                        <i aria-hidden="true">‹</i>
                                    </span>
                                    <span className="ds-sup-row-facts">
                                        <i><small>مشتريات</small><b dir="ltr">{led.count > 0 ? `${money(led.total)} ج.م` : 'لسه مفيش'}</b></i>
                                        <i><small>اخر سداد</small><b>{led.lastPay ? led.lastPay.dateText : 'لسه مفيش'}</b></i>
                                        <i><small>اخر فاتورة</small><b>{led.last ? led.last.dateText : 'لسه مفيش'}</b></i>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}
                {sel && (
                    <button type="button" className="ds-cust-back" aria-label="رجوع لقايمة الموردين" onClick={() => { setSelId(''); setNote(''); setEditingId(''); setConfirming(false); setProductQuery(''); }}>
                        <i className="ds-cust-back-arrow" aria-hidden="true">→</i>
                        <span>كل الموردين</span>
                    </button>
                )}
                {(sel ? [sel] : []).map((row) => {
                    const stats = statsOf(row);
                    const led = ledgerOf(row);
                    const myPurchases = purchasesFor(purchases, row.name);
                    const mine = productsOf(row);
                    const pq = norm(productQuery);
                    const mineShown = pq ? mine.filter((product) => matchItem({ title: product.title, detail: `${product.code} ${product.unit} ${product.category}`, price: product.retail }, pq)) : mine;
                    return (
                        <div className="ds-cust-card" key={row.id || row.name}>
                            <div className="ds-cust-top">
                                <b className="ds-cust-name">{row.name}</b>
                                {row.cats.length > 0 && <span className="ds-cust-badge is-ws">{`${row.cats.length} قسم`}</span>}
                            </div>
                            <div className="ds-cust-fields">
                                <span className="ds-cust-field"><small>التليفون</small><b dir="ltr">{row.phone || '—'}</b></span>
                                <span className="ds-cust-field"><small>المنطقة</small><b>{row.area || '—'}</b></span>
                            </div>
                            {row.notes && <p className="ds-sup-notes">{row.notes}</p>}
                            <div className="ds-cust-stats">
                                <span className="ds-cust-stat"><small>أصنافه</small><b>{`${stats.count} صنف`}</b></span>
                                <span className="ds-cust-stat"><small>بسعرين</small><b>{stats.priced}</b></span>
                                <span className={`ds-cust-stat${stats.noPrice > 0 ? ' is-owed' : ''}`}><small>من غير سعر</small><b>{stats.noPrice}</b></span>
                                <span className="ds-cust-stat"><small>متاح</small><b>{stats.available}</b></span>
                            </div>
                            <div className="ds-sup-money">
                                <b className="ds-cust-orders-title">حساب المورد</b>
                                <div className="ds-sup-money-grid">
                                    <span><small>مشتريات</small><b dir="ltr">{led.count > 0 ? `${money(led.total)} ج.م` : 'لسه مفيش مشتريات'}</b></span>
                                    <span><small>اخر فاتورة</small><b>{led.last ? led.last.dateText : 'لسه مفيش فاتورة'}</b></span>
                                    <span><small>اخر سداد</small><b>{led.lastPay ? led.lastPay.dateText : 'لسه مفيش سداد'}</b></span>
                                    <span className={led.balance > 0 ? 'is-due' : ''}>
                                        <small>الرصيد</small>
                                        <b dir="ltr">{led.balance > 0 ? `${money(led.balance)} ج.م` : (led.known ? 'مسدد' : 'لسه مفيش حساب')}</b>
                                    </span>
                                </div>
                                {led.balance > 0 && <p className="ds-sup-due-note">{`رصيد مستحق للمورد: ${money(led.balance)} ج.م`}</p>}
                                <div className="ds-sup-money-actions">
                                    <NavLink to="/purchases" className="ds-sup-buy">فاتورة مشتريات جديدة</NavLink>
                                    <button type="button" className={`ds-sup-pay${payOpen === row.id ? ' is-close' : ''}`} onClick={() => { setPayOpen(payOpen === row.id ? '' : row.id); setPayAmount(''); }}>{payOpen === row.id ? 'رجوع' : 'سجل سداد'}</button>
                                </div>
                                {payOpen === row.id && (
                                    <div className="ds-sup-payform">
                                        <label className="ds-field">
                                            <span className="ds-field-label">المبلغ اللي اتدفع للمورد (ج.م)</span>
                                            <input className="ds-input" inputMode="decimal" value={payAmount} onChange={(event) => setPayAmount(event.target.value.replace(/[^\d.]/g, ''))} placeholder="0" />
                                        </label>
                                        <div className="ds-save-row">
                                            <FileButton onClick={() => saveSupplierPayment(row)}>سجّل السداد</FileButton>
                                            <button type="button" className="ds-link-btn" onClick={() => { setPayOpen(''); setPayAmount(''); }}>إلغاء</button>
                                        </div>
                                    </div>
                                )}
                                {myPurchases.length > 0 && (
                                    <div className="ds-sup-pays">
                                        <b className="ds-cust-orders-title">{`فواتير المشتريات (${myPurchases.length})`}</b>
                                        {myPurchases.slice().reverse().map((inv) => (
                                            <button type="button" className="ds-sup-pay-line is-open" key={inv.id || inv.number} onClick={() => setOpenedInvoice(inv)}>
                                                <b dir="ltr">{inv.number}</b>
                                                <small>{inv.dateText}</small>
                                                <em dir="ltr">{`${money(inv.net)} ج.م`}</em>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="ds-sup-secs">
                                <b className="ds-cust-orders-title">الأقسام اللي بيوفرها</b>
                                {row.cats.length === 0 && <span className="ds-cust-orders-empty">مفيش أقسام مربوطة بالمورد ده لسه. اضغط تعديل واختار أقسامه.</span>}
                                {row.cats.map((cat) => (
                                    <span className="ds-sup-sec" key={cat}>
                                        {cat}
                                        <i>{`${products.filter((product) => product.category === cat || product.category.indexOf(cat + CAT_SEP) === 0).length} صنف`}</i>
                                    </span>
                                ))}
                            </div>
                            {mine.length > 0 && (
                                <div className="ds-sup-products">
                                    <b className="ds-cust-orders-title">{`أصناف المورد (${mine.length})`}</b>
                                    <input className="ds-input" value={productQuery} onChange={(event) => setProductQuery(asText(event))} placeholder="ابحث في أصناف المورد" />
                                    <span className="ds-sup-count">{pq ? `طلع ${mineShown.length} من ${mine.length}` : `بيعرض ${mine.length}`}</span>
                                    <ProductRows rows={mineShown} />
                                </div>
                            )}
                            <button type="button" className="ds-cust-edit" onClick={() => { setEditingId(editingId === row.id ? '' : row.id); setConfirming(false); }}>{editingId === row.id ? 'إلغاء التعديل' : 'تعديل'}</button>
                            {editingId === row.id && (
                                <SupplierForm key={row.id} initial={row} sections={sections} onSave={(value) => saveEdit(row, value)} onCancel={() => setEditingId('')} />
                            )}
                            {editingId !== row.id && !confirming && (
                                <button type="button" className="ds-danger-btn ds-sup-del" onClick={() => setConfirming(true)}>حذف المورد</button>
                            )}
                            {confirming && (
                                <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد حذف المورد">
                                    <div className="ds-confirm">
                                        <div className="ds-confirm-icon" aria-hidden="true">
                                            <Icon name="trash" size={26} />
                                        </div>
                                        <b className="ds-confirm-title">هتحذف المورد ده؟</b>
                                        <p className="ds-confirm-name">{row.name}</p>
                                        <p className="ds-confirm-note">هيتشال من قايمة الموردين بس. أصنافه وأسعاره ومخزونه مش هيتأثروا. مش هيرجع تاني.</p>
                                        <div className="ds-confirm-actions">
                                            <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setConfirming(false)}>إلغاء</button>
                                            <button type="button" className="ds-danger-solid" onClick={() => deleteSupplier(row)}>أيوه، احذفه</button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            {openedInvoice && <InvoiceSheet invoice={openedInvoice} doc="purchase" onClose={() => setOpenedInvoice(null)} />}
        </SectionCard>
    );
}

export default SuppliersPage;
