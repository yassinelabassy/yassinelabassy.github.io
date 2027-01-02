import React, { useState } from 'react';

import { CustomerPicker, EmptyHint, Icon, InvoiceSheet, LiveListSection, NO_BRIDGE_NOTE, PAYMENTS, SALES_ORDER, ProductPicker, ProductSuggest, SearchPanel, SectionCard, allInvoices, allPayments, asText, balanceFor, allCharges, buildStockIndex, canSaveToFile, customerBalance, customerIdOf, customerParts, ensureSupplierForSection, parseProduct, saveMinForProduct, stockDetailWithMin, stockRowFor, stockQty, customerProps, deductStock, invoiceEditsFor, kindShort, lastInvoiceFor, lineUnits, money, norm, parseInvoice, pieceLabelOf, productParts, rememberInvoice, stockIssueFor, todayParts, unitLabelOf, unitSizeOf, useLiveItems } from '../shared';

import type { DraftLine, Item, SavedInvoice } from '../shared';

// عميل جديد اتكتب بالإيد في الفاتورة: بيتحفظ في العملاء بنفس بيانات الفاتورة (اسم، تليفون، عنوان، مندوب).
// لو فيه عميل بنفس الاسم، مابنعملش نسخة تانية — بنستخدم الموجود، والرسالة بتقول اللي حصل.
export const saveTypedCustomer = (invoice: SavedInvoice, customers: Item[], kind: string) => {
    const name = String(invoice.customer || '').trim();
    if (!name || norm(name) === norm('بدون اسم عميل')) return '';
    const existing = customers.find((row) => norm(String(row.title ?? '')) === norm(name));
    if (existing) return ` العميل ${name} مسجل في العملاء بالفعل، فالفواتير بتتجمع على نفس الاسم.`;
    const edits = invoiceEditsFor('customers');
    if (!edits) return ` والعميل ${name} ما اتسجلش في العملاء — سجله من شاشة العملاء.`;
    try {
        edits.add(customerProps({ name, type: kind === 'wholesale' ? 'wholesale' : 'retail', phone: String(invoice.phone || ''), area: String(invoice.address || ''), rep: String(invoice.rep || '') }));
        return ` واتسجل عميل جديد في العملاء باسم ${name}.`;
    } catch (error) {
        return ` والعميل ${name} ما اتسجلش في العملاء — سجله من شاشة العملاء.`;
    }
};

