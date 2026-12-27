import React, { useState } from 'react';

import { AR_MONTHS, CompactInvoiceRow, CustomerPicker, DELETED_PAYMENTS, EmptyHint, Icon, InvoiceSheet, ProductSuggest, SALES_ORDER, SESSION_PAYMENTS, SearchPanel, asText, SectionCard, UNITS, lineTotal, lineUnitGrossPrice, allInvoices, allPayments, dayLabelOf, deductStock, dueLabel, forgetInvoice, invRef, invoiceEditsFor, invoiceKey, kindShort, lineUnitCount, money, monthKeyOf, monthLabelOf, norm, owedOf, parseInvoice, quarterKeyOfMonth, quarterLabelOf, rememberInvoice, returnStock, stockIssueFor, todayParts, useLiveItems, weekKeyOf, weekLabelOf } from '../shared';

import { removeRowsWhere } from '../store';

import type { Item, SavedInvoice } from '../shared';

export type QuickRow = { id: number; name: string; qty: string; price: string; unit: string; pack: string; qtyMode: 'unit' | 'pack' };

export function QuickSale({ onSaved }: { onSaved: () => void }) {
    const stockRows = useLiveItems('stock');
    const customers = useLiveItems('customers');
    const blankRow = (id: number): QuickRow => ({ id, name: '', qty: '1', price: '', unit: 'قطعة', pack: '', qtyMode: 'unit' });
    const [rows, setRows] = useState<QuickRow[]>([blankRow(1)]);
    const [nextId, setNextId] = useState(2);
    const [customer, setCustomer] = useState('');
    const [date, setDate] = useState(todayInput());
    const [note, setNote] = useState('');
    const [discount, setDiscount] = useState('');

    const change = (id: number, patch: Partial<QuickRow>) =>
        setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    const addRow = () => {
        setRows((current) => [...current, blankRow(nextId)]);
        setNextId(nextId + 1);
    };
    const removeRow = (id: number) => setRows((current) => (current.length === 1 ? current : current.filter((row) => row.id !== id)));
    const unitsQtyOf = (row: QuickRow) => (Number(row.qty) || 0) * (row.qtyMode === 'pack' && Number(row.pack) > 0 ? Number(row.pack) : 1);
    const totalOf = (row: QuickRow) => unitsQtyOf(row) * (Number(row.price) || 0);
    const filled = rows.filter((row) => row.name.trim() !== '');
    const total = filled.reduce((sum, row) => sum + totalOf(row), 0);
    // خصم على إجمالي الفاتورة (مبلغ بالجنيه) — مابيزيدش عن الإجمالي
    const discountRaw = Math.max(0, Number(String(discount).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(',', '.')) || 0);
    const discountValue = Math.min(discountRaw, Math.round(total * 100) / 100);
    const netTotal = Math.round((total - discountValue) * 100) / 100;
    const issues = filled.map((row) => (totalOf(row) > 0 ? stockIssueFor(stockRows, { name: row.name.trim(), qty: unitsQtyOf(row) }) : '')).filter(Boolean);

    const save = () => {
        if (filled.length === 0 || filled.some((row) => totalOf(row) <= 0)) {
            setNote('اكتب اسم الصنف والكمية والسعر الأول.');
            return;
        }
        if (issues.length > 0) {
            setNote(`مش هينفع تحفظ: ${issues.join(' · ')}. عدّل الكمية أو ظبّط المخزون الأول.`);
            return;
        }
        const when = parseInputDate(date);
        const saleId = `quick-${Date.now()}`;
        const lines = filled.map((row) => ({
            name: row.name.trim(),
            code: '',
            unit: row.unit,
            qty: unitsQtyOf(row),
            wholesale: Number(row.price) || 0,
            retail: Number(row.price) || 0,
            cartons: row.qtyMode === 'pack' && Number(row.pack) > 0 ? Number(row.qty) || 0 : undefined,
            packSize: row.qtyMode === 'pack' && Number(row.pack) > 0 ? Number(row.pack) : undefined,
        }));
        const sale: SavedInvoice = {
            id: saleId,
            saleId,
            number: '',
            date: when.date,
            dateText: when.dateText,
            customer: customer.trim() || 'عميل نقدي',
            phone: '',
            address: '',
            rep: '',
            payment: 'كاش',
            kind: 'retail',
            quick: true,
            lines,
            subtotal: total,
            discount: 0,
            saleDiscount: discountValue,
            net: netTotal,
            paid: netTotal,
            due: 0,
        };
        const first = sale.lines[0];
        const props: Item = {
            title: `بيع سريع — ${sale.customer}`,
            detail: `${sale.dateText} · بيع سريع · ${first.name} × ${first.qty}${sale.lines.length > 1 ? ` + ${sale.lines.length - 1} صنف` : ''}`,
            price: `${money(netTotal)} ج.م`,
            badge: 'بيع سريع',
            done: true,
            data: JSON.stringify(sale),
        };
        try {
            const edits = invoiceEditsFor('invoices');
            if (!edits) throw new Error('no live edits api');
            edits.add(props);
        } catch (error) {
            setNote(`مش قادر أحفظ البيع: ${String(error)}`);
            return;
        }
        const stockNotes = deductStock(sale.lines.map((line) => ({ name: line.name, qty: line.qty, code: '' })), stockRows);
        rememberInvoice(sale);
        setNote(`اتحفظ البيع: ${sale.lines.length > 1 ? `${sale.lines.length} أصناف` : `${first.name} × ${first.qty}`} = ${money(netTotal)} ج.م${discountValue > 0 ? ` (بعد خصم ${money(discountValue)} ج.م)` : ''}.${stockNotes.length ? ` المخزون: ${stockNotes.join(' · ')}.` : ''}`);
        setRows([blankRow(nextId)]);
        setNextId(nextId + 1);
        setCustomer('');
        setDiscount('');
        setDate(todayInput());
        onSaved();
    };

    return (
        <SectionCard title="بيع سريع" lead="بيع من غير فاتورة: الصنف والكمية والسعر وبس. بيتحسب في مبيعات الشهر، والمخزون ينقص لوحده.">
            {rows.map((row, index) => {
                const rowTotal = totalOf(row);
                const rowIssue = row.name.trim() && rowTotal > 0 ? stockIssueFor(stockRows, { name: row.name.trim(), qty: unitsQtyOf(row) }) : '';
                return (
                    <div className="ds-quick-row" key={row.id}>
                        <div className="ds-quick-row-top">
                            <b className="ds-quick-row-no">{`الصنف ${index + 1}`}</b>
                            {rows.length > 1 && (
                                <button type="button" className="ds-line-del" onClick={() => removeRow(row.id)}>امسح</button>
                            )}
                        </div>
                        <div className="ds-field">
                            <label className="ds-field-label" htmlFor={`ds-quick-name-${row.id}`}>الصنف أو الوصف</label>
                            <ProductSuggest
                                id={`ds-quick-name-${row.id}`}
                                value={row.name}
                                placeholder="اكتب اسم الصنف أو الكود، أو وصف حر"
                                onText={(text) => change(row.id, { name: text })}
                                onPick={(product) => {
                                    const buyer = customers.find((item) => norm(String(item.title ?? '')) === norm(customer));
                                    const wholesaleBuyer = String(buyer?.badge ?? '').includes('جملة');
                                    change(row.id, {
                                        name: product.title,
                                        pack: product.pack,
                                        qtyMode: 'unit',
                                        unit: UNITS.indexOf(product.unit) !== -1 ? product.unit : row.unit,
                                        price: (wholesaleBuyer ? product.wholesale : product.retail) || product.retail || product.wholesale,
                                    });
                                }}
                            />
                        </div>
                        <div className="ds-grid-2">
                            <div className="ds-field">
                                <span className="ds-field-label">الكمية</span>
                                <input className="ds-input" inputMode="decimal" value={row.qty} onChange={(event) => change(row.id, { qty: event.target.value })} />
                                {Number(row.pack) > 0 && (
                                    <div className="ds-qty-mode" role="group" aria-label="الكمية بالوحدة أو بالكرتونة">
                                        <button type="button" className={`ds-qty-chip${row.qtyMode === 'pack' ? '' : ' is-on'}`} onClick={() => change(row.id, { qtyMode: 'unit' })}>وحدة</button>
                                        <button type="button" className={`ds-qty-chip${row.qtyMode === 'pack' ? ' is-on' : ''}`} onClick={() => change(row.id, { qtyMode: 'pack' })}>{`كرتونة (${row.pack})`}</button>
                                    </div>
                                )}
                                {row.qtyMode === 'pack' && Number(row.pack) > 0 && (
                                    <span className="ds-pack-note">{`${Number(row.qty) || 0} كرتونة × ${row.pack} = ${unitsQtyOf(row)} وحدة`}</span>
                                )}
                            </div>
                            <label className="ds-field">
                                <span className="ds-field-label">السعر</span>
                                <input className="ds-input" inputMode="decimal" value={row.price} onChange={(event) => change(row.id, { price: event.target.value })} placeholder="0" />
                            </label>
                        </div>
                        <div className="ds-grid-2">
                            <label className="ds-field">
                                <span className="ds-field-label">الوحدة</span>
                                <select className="ds-select" value={row.unit} onChange={(event) => change(row.id, { unit: event.target.value })}>
                                    {UNITS.map((option) => (
                                        <option key={option} value={option}>{option}</option>
                                    ))}
                                </select>
                            </label>
                            <div className="ds-field">
                                <span className="ds-field-label">إجمالي الصنف</span>
                                <b className="ds-quick-row-total" dir="ltr">{`${money(rowTotal)} ج.م`}</b>
                            </div>
                        </div>
                        {rowIssue && <p className="ds-warn">{`⚠️ الكمية أكتر من المتاح — ${rowIssue}. عدّل الكمية قبل الحفظ.`}</p>}
                    </div>
                );
            })}
            <div className="ds-actions">
                <button type="button" className="ds-add-btn ds-add-line" onClick={addRow}><Icon name="plus" size={18} /><span>أضف صنف جديد</span></button>
            </div>
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">التاريخ</span>
                    <input type="date" className="ds-input" value={date} onChange={(event) => setDate(event.target.value)} />
                </label>
                <div className="ds-field">
                    <label className="ds-field-label" htmlFor="ds-quick-customer">العميل (اختياري)</label>
                    {customers.length > 0 ? (
                        <CustomerPicker id="ds-quick-customer" customers={customers} value={customer} onPick={setCustomer} emptyLabel="عميل نقدي" />
                    ) : (
                        <input className="ds-input" value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder="أو اكتب اسم العميل" />
                    )}
                </div>
            </div>
            <div className="ds-sum">
                <div className="ds-sum-row">
                    <span>{`الإجمالي${filled.length > 1 ? ` (${filled.length} أصناف)` : ''}`}</span>
                    <b dir="ltr">{money(total)} ج.م</b>
                </div>
                <div className="ds-quick-disc">
                    <label className="ds-field-label" htmlFor="ds-quick-discount">خصم على الفاتورة (ج.م)</label>
                    <input
                        id="ds-quick-discount"
                        className="ds-input"
                        inputMode="decimal"
                        dir="ltr"
                        value={discount}
                        onChange={(event) => setDiscount(asText(event))}
                        placeholder="0"
                    />
                </div>
                {discountValue > 0 && (
                    <div className="ds-sum-row">
                        <span>الخصم</span>
                        <b dir="ltr">{`− ${money(discountValue)} ج.م`}</b>
                    </div>
                )}
                <div className="ds-sum-row ds-sum-net">
                    <span>{discountValue > 0 ? 'الإجمالي بعد الخصم' : 'الإجمالي'}</span>
                    <b dir="ltr">{money(netTotal)} ج.م</b>
                </div>
            </div>
            {discountRaw > total && total > 0 && (
                <p className="ds-warn">{`الخصم أكبر من الإجمالي — بيتحسب بالإجمالي (${money(total)} ج.م) وبس.`}</p>
            )}
            {issues.length > 0 && <p className="ds-warn">{`⚠️ الكمية أكتر من المتاح — ${issues.join(' · ')}. عدّل الكمية قبل الحفظ.`}</p>}
            <div className="ds-save-row">
                <button type="button" className="ds-save-green" onClick={save}>احفظ البيع</button>
                <span className="ds-save-note">{note || 'بيتحسب في مبيعات الشهر، والمخزون ينقص لوحده.'}</span>
            </div>
        </SectionCard>
    );
}

export const parseInputDate = (value: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return todayParts();
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return { date: `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`, dateText: `${day} ${AR_MONTHS[month - 1]} ${year}`, year };
};

export const todayInput = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

// تعديل فاتورة محفوظة: المدفوع والخصم والكميات، والمخزون بيتحرك بالفرق بس
export function SaleEditSheet({ invoice, stockRows, onClose, onSaved }: { invoice: SavedInvoice; stockRows: Item[]; onClose: () => void; onSaved: (message: string) => void }) {
    const quick = !!invoice.quick;
    const unitSize = (line: SavedInvoice['lines'][number]) => (Number(line.unitSize) > 0 ? Number(line.unitSize) : 1);
    const [rows, setRows] = useState(() => invoice.lines.map((line, index) => ({
        key: `${index}-${String(line.name || '')}`,
        line,
        units: String(lineUnitCount(line)),
        price: String(lineUnitGrossPrice(line, invoice.kind)),
        removed: false,
    })));
    const [paid, setPaid] = useState(String(Number(invoice.paid) || 0));
    const [discount, setDiscount] = useState(String(quick ? Number(invoice.saleDiscount) || 0 : Number(invoice.discount) || 0));
    const [note, setNote] = useState('');
    const change = (key: string, patch: Record<string, unknown>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    const live = rows.filter((row) => !row.removed).map((row) => {
        const units = Math.max(0, Number(row.units) || 0);
        const gross = Math.max(0, Number(row.price) || 0);
        const line = { ...row.line, unitQty: units, qty: Math.round(units * unitSize(row.line) * 100) / 100, unitPrice: gross };
        return { row, line };
    });
    const subtotal = Math.round(live.reduce((sum, entry) => sum + lineTotal(entry.line, invoice.kind), 0) * 100) / 100;
    const discountValue = Math.min(Math.max(0, Number(discount) || 0), subtotal);
    const net = Math.round((subtotal - discountValue) * 100) / 100;
    const prev = Number(invoice.prevBalance) || 0;
    const paidValue = Math.min(Math.max(0, Number(paid) || 0), Math.round((prev + net) * 100) / 100);
    const due = Math.round((prev + net - paidValue) * 100) / 100;
    const save = () => {
        if (live.length === 0) { setNote('لازم يفضل صنف واحد على الأقل. لو عايز تلغي الفاتورة كلها امسحها من القائمة.'); return; }
        if (live.some((entry) => !(Number(entry.line.qty) > 0))) { setNote('الكمية لازم تكون أكبر من صفر.'); return; }
        const edits = invoiceEditsFor('invoices');
        if (!edits || !invoice.id) { setNote('مش قادر أحفظ التعديل دلوقتي. جرّب تاني بعد ما الصفحة تحمّل.'); return; }
        const deltas = new Map<string, { name: string; code: string; qty: number }>();
        const bump = (name: string, code: string, qty: number) => {
            const clean = String(name || '').trim();
            if (!clean || !qty) return;
            const key = norm(clean);
            const hit = deltas.get(key) || { name: clean, code: String(code || ''), qty: 0 };
            hit.qty = Math.round((hit.qty + qty) * 100) / 100;
            deltas.set(key, hit);
        };
        invoice.lines.forEach((line) => bump(line.name, line.code || '', -(Number(line.qty) || 0)));
        live.forEach((entry) => bump(entry.line.name, entry.line.code || '', Number(entry.line.qty) || 0));
        // الفرق بالسالب يعني اتباع أقل من الأول: الكمية الزيادة بترجع للمخزون، والموجب بيتخصم
        const back = [...deltas.values()].filter((entry) => entry.qty < 0).map((entry) => ({ ...entry, qty: -entry.qty }));
        const take = [...deltas.values()].filter((entry) => entry.qty > 0);
        const stockNotes = [...(back.length ? returnStock(back, stockRows) : []), ...(take.length ? deductStock(take, stockRows) : [])];
        const nextInvoice: SavedInvoice = {
            ...invoice,
            lines: live.map((entry) => entry.line),
            subtotal,
            net,
            paid: paidValue,
            due,
            ...(quick ? { saleDiscount: discountValue } : { discount: discountValue }),
        };
        const title = quick ? `بيع سريع — ${nextInvoice.customer}` : `${nextInvoice.number} — ${nextInvoice.customer}`;
        try {
            edits.update(String(invoice.id), {
                title,
                detail: `${invoice.dateText} · ${quick ? 'بيع سريع' : kindShort(invoice.kind)} · ${nextInvoice.lines.length} صنف`,
                price: `${money(net)} ج.م`,
                badge: quick ? 'بيع سريع' : kindShort(invoice.kind),
                data: JSON.stringify(nextInvoice),
            });
        } catch (error) {
            setNote(`مش قادر أحفظ التعديل: ${String(error)}`);
            return;
        }
        forgetInvoice(invoice);
        rememberInvoice(nextInvoice);
        onSaved(`اتحفظ تعديل ${quick ? 'البيعة' : `الفاتورة ${invoice.number}`}: الصافي ${money(net)} ج.م، المدفوع ${money(paidValue)} ج.م، الباقي ${money(due)} ج.م.${stockNotes.length ? ` المخزون: ${stockNotes.join(' · ')}.` : ''}`);
    };
    return (
        <div className="ds-sheet-wrap" role="dialog" aria-modal="true" aria-label="تعديل الفاتورة">
            <div className="ds-sheet ds-edit-sheet">
                <div className="ds-sheet-band">
                    <span className="ds-sheet-band-title">
                        <b>{quick ? 'تعديل البيعة السريعة' : `تعديل الفاتورة ${invoice.number}`}</b>
                        <span>{`${invoice.customer || 'عميل نقدي'} · ${invoice.dateText}`}</span>
                    </span>
                    <button type="button" className="ds-doc-btn" aria-label="إغلاق" title="إغلاق" onClick={onClose}>×</button>
                </div>
                <div className="ds-edit-lines">
                    {rows.map((row) => {
                        const size = unitSize(row.line);
                        return (
                            <div className={`ds-edit-line${row.removed ? ' is-removed' : ''}`} key={row.key}>
                                <div className="ds-edit-line-head">
                                    <b>{row.line.name || 'بدون اسم'}</b>
                                    <span>{size > 1 ? `${row.line.unit || 'وحدة'} = ${size} قطعة` : (row.line.unit || 'قطعة')}</span>
                                    {rows.length > 1 && (
                                        <button type="button" className="ds-link-btn ds-edit-remove" onClick={() => change(row.key, { removed: !row.removed })}>
                                            {row.removed ? 'رجّع السطر' : 'امسح السطر'}
                                        </button>
                                    )}
                                </div>
                                <div className="ds-grid-2">
                                    <label className="ds-field">
                                        <span className="ds-field-label">الكمية</span>
                                        <input className="ds-input" inputMode="decimal" dir="ltr" value={row.units} disabled={row.removed} onChange={(event) => change(row.key, { units: asText(event) })} />
                                    </label>
                                    <label className="ds-field">
                                        <span className="ds-field-label">السعر للوحدة</span>
                                        <input className="ds-input" inputMode="decimal" dir="ltr" value={row.price} disabled={row.removed} onChange={(event) => change(row.key, { price: asText(event) })} />
                                    </label>
                                </div>
                            </div>
                        );
                    })}
                </div>
                <div className="ds-sum">
                    <div className="ds-sum-row"><span>قيمة الفاتورة</span><b dir="ltr">{`${money(subtotal)} ج.م`}</b></div>
                    <div className="ds-quick-disc">
                        <label className="ds-field-label" htmlFor="ds-edit-discount">خصم على الفاتورة (ج.م)</label>
                        <input id="ds-edit-discount" className="ds-input" inputMode="decimal" dir="ltr" value={discount} onChange={(event) => setDiscount(asText(event))} placeholder="0" />
                    </div>
                    {discountValue > 0 && <div className="ds-sum-row"><span>الخصم</span><b dir="ltr">{`− ${money(discountValue)} ج.م`}</b></div>}
                    <div className="ds-sum-row ds-sum-net"><span>{discountValue > 0 ? 'الصافي بعد الخصم' : 'الصافي'}</span><b dir="ltr">{`${money(net)} ج.م`}</b></div>
                    <div className="ds-quick-disc">
                        <label className="ds-field-label" htmlFor="ds-edit-paid">المدفوع (ج.م)</label>
                        <input id="ds-edit-paid" className="ds-input" inputMode="decimal" dir="ltr" value={paid} onChange={(event) => setPaid(asText(event))} placeholder="0" />
                    </div>
                    <div className="ds-sum-row ds-sum-net"><span>الباقي على العميل</span><b dir="ltr">{`${money(due)} ج.م`}</b></div>
                </div>
                <p className="ds-hint">{'الباقي هو اللي بيتحسب على العميل في كشف حسابه وفي «فلوس لسه ما اتحصّلتش». تعديل الكمية بيظبط المخزون بالفرق بس.'}</p>
                {note && <p className="ds-warn">{note}</p>}
                <div className="ds-save-row">
                    <button type="button" className="ds-save-green" onClick={save}>احفظ التعديل</button>
                    <button type="button" className="ds-link-btn" onClick={onClose}>إلغاء</button>
                </div>
            </div>
        </div>
    );
}

export function SalesPage() {
    const items = useLiveItems('invoices');
    const payLive = useLiveItems('payments');
    const invoices = allInvoices(items);
    const [query, setQuery] = useState('');
    const [period, setPeriod] = useState('');
    const [periodOpen, setPeriodOpen] = useState(false);
    const [weekOpen, setWeekOpen] = useState(false);
    const [opened, setOpened] = useState<SavedInvoice | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<SavedInvoice | null>(null);
    const [editing, setEditing] = useState<SavedInvoice | null>(null);
    const [note, setNote] = useState('');
    const stockRows = useLiveItems('stock');
    const [, setTick] = useState(0);
    // السداد اللي اتسجل على الفاتورة دي بعينها
    const tiedPaymentsOf = (inv: SavedInvoice) => allPayments(payLive).filter((pay) => pay.after === invRef(inv) && norm(pay.customer || '') === norm(inv.customer || ''));
    const deleteSale = (target: SavedInvoice) => {
        const key = invoiceKey(target);
        let removed = 0;
        const edits = invoiceEditsFor('invoices');
        if (target.id && edits) {
            try { edits.remove(String(target.id)); removed = 1; } catch (error) { removed = 0; }
        }
        if (!removed) {
            removed = removeRowsWhere('invoices', (row) => invoiceKey(parseInvoice(row as Item, 0)) === key);
        }
        // السداد المرتبط بالفاتورة بيتشال معاها، عشان كارت «محصّل» والأرصدة مايفضلوش محسوبين فلوس على فاتورة اتمسحت
        const tied = tiedPaymentsOf(target);
        const payEdits = invoiceEditsFor('payments');
        let removedPayments = 0;
        tied.forEach((pay) => {
            if (payEdits && !String(pay.id).startsWith('pay-')) {
                try { payEdits.remove(pay.id); } catch (error) { /* stays hidden below */ }
            }
            DELETED_PAYMENTS.push(pay.id);
            const k = SESSION_PAYMENTS.findIndex((x) => x.id === pay.id);
            if (k >= 0) SESSION_PAYMENTS.splice(k, 1);
            removedPayments += 1;
        });
        forgetInvoice(target);
        const stockNotes = returnStock(
            target.lines.map((line) => ({ name: line.name || '', code: line.code || '', qty: Number(line.qty) || 0 })),
            stockRows,
        );
        setConfirmDelete(null);
        setOpened(null);
        setTick((value) => value + 1);
        const tiedTotal = tied.reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0);
        setNote(`اتحذفت ${target.quick ? 'بيعة سريعة' : `الفاتورة ${target.number}`} (${money(target.net)} ج.م).${removedPayments ? ` واتشال معاها سداد ${money(tiedTotal)} ج.م كان متسجل عليها.` : ''}${stockNotes.length ? ` المخزون: ${stockNotes.join(' · ')}.` : ''}`);
    };
    const q = norm(query);
    const searched = q
        ? invoices.filter((inv) => norm([inv.number, inv.customer, inv.date, kindShort(inv.kind), inv.net, inv.rep].join(' ')).indexOf(q) !== -1)
        : invoices;
    const thisYear = new Date().getFullYear();
    const yearMonths = Array.from({ length: 12 }, (_, i) => `${thisYear}-${String(i + 1).padStart(2, '0')}`);
    const months = Array.from(new Set([...yearMonths, ...invoices.map(monthKeyOf).filter((key) => key !== '0000-00')])).sort();
    const todayKey = (() => {
        const now = new Date();
        return `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
    })();
    const weekKeys = Array.from(new Set(invoices.map(weekKeyOf))).filter((key) => key !== 'غير محدد').sort().reverse();
    const pickedWeek = period.indexOf('week:') === 0 ? period.slice(5) : '';
    const jard = period.indexOf('j:') === 0 ? period.slice(2) : '';
    const nowD = new Date();
    const nowMonthKey = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}`;
    const inJard = (inv: SavedInvoice) => {
        const mk = monthKeyOf(inv);
        if (mk === '0000-00') return false;
        const [yy, mm] = mk.split('-').map(Number);
        if (jard === 'm') return mk === nowMonthKey;
        if (jard === 'q') return quarterKeyOfMonth(mk) === quarterKeyOfMonth(nowMonthKey);
        if (jard === 'h') return yy === nowD.getFullYear() && (mm <= 6) === (nowD.getMonth() < 6);
        return yy === nowD.getFullYear();
    };
    const jardLabel = jard === 'm' ? `جرد شهري · ${monthLabelOf(nowMonthKey)}` : jard === 'q' ? `جرد ربع سنوي · ${quarterLabelOf(quarterKeyOfMonth(nowMonthKey))}` : jard === 'h' ? `جرد نصف سنوي · ${nowD.getMonth() < 6 ? 'يناير – يونيو' : 'يوليو – ديسمبر'} ${nowD.getFullYear()}` : `جرد سنوي · ${nowD.getFullYear()}`;
    const mode: 'month' | 'week' | 'day' | 'jard' = period === 'day' ? 'day' : period === 'week' || pickedWeek ? 'week' : jard ? 'jard' : 'month';
    const scoped = period === 'day'
        ? searched.filter((inv) => String(inv.date ?? '') === todayKey)
        : pickedWeek
            ? searched.filter((inv) => weekKeyOf(inv) === pickedWeek)
            : jard
                ? searched.filter(inJard)
                : period === '' || period === 'week'
                ? searched
                : searched.filter((inv) => monthKeyOf(inv) === period);
    const shown = scoped.slice().sort(SALES_ORDER);
    const groupKeyOf = (inv: SavedInvoice) => (mode === 'week' ? weekKeyOf(inv) : mode === 'day' ? (String(inv.date ?? '') || 'غير محدد') : mode === 'jard' ? 'jard' : monthKeyOf(inv));
    const groupLabelOf = (key: string) => (mode === 'week' ? weekLabelOf(key) : mode === 'day' ? dayLabelOf(key) : mode === 'jard' ? jardLabel : monthLabelOf(key));
    const groups = Array.from(new Set(shown.map(groupKeyOf)))
        .sort()
        .reverse()
        .map((key) => ({ key, label: groupLabelOf(key), rows: shown.filter((inv) => groupKeyOf(inv) === key) }))
        .filter((group) => group.rows.length > 0);
    const totalNet = shown.reduce((sum, inv) => sum + inv.net, 0);
    const payList = allPayments(payLive);
    const totalDue = owedOf(shown, payList);

    return (
        <>
            <QuickSale onSaved={() => setTick((value) => value + 1)} />
            <SectionCard
                title="المبيعات"
                chip={`${shown.length} فاتورة`}
                lead={mode === 'week' ? (pickedWeek ? `مبيعات الأسبوع ${weekLabelOf(pickedWeek)} وإجماليها والمتبقي على العملاء.` : 'كل فاتورة بتتحفظ بتتجمع هنا بالأسبوع، ومع كل أسبوع إجمالي مبيعاته والمتبقي على العملاء.') : mode === 'day' ? 'مبيعات النهاردة بس، وإجماليها والمتبقي على العملاء.' : mode === 'jard' ? `${jardLabel}: كل الفواتير في الفترة الحالية وإجماليها والمتبقي على العملاء.` : 'كل فاتورة بتتحفظ بتتجمع هنا بالشهر، ومع كل شهر إجمالي مبيعاته والمتبقي على العملاء.'}
            >
                <SearchPanel
                    label="ابحث في المبيعات"
                    placeholder="رقم الفاتورة أو اسم العميل"
                    value={query}
                    onChange={setQuery}
                    shown={shown.length}
                    total={invoices.length}
                    variant="nav"
                />
                {invoices.length === 0 && <EmptyHint text="لسه مفيش مبيعات. أي فاتورة تحفظها هتلاقيها هنا متجمعة بالشهر." />}
                {invoices.length > 0 && shown.length === 0 && <EmptyHint text={q ? 'مفيش فاتورة بالكلمة دي في الفترة المختارة.' : mode === 'day' ? 'مفيش مبيعات النهاردة لسه.' : mode === 'jard' ? 'مفيش فواتير في الفترة دي لسه.' : pickedWeek ? 'مفيش فواتير في الأسبوع ده.' : 'مفيش فاتورة في الفترة المختارة.'} />}
                {shown.length > 0 && (
                    <div className="ds-month-total">
                        <div>
                            <span>إجمالي المبيعات</span>
                            <b dir="ltr">{money(totalNet)} ج.م</b>
                        </div>
                        <div>
                            <span>المتبقي</span>
                            <b dir="ltr">{money(totalDue)} ج.م</b>
                        </div>
                        <div>
                            <span>عدد الفواتير</span>
                            <b>{shown.length}</b>
                        </div>
                    </div>
                )}
                {note && <p className="ds-hint" role="status">{note}</p>}
                {groups.map((group) => (
                    <div className="ds-month" key={group.key}>
                        <div className="ds-month-head">
                            <span className="ds-month-name">{group.label}</span>
                            <span className="ds-month-stats">
                                <span className="ds-month-stat">
                                    <span>مبيعات</span>
                                    <b dir="ltr">{money(group.rows.reduce((sum, inv) => sum + inv.net, 0))} ج.م</b>
                                </span>
                                <span className="ds-month-stat">
                                    <span>متبقي</span>
                                    <b dir="ltr">{money(owedOf(group.rows, payList))} ج.م</b>
                                </span>
                                <span className="ds-month-stat">
                                    <span>فواتير</span>
                                    <b>{group.rows.length}</b>
                                </span>
                            </span>
                        </div>
                        <div className="ds-month-body">
                            {group.rows.map((inv) => (
                                <React.Fragment key={inv.id || inv.number}>
                                <CompactInvoiceRow
                                    name={inv.customer}
                                    amount={inv.net}
                                    number={inv.quick ? 'بيع سريع' : (inv.number || '—')}
                                    dateText={inv.dateText}
                                    item={inv.lines[0]?.name ?? ''}
                                    more={Math.max(0, (inv.lines?.length ?? 0) - 1)}
                                    due={dueLabel(inv, invoices, payList) !== 'مدفوعة'}
                                    onOpen={inv.quick ? undefined : () => setOpened(inv)}
                                    actions={(
                                        <>
                                            <button
                                                type="button"
                                                className="ds-row-edit"
                                                aria-label={`تعديل ${inv.quick ? 'البيعة' : `الفاتورة ${inv.number}`}`}
                                                title="تعديل الفاتورة"
                                                onClick={() => setEditing(inv)}
                                            >
                                                <Icon name="pencil" size={16} />
                                            </button>
                                            <button
                                                type="button"
                                                className="ds-row-del"
                                                aria-label={`حذف ${inv.quick ? 'البيعة' : `الفاتورة ${inv.number}`}`}
                                                title="حذف الفاتورة"
                                                onClick={() => setConfirmDelete(inv)}
                                            >
                                                <Icon name="trash" size={16} />
                                            </button>
                                        </>
                                    )}
                                />
                                {confirmDelete && invoiceKey(confirmDelete) === invoiceKey(inv) && (
                                    <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد حذف الفاتورة">
                                        <div className="ds-confirm">
                                            <div className="ds-confirm-icon" aria-hidden="true"><Icon name="trash" size={26} /></div>
                                            <b className="ds-confirm-title">هتحذف {inv.quick ? 'البيعة دي' : 'الفاتورة دي'}؟</b>
                                            <p className="ds-confirm-name">
                                                {inv.quick ? `بيعة سريعة — ${inv.customer}` : `${inv.number} — ${inv.customer}`}
                                            </p>
                                            <p className="ds-confirm-code">{`${inv.dateText} · ${money(inv.net)} ج.م · ${inv.lines.length || 0} صنف`}</p>
                                            <p className="ds-confirm-note">
                                                {`هتتشال من مبيعات الشهر، والإجمالي والعداد بينزلوا بقيمتها. كل صنف فيها بيرجع للمخزون بنفس الكمية: ${inv.lines.map((line) => `${line.name} ${Number(line.qty) || 0}`).join(' · ')}.`}
                                            </p>
                                            {tiedPaymentsOf(inv).length > 0 && (
                                                <p className="ds-confirm-note ds-confirm-pay">
                                                    {`هيتشال معاها كمان سداد ${money(tiedPaymentsOf(inv).reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0))} ج.م متسجل عليها، وكارت «محصّل» ينزل بقيمته.`}
                                                </p>
                                            )}
                                            <div className="ds-confirm-actions">
                                                <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setConfirmDelete(null)}>إلغاء</button>
                                                <button type="button" className="ds-danger-solid" onClick={() => deleteSale(inv)}>أيوه، احذف</button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                                </React.Fragment>
                            ))}
                        </div>
                    </div>
                ))}
            </SectionCard>
            {editing && (
                <SaleEditSheet
                    invoice={editing}
                    stockRows={stockRows}
                    onClose={() => setEditing(null)}
                    onSaved={(message) => { setEditing(null); setNote(message); setTick((value) => value + 1); }}
                />
            )}
            {opened && (
                <InvoiceSheet
                    invoice={opened}
                    onClose={() => setOpened(null)}
                    onDelete={() => { const target = opened; setOpened(null); setConfirmDelete(target); }}
                />
            )}
        </>
    );
}

export default SalesPage;