export function InvoiceBuilder({ kind, onKindChange, onSaved }: { kind: string; onKindChange: (kind: string) => void; onSaved: (invoice: SavedInvoice) => void }) {
    const [customer, setCustomer] = useState('');
    const [phone, setPhone] = useState('');
    const [address, setAddress] = useState('');
    const [rep, setRep] = useState('');
    const [payment, setPayment] = useState(PAYMENTS[0]);
    const [lines, setLines] = useState<DraftLine[]>([{ id: 1, name: '', code: '', unit: '', section: '', qty: '1', wholesale: '', retail: '', pack: '', qtyMode: 'piece', rollSize: '', discount: '', note: '' }]);
    const [nextId, setNextId] = useState(2);
    const [moreOpen, setMoreOpen] = useState<Record<number, boolean>>({});
    const [custMore, setCustMore] = useState(false);
    const [openLine, setOpenLine] = useState<number>(1);
    const [additions, setAdditions] = useState('');
    const [paid, setPaid] = useState('');
    // خصم مرتجع على الفاتورة كلها: بيتزود بزر «أضف» زي المدفوع، وبيقلل الباقي على العميل
    const [returnDiscount, setReturnDiscount] = useState(0);
    const [discountDraft, setDiscountDraft] = useState('');
    const [discountNote, setDiscountNote] = useState('');
    const [note, setNote] = useState('');
    // صنف جديد من جوه الفاتورة: نفس زرار المشتريات، بيفتح استمارة صغيرة ويثبت الصنف على السطر
    const [newOpen, setNewOpen] = useState(false);
    const [newDraft, setNewDraft] = useState({ name: '', code: '', unit: 'وحدة', section: '', qty: '1', wholesale: '', retail: '', cost: '', min: '' });
    const [newNote, setNewNote] = useState('');
    const customers = useLiveItems('customers');
    const products = useLiveItems('products');
    const saved = useLiveItems('invoices');
    const payLive = useLiveItems('payments');
    const stockRows = useLiveItems('stock');
    const orderRows = useLiveItems('orders');
    const chargeItems = useLiveItems('charges');
    const returnItems = useLiveItems('returns');

    const change = (id: number, patch: Partial<DraftLine>) =>
        setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
    const addLine = () => {
        setLines((current) => [...current, { id: nextId, name: '', code: '', unit: '', section: '', qty: '1', wholesale: '', retail: '', pack: '', qtyMode: 'piece', rollSize: '', discount: '', note: '' }]);
        setOpenLine(nextId);
        setNextId(nextId + 1);
    };
    const removeLine = (id: number) => setLines((current) => (current.length === 1 ? current : current.filter((line) => line.id !== id)));

    const pickCustomer = (name: string) => {
        setCustomer(name);
        const row = customers.find((item) => String(item.title ?? '') === name);
        const meta = customerParts(row);
        if (meta.phone) setPhone(meta.phone);
        if (meta.address) setAddress(meta.address);
        if (meta.rep) setRep(meta.rep);
        const badge = String(row?.badge ?? '');
        const nextKind = badge.includes('جملة') ? 'wholesale' : badge.includes('قطاعي') ? 'retail' : kind;
        if (nextKind !== kind) onKindChange(nextKind);
        setLines((current) => current.map((line) => {
            const product = products.find((item) => String(item.title ?? '') === line.name);
            if (!product) return line;
            const parts = productParts(product);
            return { ...line, code: parts.code || line.code, unit: parts.unit || line.unit, section: parts.section || line.section, wholesale: parts.wholesale || line.wholesale, retail: parts.retail || line.retail, pack: parts.pack || line.pack };
        }));
    };

    const pickProduct = (id: number, name: string) => {
        const product = products.find((row) => String(row.title ?? '') === name);
        const parts = productParts(product);
        change(id, { name, code: parts.code, unit: parts.unit, section: parts.section, wholesale: parts.wholesale, retail: parts.retail, pack: parts.pack, min: minOfProduct(name) });
    };

    const pickTopProduct = (name: string) => {
        const product = products.find((row) => String(row.title ?? '') === name);
        const parts = productParts(product);
        const target = lines.find((line) => line.id === openLine) || lines[lines.length - 1];
        if (!target) return;
        change(target.id, { name, code: parts.code, unit: parts.unit, section: parts.section, wholesale: parts.wholesale, retail: parts.retail, pack: parts.pack, min: minOfProduct(name) });
    };
    const topLine = lines.find((line) => line.id === openLine) || lines[lines.length - 1];
    // الحد الأدنى الحالي للصنف من صف المخزون — بيتعرض في سطر الفاتورة ويتعدل من هنا
    const minOfProduct = (name: string) => {
        const product = products.find((row) => norm(String(row.title ?? '')) === norm(name));
        if (!product) return '';
        const index = buildStockIndex(products, stockRows);
        const hit = stockRowFor(index, parseProduct(product));
        const match = /الحد الأدنى\s*(\d+)/.exec(String(hit?.detail ?? ''));
        return match ? match[1] : '';
    };

    // «صنف جديد»: بيسجل المنتج في القايمة وبيرجّعه على سطر الفاتورة بسعره حسب نوع العميل
    const saveNewProduct = (mode: 'line' | 'close') => {
        const cleanName = newDraft.name.trim();
        if (!cleanName) { setNewNote('اكتب اسم الصنف الأول.'); return; }
        const target = lines.find((line) => line.id === openLine) || lines[lines.length - 1];
        if (!target) return;
        const code = newDraft.code.trim();
        const unit = newDraft.unit.trim();
        const section = newDraft.section.trim().replace(/·/g, ' ');
        const wholesale = newDraft.wholesale.trim().replace(/[^\d.]/g, '');
        const retail = newDraft.retail.trim().replace(/[^\d.]/g, '');
        const cost = newDraft.cost.trim().replace(/[^\d.]/g, '');
        const qty = (newDraft.qty || '1').trim() || '1';
        if (!(Number(kind === 'wholesale' ? wholesale : retail) > 0)) {
            setNewNote(kind === 'wholesale' ? 'اكتب سعر الجملة للصنف الجديد.' : 'اكتب سعر القطاعي للصنف الجديد.');
            return;
        }
        const exists = products.some((row) => norm(String(row.title ?? '')) === norm(cleanName));
        if (!exists) {
            const edits = invoiceEditsFor('products');
            if (!edits) { setNewNote('مش قادر أضيف الصنف دلوقتي. جرب تاني.'); return; }
            const detail = [code, unit, section ? `تصنيف ${section}` : '', wholesale ? `جملة ${wholesale}` : '', cost ? `شراء ${cost}` : ''].filter(Boolean).join(' · ');
            try {
                edits.add({ title: cleanName, detail, price: retail });
            } catch (error) {
                setNewNote('مش قادر أضيف الصنف. جرب تاني.');
                return;
            }
            if (section) ensureSupplierForSection(section);
        }
        change(target.id, { name: cleanName, code, unit, section, wholesale, retail, qty, min: newDraft.min.trim() });
        // لو الصنف الجديد ليه صف مخزون بالفعل، الحد الأدنى بيتحفظ على طول.
        // ولو مفيش صف لسه، بيفضل على السطر ويتحفظ مع حفظ الفاتورة (عشان مايتعملش صف مخزون مكرر).
        if (newDraft.min.trim() !== '' && minOfProduct(cleanName) !== '') saveMinForProduct(cleanName, code, newDraft.min);
        setNewNote('');
        setNewDraft({ name: '', code: '', unit: 'وحدة', section: '', qty: '1', wholesale: '', retail: '', cost: '', min: '' });
        if (mode === 'line') {
            setNote(`اتضاف "${cleanName}" في القايمة وعلى الفاتورة بسعر ${kind === 'wholesale' ? 'الجملة' : 'القطاعي'}.`);
            addLine();
        } else {
            setNote(`اتضاف "${cleanName}" في القايمة وعلى الفاتورة.`);
            setNewOpen(false);
        }
    };

    const priceLabel = kind === 'wholesale' ? 'سعر الجملة' : 'سعر القطاعي';
    const priceOf = (line: DraftLine) => Number(kind === 'wholesale' ? line.wholesale : line.retail) || 0;
    const lineDiscountOf = (line: DraftLine) => Math.min(100, Math.max(0, Number(line.discount) || 0));
    const netPriceOf = (line: DraftLine) => Math.round(priceOf(line) * (1 - lineDiscountOf(line) / 100) * 100) / 100;
    const unitCountOf = (line: DraftLine) => Number(line.qty) || 0;
    const totalOf = (line: DraftLine) => unitCountOf(line) * netPriceOf(line);
    const gross = lines.reduce((sum, line) => sum + unitCountOf(line) * priceOf(line), 0);
    const lineDiscountValue = lines.reduce((sum, line) => sum + unitCountOf(line) * (priceOf(line) - netPriceOf(line)), 0);
    const subtotal = Math.round(gross * 100) / 100;
    const additionsValue = Math.max(0, Number(additions) || 0);
    const lineDiscountTotal = Math.round(lineDiscountValue * 100) / 100;
    // خصم الفاتورة بيتحسب مرة واحدة فوق خصومات السطور، مش بدلها
    const discountCap = Math.max(0, Math.round((subtotal - lineDiscountTotal + additionsValue) * 100) / 100);
    const extraDiscount = Math.min(discountCap, Math.max(0, Math.round(returnDiscount * 100) / 100));
    const discountValue = Math.round((lineDiscountTotal + extraDiscount) * 100) / 100;
    const net = Math.round((subtotal - discountValue + additionsValue) * 100) / 100;
    // الرصيد السابق = كل اللي على العميل دلوقتي (رصيد آخر فاتورة + مستحقات لسه مش على فاتورة − مرتجع − سداد حر)
    // نفس الرقم اللي شاشة العملاء بتعرضه، عشان مايبقاش فيه رقمين لنفس العميل
    const balanceInfo = customerBalance(allInvoices(saved), allPayments(payLive), allCharges(chargeItems), returnItems, customer.trim());
    const prevLast = balanceInfo.last;
    const prevBalance = balanceInfo.total;
    const netWithPrev = net + prevBalance;
    const paidValue = Math.min(netWithPrev, Math.max(0, Number(paid) || 0));
    const due = Math.max(0, net - paidValue);
    const grandDue = Math.max(0, prevBalance + net - paidValue);
    const addReturnDiscount = () => {
        const amount = Math.round((Number(discountDraft) || 0) * 100) / 100;
        if (amount <= 0) { setDiscountNote('اكتب مبلغ الخصم الأول وبعدها دوس «أضف».'); return; }
        const next = Math.min(discountCap, Math.round((extraDiscount + amount) * 100) / 100);
        setReturnDiscount(next);
        setDiscountDraft('');
        setDiscountNote(next > extraDiscount ? `اتضاف خصم مرتجع ${money(next - extraDiscount)} ج.م على الفاتورة.` : 'الخصم وصل لحد قيمة الفاتورة، مش هيزيد عنها.');
    };
    const used = lines.filter((line) => line.name.trim() || totalOf(line) > 0);
    const ready = lines.filter((line) => line.name.trim() && priceOf(line) > 0);
    const missingPrice = lines.filter((line) => line.name.trim() && priceOf(line) <= 0);
    const piecesKnown = ready.length > 0 && ready.every((line) => unitSizeOf(line) > 0);
    const piecesTotal = Math.round(ready.reduce((sum, line) => sum + lineUnits(line), 0) * 100) / 100;
    const stockIssues = ready
        .map((line) => stockIssueFor(stockRows, { name: line.name.trim(), qty: lineUnits(line) }))
        .filter(Boolean);

    const save = () => {
        if (!canSaveToFile()) {
            setNote(NO_BRIDGE_NOTE);
            return;
        }
        if (missingPrice.length > 0) {
            setNote(`${priceLabel} ناقص في: ${missingPrice.map((line) => line.name.trim()).join('، ')}. اكتبه الأول وبعدين احفظ.`);
            return;
        }
        if (ready.length === 0) {
            setNote('ضيف صنف واحد على الأقل بسعر قبل الحفظ.');
            return;
        }
        const badUnit = lines.filter((line) => line.name.trim() && unitSizeOf(line) <= 0);
        if (badUnit.length > 0) {
            setNote(`اكتب عدد القطع في الوحدة الأول: ${badUnit.map((line) => `${line.name.trim()} (${unitLabelOf(line)})`).join('، ')}.`);
            return;
        }
        if (stockIssues.length > 0) {
            setNote(`مش هينفع تحفظ: ${stockIssues.join(' · ')}. عدّل الكمية أو ظبّط المخزون الأول.`);
            return;
        }
        const { date, dateText, year } = todayParts();
        const prefix = `INV-${year}-`;
        const usedNumbers = saved
            .map((item, index) => parseInvoice(item, index).number)
            .filter((value) => value.indexOf(prefix) === 0)
            .map((value) => Number(value.slice(prefix.length)))
            .filter((value) => value > 0);
        const running = (usedNumbers.length > 0 ? Math.max(...usedNumbers) : 0) + 1;
        const invoice: SavedInvoice = {
            id: '',
            number: `${prefix}${String(running).padStart(4, '0')}`,
            date,
            dateText,
            customer: customer.trim() || 'بدون اسم عميل',
            // رقم العميل الثابت: بيخلي الفاتورة تفضل مربوطة بيه لو غيّر اسمه بعدين
            customerId: customerIdOf(customer.trim()),
            phone: phone.trim(),
            address: address.trim(),
            rep: rep.trim(),
            payment,
            kind,
            lines: ready.map((line) => ({
                name: line.name.trim(),
                code: line.code.trim(),
                unit: unitLabelOf(line),
                section: line.section.trim(),
                qty: lineUnits(line),
                unitQty: Number(line.qty) || 0,
                unitSize: unitSizeOf(line),
                unitPrice: priceOf(line),
                wholesale: Math.round(((Number(line.wholesale) || 0) / (unitSizeOf(line) || 1)) * 100) / 100,
                retail: Math.round(((Number(line.retail) || 0) / (unitSizeOf(line) || 1)) * 100) / 100,
                cartons: line.qtyMode === 'carton' ? Number(line.qty) || 0 : undefined,
                packSize: line.qtyMode === 'carton' ? unitSizeOf(line) : undefined,
                discount: lineDiscountOf(line),
                note: line.note.trim(),
            })),
            subtotal,
            discount: discountValue,
            returnDiscount: extraDiscount,
            net,
            paid: paidValue,
            due: grandDue,
            additions: additionsValue,
            prevBalance,
            carriedCharges: balanceInfo.openCharges.map((row) => String(row.id)),
            carriedReturns: balanceInfo.openReturns.map((row) => String((row as Item).id ?? '')).filter(Boolean),
        };
        const props: Item = {
            title: `${invoice.number} — ${invoice.customer}`,
            detail: `${dateText} · ${kindText(kind)} · ${invoice.lines.length} صنف`,
            price: `${money(net)} ج.م`,
            badge: kindShort(kind),
            done: false,
            data: JSON.stringify(invoice),
        };
        try {
            const edits = invoiceEditsFor('invoices');
            if (!edits) throw new Error('no live edits api');
            edits.add(props);
        } catch (error) {
            setNote(`مش قادر أحفظ الفاتورة: ${String(error)}`);
            return;
        }
        const stockNotes = deductStock(invoice.lines, stockRows);
        // الحد الأدنى اللي اتكتب في سطر الفاتورة بيتحفظ بعد خصم المخزون، عشان مايتكتبش فوقه
        const minLines = lines.filter((line) => line.name.trim() && String(line.min ?? '').trim() !== '');
        const minSaved = minLines.map((line) => saveMinForProduct(line.name.trim(), line.code.trim(), String(line.min))).filter(Boolean);
        if (minSaved.length > 0) stockNotes.push(`الحد الأدنى اتظبط لـ ${minSaved.join('، ')}`);
        let orderText = '';
        try {
            const orderEdits = invoiceEditsFor('orders');
            if (!orderEdits) throw new Error('no live edits api');
            const orderNo = nextOrderNumber(orderRows);
            orderEdits.add({
                title: `طلب ${orderNo} — ${invoice.customer}`,
                detail: invoice.lines.map((line) => `${line.name} × ${line.qty}`).join(' · '),
                price: `${money(invoice.net)} ج.م`,
                done: false,
                data: JSON.stringify({
                    number: `طلب ${orderNo}`,
                    invoice: invoice.number,
                    customer: invoice.customer,
                    date: invoice.date,
                    dateText: invoice.dateText,
                    kind: invoice.kind,
                    rep: invoice.rep,
                    payment: invoice.payment,
                    lines: invoice.lines,
                    subtotal: invoice.subtotal,
                    discount: invoice.discount,
                    net: invoice.net,
                    paid: invoice.paid,
                    due: invoice.due,
                }),
            });
            orderText = ` واتسجل طلب ${orderNo} في الطلبيات`;
        } catch (error) {
            orderText = ' والطلب ما اتسجلش';
        }
        rememberInvoice(invoice);
        // اسم عميل اتكتب بالإيد في الفاتورة: بيتسجل في العملاء كمان، ولو الاسم موجود بالفعل بنستخدمه زي ما هو
        const customerNote = saveTypedCustomer(invoice, customers, kind);
        setNote(`اتحفظت الفاتورة ${invoice.number} في القايمة تحت${orderText}.${stockNotes.length ? ` المخزون: ${stockNotes.join(' · ')}.` : ''}${customerNote}`);
        setCustomer('');
        setPhone('');
        setAddress('');
        setRep('');
        setPayment(PAYMENTS[0]);
        setLines([{ id: 1, name: '', code: '', unit: '', qty: '1', wholesale: '', retail: '' }]);
        setNextId(2);
        setOpenLine(1);
        setPaid('');
        setAdditions('');
        setReturnDiscount(0);
        setDiscountDraft('');
        setDiscountNote('');
        onSaved(invoice);
    };

    return (
        <SectionCard title="فاتورة جديدة" lead={`نوع العميل هو اللي بيحدد السعر: جملة أو قطاعي. السعر المستخدم دلوقتي ${priceLabel}، وتقدر تغيّره في أي وقت.`}>
            <div className="ds-field">
                <span className="ds-field-label">نوع العميل</span>
                <div className="ds-cat-pick">
                    <button type="button" className={`ds-catchip${kind === 'wholesale' ? ' is-on' : ''}`} onClick={() => onKindChange('wholesale')}>جملة</button>
                    <button type="button" className={`ds-catchip${kind === 'retail' ? ' is-on' : ''}`} onClick={() => onKindChange('retail')}>قطاعي</button>
                </div>
                <p className="ds-field-hint">{`السعر في استمارة الصنف بيبقى ${priceLabel}، وبييجي لوحده من الصنف. تقدر تغيّره بنفسك.`}</p>
            </div>
            <div className="ds-top-picks">
                <div className="ds-field">
                    <label className="ds-label" htmlFor="ds-customer">العميل</label>
                    {customers.length > 0 ? (
                        <CustomerPicker id="ds-customer" customers={customers} value={customer} onPick={pickCustomer} emptyLabel="اختار عميل" />
                    ) : (
                        <input className="ds-input" value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder="اسم العميل" />
                    )}
                </div>
                <div className="ds-field">
                    <label className="ds-label" htmlFor="ds-top-product">الصنف</label>
                    <ProductPicker id="ds-top-product" products={products} value={topLine ? topLine.name : ''} onPick={pickTopProduct} emptyLabel="اختار صنف" />
                </div>
                <button
                    type="button"
                    className={`ds-newprod-btn${newOpen ? ' is-on' : ''}`}
                    onClick={() => { setNewOpen((v) => !v); setNewNote(''); }}
                    aria-expanded={newOpen}
                >
                    <Icon name="plus" size={16} />
                    <span>{newOpen ? 'اقفل' : 'صنف جديد'}</span>
                </button>
            </div>
            {newOpen && (
                <div className="ds-more-panel">
                    <div className="ds-field">
                        <span className="ds-field-label">اسم الصنف الجديد</span>
                        <input className="ds-input" value={newDraft.name} onChange={(event) => setNewDraft({ ...newDraft, name: event.target.value })} placeholder="مثال: كشاف ليد 50 وات" />
                    </div>
                    <div className="ds-grid-2">
                        <label className="ds-field">
                            <span className="ds-field-label">الوحدة</span>
                            <input className="ds-input" value={newDraft.unit} onChange={(event) => setNewDraft({ ...newDraft, unit: event.target.value })} placeholder="وحدة" />
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">الكود (اختياري)</span>
                            <input className="ds-input" value={newDraft.code} onChange={(event) => setNewDraft({ ...newDraft, code: event.target.value })} placeholder="A-120" />
                        </label>
                    </div>
                    <div className="ds-grid-2">
                        <label className="ds-field">
                            <span className="ds-field-label">سعر الجملة</span>
                            <input className="ds-input" inputMode="decimal" value={newDraft.wholesale} onChange={(event) => setNewDraft({ ...newDraft, wholesale: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                            <p className="ds-field-hint">السعر اللي بتبيعه بيه للتاجر.</p>
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">سعر القطاعي</span>
                            <input className="ds-input" inputMode="decimal" value={newDraft.retail} onChange={(event) => setNewDraft({ ...newDraft, retail: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                            <p className="ds-field-hint">السعر اللي بتبيعه بيه للزبون في المحل.</p>
                        </label>
                    </div>
                    <div className="ds-grid-2">
                        <label className="ds-field">
                            <span className="ds-field-label">سعر الشراء (اختياري)</span>
                            <input className="ds-input" inputMode="decimal" value={newDraft.cost} onChange={(event) => setNewDraft({ ...newDraft, cost: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">الكمية</span>
                            <input className="ds-input" inputMode="decimal" value={newDraft.qty} onChange={(event) => setNewDraft({ ...newDraft, qty: event.target.value.replace(/[^\d.]/g, '') })} placeholder="1" />
                        </label>
                    </div>
                    <label className="ds-field">
                        <span className="ds-field-label">الحد الأدنى في المخزون (اختياري)</span>
                        <input className="ds-input" inputMode="numeric" value={newDraft.min} onChange={(event) => setNewDraft({ ...newDraft, min: event.target.value.replace(/[^\d.]/g, '') })} placeholder="5" />
                        <p className="ds-field-hint">عدد التنبيه في المخزون. المتاح والأسعار مايتغيروش.</p>
                    </label>
                    <label className="ds-field">
                        <span className="ds-field-label">القسم (اختياري)</span>
                        <input className="ds-input" value={newDraft.section} onChange={(event) => setNewDraft({ ...newDraft, section: event.target.value })} placeholder="اكتب قسم جديد أو سيبها فاضية" />
                        <p className="ds-field-hint">لو القسم جديد، بيتعمل له مورد بنفس الاسم في الموردين.</p>
                    </label>
                    <div className="ds-save-row is-form-end">
                        <button type="button" className="ds-save-gold" onClick={() => saveNewProduct('line')}>حفظ الصنف</button>
                        <button type="button" className="ds-save-gold" onClick={() => saveNewProduct('close')}>حفظ</button>
                        <span className="ds-save-note">{newNote || '«حفظ الصنف» يثبت الصنف على الفاتورة ويفتح سطر جديد. «حفظ» يثبته ويقفل الاستمارة.'}</span>
                    </div>
                </div>
            )}

            {customer.trim() !== '' && (
                <div className={`ds-prev${prevBalance > 0 ? ' is-due' : ''}`}>
                    <span className="ds-prev-label">الرصيد السابق</span>
                    <span className="ds-prev-src">{balanceInfo.charges > 0 ? `منهم ${money(balanceInfo.charges)} ج.م مستحقات` : prevLast ? `من ${prevLast.number}` : 'أول فاتورة للعميل'}</span>
                    <b className="ds-prev-amt" dir="ltr">{`${money(prevBalance)} ج.م`}</b>
                </div>
            )}

            <button type="button" className="ds-more-toggle" onClick={() => setCustMore((v) => !v)} aria-expanded={custMore}>
                <span>{custMore ? 'اخفي بيانات العميل' : 'بيانات العميل (التليفون، المندوب، العنوان)'}</span>
                <b aria-hidden="true">{custMore ? '▴' : '▾'}</b>
            </button>
            {custMore && (
                <div className="ds-more-panel">
            <div className="ds-grid-2">
                <label className="ds-field">
                    <span className="ds-field-label">التليفون</span>
                    <input className="ds-input" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="01xxxxxxxxx" />
                </label>
                <label className="ds-field">
                    <span className="ds-field-label">المندوب</span>
                    <input className="ds-input" value={rep} onChange={(event) => setRep(event.target.value)} placeholder="اسم المندوب" />
                </label>
            </div>
            <label className="ds-field">
                <span className="ds-field-label">العنوان</span>
                <input className="ds-input" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="المنطقة" />
            </label>

                </div>
            )}

            {lines.some((line) => line.name.trim() && priceOf(line) > 0) && (
                <div className="ds-run-head"><b>الأصناف اللي اتضافت</b><span>{ready.length} صنف · {money(subtotal)} ج.م</span></div>
            )}
            {lines.map((line, index) => (line.id !== openLine && line.name.trim() && priceOf(line) > 0) ? (
                <div className="ds-line-done" key={line.id}>
                    <span className="ds-line-no">{index + 1}</span>
                    <span className="ds-line-done-main">
                        <b>{line.name.trim()}</b>
                        {line.section && <i className="ds-line-sec">{line.section}</i>}
                        <small>{`${Number(line.qty) || 0} × ${money(netPriceOf(line))} ج.م${lineDiscountOf(line) > 0 ? ` · خصم ${lineDiscountOf(line)}%` : ''}${unitSizeOf(line) > 1 ? ` · ${lineUnits(line)}` : ''}`}</small>
                    </span>
                    <b className="ds-line-done-sum" dir="ltr">{money(totalOf(line))} ج.م</b>
                    <button type="button" className="ds-line-edit" aria-label="تعديل" title="تعديل" onClick={() => setOpenLine(line.id)}>✎</button>
                    <button type="button" className="ds-line-del" aria-label="امسح" title="امسح" onClick={() => removeLine(line.id)}>✕</button>
                </div>
            ) : (
                <div className="ds-line" key={line.id}>
                    <div className="ds-line-head">
                        <span className="ds-line-no">{index + 1}</span>
                        <span className="ds-line-title">الصنف</span>
                        {lines.length > 1 && (
                            <button type="button" className="ds-line-del" onClick={() => removeLine(line.id)}>امسح</button>
                        )}
                    </div>
                    <ProductSuggest
                        value={line.name}
                        placeholder="اكتب اسم الصنف أو الكود"
                        onText={(text) => change(line.id, { name: text })}
                        onPick={(row) => change(line.id, { name: row.title, code: row.code, unit: row.unit, section: row.category, wholesale: row.wholesale, retail: row.retail, pack: row.pack })}
                    />
                    {line.section && <small className="ds-line-sec-under">{line.section}</small>}
                    <div className="ds-line-grid">
                        <div className="ds-field">
                            <span className="ds-field-label">الكمية</span>
                            <input className="ds-input" inputMode="decimal" value={line.qty} onChange={(event) => change(line.id, { qty: event.target.value })} />
                        </div>
                        <label className="ds-field">
                            <span className="ds-field-label">الوحدة</span>
                            <span className="ds-unit-box">
                                <select
                                    className="ds-unit-select"
                                    aria-label="وحدة السطر"
                                    value={line.qtyMode}
                                    onChange={(event) => change(line.id, { qtyMode: event.target.value as DraftLine['qtyMode'] })}
                                >
                                    <option value="piece">{pieceLabelOf(line)}</option>
                                    <option value="carton">{Number(line.pack) > 0 ? `كرتونة (${line.pack})` : 'كرتونة'}</option>
                                    <option value="roll">لفة</option>
                                </select>
                                <b className="ds-unit-arrow" aria-hidden="true">▾</b>
                            </span>
                        </label>
                        {(line.qtyMode === 'roll' || (line.qtyMode === 'carton' && !(Number(line.pack) > 0))) && (
                            <div className="ds-unit-size">
                                <span className="ds-unit-size-label">{`عدد القطع في ${unitLabelOf(line)}`}</span>
                                <input
                                    className="ds-unit-size-input"
                                    inputMode="decimal"
                                    aria-label={`عدد القطع في ${unitLabelOf(line)}`}
                                    value={line.rollSize}
                                    onChange={(event) => change(line.id, { rollSize: event.target.value.replace(/[^\d.]/g, '') })}
                                    placeholder="0"
                                />
                            </div>
                        )}
                        <label className="ds-field">
                            <span className="ds-field-label">{`${priceLabel} (${unitLabelOf(line)})`}</span>
                            <input className="ds-input" inputMode="decimal" value={kind === 'wholesale' ? line.wholesale : line.retail} onChange={(event) => change(line.id, kind === 'wholesale' ? { wholesale: event.target.value } : { retail: event.target.value })} placeholder="0" />
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">خصم %</span>
                            <input className="ds-input" inputMode="decimal" value={line.discount} onChange={(event) => change(line.id, { discount: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                        </label>
                        {Number(line.qty) > 0 && priceOf(line) > 0 && (
                            <div className="ds-line-calc">
                                <span className="ds-line-money">
                                    <b>{`${Number(line.qty)} ${unitLabelOf(line)}`}</b>
                                    <i>×</i>
                                    <b>{`${money(netPriceOf(line))} ج.م`}</b>
                                    <i>=</i>
                                    <b className="is-sum">{`${money(totalOf(line))} ج.م`}</b>
                                </span>
                                {unitSizeOf(line) > 1 ? (
                                    <span className="ds-line-pieces">{money(lineUnits(line))}</span>
                                ) : line.qtyMode === 'piece' ? null : (
                                    line.name.trim() && (
                                        <p className="ds-line-warn" role="alert">{`القطع مش محسوبة: اكتب «عدد القطع في ${unitLabelOf(line)}» الأول، لأن المخزون بيتحرك بالقطع.`}</p>
                                    )
                                )}
                            </div>
                        )}
                        <div className="ds-line-total">
                            <span>إجمالي الصنف</span>
                            <b dir="ltr">{money(totalOf(line))} ج.م</b>
                            {lineDiscountOf(line) > 0 && <small className="ds-line-dsc">{`السعر بعد الخصم ${money(netPriceOf(line))} ج.م`}</small>}
                        </div>
                        {line.name.trim() && priceOf(line) <= 0 && (
                            <p className="ds-line-warn" role="alert">{priceLabel} ناقص للصنف ده. اكتبه عشان السطر يتحسب.</p>
                        )}
                    </div>
                    <button type="button" className="ds-more-toggle is-sm" onClick={() => setMoreOpen((prev) => ({ ...prev, [line.id]: !prev[line.id] }))} aria-expanded={!!moreOpen[line.id]}>
                        <span>{moreOpen[line.id] ? 'اخفي التفاصيل' : 'تفاصيل الصنف (الكود، الوحدة)'}</span>
                        <b aria-hidden="true">{moreOpen[line.id] ? '▴' : '▾'}</b>
                    </button>
                    {moreOpen[line.id] && (
                        <div className="ds-more-panel">
                    {products.length > 0 && (
                        <ProductPicker
                                id={`ds-product-${line.id}`}
                                products={products}
                                value={line.name}
                                onPick={(name) => pickProduct(line.id, name)}
                                emptyLabel="اختار صنف من القايمة"
                            />
                    )}
                    <div className="ds-grid-2">
                        <label className="ds-field">
                            <span className="ds-field-label">الكود</span>
                            <input className="ds-input" value={line.code} onChange={(event) => change(line.id, { code: event.target.value })} placeholder="A-120" />
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">الوحدة</span>
                            <input className="ds-input" value={line.unit} onChange={(event) => change(line.id, { unit: event.target.value })} placeholder="قطعة" />
                        </label>
                    </div>
                    {line.name.trim() !== '' && (
                        <label className="ds-field">
                            <span className="ds-field-label">الحد الأدنى في المخزون</span>
                            <input
                                className="ds-input"
                                inputMode="numeric"
                                value={line.min ?? ''}
                                onChange={(event) => change(line.id, { min: event.target.value.replace(/[^\d.]/g, '') })}
                                onBlur={() => {
                                    const saved = saveMinForProduct(line.name.trim(), line.code.trim(), String(line.min ?? ''));
                                    if (saved) setNote(`الحد الأدنى لـ "${saved}" بقى ${line.min} في المخزون.`);
                                }}
                                placeholder={minOfProduct(line.name) || '5'}
                            />
                            <p className="ds-field-hint">عدد التنبيه في المخزون. المتاح والأسعار مايتغيروش.</p>
                        </label>
                    )}
                        </div>
                    )}
                </div>
            ))}

            <div className="ds-actions">
                <button type="button" className="ds-add-btn ds-add-line" onClick={addLine}><Icon name="plus" size={18} /><span>أضف صنف تاني للفاتورة</span></button>
            </div>
            {products.length === 0 && (
                <p className="ds-hint">لو ضفت أصنافك من تاب قايمة الأسعار، هتختارها هنا من قايمة جاهزة والكود والوحدة والسعرين ييجوا لوحدهم.</p>
            )}

                        <div className="ds-sum">
                <div className="ds-sum-row">
                    <span>قيمة الفاتورة</span>
                    <b dir="ltr">{money(subtotal)} ج.م</b>
                </div>
                {piecesKnown && (
                    <div className="ds-sum-row">
                        <span>إجمالي القطع</span>
                        <b dir="ltr">{money(piecesTotal)}</b>
                    </div>
                )}
                <div className="ds-sum-row ds-sum-in ds-sum-add">
                    <label htmlFor="ds-return-discount">خصم مرتجع</label>
                    <input id="ds-return-discount" className="ds-input ds-input-sm" inputMode="decimal" value={discountDraft} onChange={(event) => setDiscountDraft(event.target.value)} placeholder="0" />
                    <button type="button" className="ds-sum-addbtn" onClick={addReturnDiscount}>أضف</button>
                    <b dir="ltr">{money(discountValue)} ج.م</b>
                </div>
                <p className="ds-sum-hint">{`خصومات السطور ${money(lineDiscountTotal)} ج.م + خصم الفاتورة ${money(extraDiscount)} ج.م. اكتب المبلغ ودوس «أضف» — الخصم بيقلل الباقي على العميل.`}</p>
                {discountNote && <p className="ds-sum-note">{discountNote}</p>}
                {extraDiscount > 0 && (
                    <button type="button" className="ds-link-btn ds-sum-clear" onClick={() => { setReturnDiscount(0); setDiscountDraft(''); setDiscountNote(''); }}>امسح خصم الفاتورة</button>
                )}
                <div className="ds-sum-row ds-sum-net">
                    <span>قيمة بعد الخصم</span>
                    <b dir="ltr">{money(net)} ج.م</b>
                </div>
                <div className={`ds-sum-row ds-sum-prev${prevBalance > 0 ? '' : ' is-quiet'}`}>
                    <span>الرصيد السابق</span>
                    <b dir="ltr">{money(prevBalance)} ج.م</b>
                </div>
                <div className="ds-sum-row ds-sum-in">
                    <label htmlFor="ds-paid">المدفوع (ج.م)</label>
                    <input id="ds-paid" className="ds-input ds-input-sm" inputMode="decimal" value={paid} onChange={(event) => setPaid(event.target.value)} placeholder="0" />
                    <b dir="ltr">{money(paidValue)} ج.م</b>
                </div>
                <div className="ds-sum-row ds-sum-due">
                    <span>الباقي</span>
                    <b dir="ltr">{money(grandDue)} ج.م</b>
                </div>
            </div>
            <p className="ds-hint">{`الحساب بيتجمع لوحده: الكمية × سعر ${kindShort(kind)} لكل سطر، والخصم بالنسبة، وبعدها الرصيد السابق. الباقي بعد المدفوع هو اللي بيترحّل رصيد سابق على الفاتورة الجديدة.`}</p>

            {stockIssues.length > 0 && (
                <p className="ds-warn">
                    {`⚠️ الكمية أكتر من المتاح — ${stockIssues.join(' · ')}. عدّل الكمية قبل الحفظ.`}
                </p>
            )}
            <div className="ds-save-row">
                <button type="button" className="ds-save-green" onClick={save}>حفظ الفاتورة</button>
                <span className="ds-save-note">{note || 'الحفظ بياخد الرقم اللي بعده (INV-سنة-رقم) وبيحط الفاتورة في القايمة تحت.'}</span>
            </div>
        </SectionCard>
    );
}

export function SavedInvoices({ onOpen, extra }: { onOpen: (invoice: SavedInvoice) => void; extra: SavedInvoice[] }) {
    const items = useLiveItems('invoices');
    const [query, setQuery] = useState('');
    const stored = items.map((item, index) => parseInvoice(item, index));
    const storedNumbers = stored.map((inv) => inv.number);
    const invoices = [...extra.filter((inv) => storedNumbers.indexOf(inv.number) === -1), ...stored].filter((inv) => !inv.quick);
    const q = norm(query);
    // الأحدث فوق: تاريخ الفاتورة تنازلي، ورقم الفاتورة تنازلي لو نفس اليوم — نفس ترتيب شاشة المبيعات
    const shown = (q
        ? invoices.filter((inv) => norm([inv.number, inv.customer, inv.date, kindShort(inv.kind), inv.net, inv.rep].join(' ')).indexOf(q) !== -1)
        : invoices
    ).slice().sort(SALES_ORDER);

    return (
        <SectionCard
            title="الفواتير"
            chip={q ? `${shown.length} من ${invoices.length}` : `${invoices.length} فاتورة`}
            lead="كل فاتورة بتتحفظ هنا برقمها INV-سنة-رقم، وتفتحها تاني وتطبعها في أي وقت."
        >
            <SearchPanel
                label="ابحث في الفواتير"
                placeholder="رقم الفاتورة أو اسم العميل"
                value={query}
                onChange={setQuery}
                shown={shown.length}
                total={invoices.length}
                variant="nav"
                />
            {invoices.length === 0 && <EmptyHint text="لسه مفيش فواتير. اعمل فاتورة من الفورم اللي فوق واضغط حفظ الفاتورة، وهتلاقيها هنا برقمها." />}
            {invoices.length > 0 && shown.length === 0 && <EmptyHint text="مفيش فاتورة بالكلمة دي. جرب رقم أو اسم تاني." />}
            <div className="ds-inv-list">
                {shown.map((inv) => (
                    <button type="button" className="ds-inv-card" key={inv.id || inv.number} onClick={() => onOpen(inv)}>
                        <span className="ds-inv-no" dir="ltr">{inv.number || '—'}</span>
                        <span className="ds-inv-main">
                            <b>{inv.customer}</b>
                            <small>{inv.dateText} · {kindShort(inv.kind)} · {inv.lines.length || '—'} صنف{inv.rep ? ` · ${inv.rep}` : ''}</small>
                        </span>
                        <span className="ds-inv-net" dir="ltr">{money(inv.net)} ج.م</span>
                    </button>
                ))}
            </div>
        </SectionCard>
    );
}

export const kindText = (kind: string) => (kind === 'purchase' ? 'فاتورة مشتريات' : kind === 'wholesale' ? 'بيع جملة' : 'بيع قطاعي');

export const nextOrderNumber = (rows: Item[]) => {
    const numbers = rows
        .map((row) => /طلب\s*(\d+)/.exec(String(row.title ?? '')))
        .filter((match) => !!match)
        .map((match) => Number(match![1]))
        .filter((value) => value > 0);
    return (numbers.length > 0 ? Math.max(...numbers) : 1041) + 1;
};

export function OrdersPage() {
    const [kind, setKind] = useState('retail');
    const [opened, setOpened] = useState<SavedInvoice | null>(null);
    const [justSaved, setJustSaved] = useState<SavedInvoice[]>([]);
    return (
        <>
            <InvoiceBuilder
                kind={kind}
                onKindChange={setKind}
                onSaved={(invoice) => {
                    setJustSaved((current) => [invoice, ...current]);
                    setOpened(invoice);
                }}
            />

            <SavedInvoices extra={justSaved} onOpen={setOpened} />

            <LiveListSection
                title="الطلبيات"
                chipWord="طلب"
                lead="سطر لكل طلب: العميل، والمنتجات والكميات في الوصف، والإجمالي في خانة السعر. علّم عليه لما يتسلّم."
                collection="orders"
                label="ابحث في الطلبيات"
                placeholder="رقم الطلب أو اسم العميل"
                emptyText="لسه مفيش طلبيات. كل طلب توصله بيتسجل هنا بحالته."
                checks
                nav
            />

            {opened && <InvoiceSheet invoice={opened} onClose={() => setOpened(null)} />}
        </>
    );
}

export default OrdersPage;
