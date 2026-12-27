import React, { useState } from 'react';

import { CompactInvoiceRow, CustomerPicker, EmptyHint, Icon, InvoiceSheet, Kpi, NO_BRIDGE_NOTE, PAYMENTS, ProductPicker, ProductSuggest, SearchPanel, SectionCard, buildStockIndex, canSaveToFile, stockPiecesFor, detailWithCost, invStamp, invoiceEditsFor, lineUnitCount, lineUnits, money, norm, parseInvoice, parseProduct, pieceLabelOf, productAvailable, productParts, purchaseInvoices, stockDetailWith, stockQty, stockRowFor, supplierLedger, supplierPayments, takeStockOut, todayParts, unitLabelOf, unitSizeOf, useLiveItems } from '../shared';

import type { DraftLine, Item, SavedInvoice } from '../shared';

import { removeRowsWhere } from '../store';

import { syncNow } from '../sync';

export function PurchaseInvoiceBuilder({ onSaved, editing, onCancelEdit }: { onSaved: (invoice: SavedInvoice) => void; editing?: SavedInvoice | null; onCancelEdit?: () => void }) {
    const [supplier, setSupplier] = useState('');
    const [phone, setPhone] = useState('');
    const [address, setAddress] = useState('');
    const [payment, setPayment] = useState(PAYMENTS[0]);
    const [lines, setLines] = useState<DraftLine[]>([{ id: 1, name: '', code: '', unit: '', section: '', qty: '1', wholesale: '', retail: '', pack: '', qtyMode: 'piece', rollSize: '', discount: '', note: '' }]);
    const [nextId, setNextId] = useState(2);
    const [moreOpen, setMoreOpen] = useState<Record<number, boolean>>({});
    const [supMore, setSupMore] = useState(false);
    const [openLine, setOpenLine] = useState<number>(1);
    const [additions, setAdditions] = useState('');
    const [paid, setPaid] = useState('');
    // خصم مرتجع على الفاتورة كلها: بيتزود بزر «أضف» زي المدفوع للمورد
    const [returnDiscount, setReturnDiscount] = useState(0);
    const [discountDraft, setDiscountDraft] = useState('');
    const [discountNote, setDiscountNote] = useState('');
    const [note, setNote] = useState('');
    const [lineNote, setLineNote] = useState('');
    const suppliers = useLiveItems('suppliers');
    const products = useLiveItems('products');
    const saved = useLiveItems('purchases');
    const payLive = useLiveItems('payments');
    const stockRows = useLiveItems('stock');
    const categoryItems = useLiveItems('categories');
    const [newFor, setNewFor] = useState(0);
    const [invoiceSection, setInvoiceSection] = useState('');
    const [newTop, setNewTop] = useState(false);
    const [newDraft, setNewDraft] = useState<{ name: string; code: string; unit: string; section: string; cost: string; wholesale: string; retail: string; qty: string }>({ name: '', code: '', unit: '', section: '', cost: '', wholesale: '', retail: '', qty: '1' });
    // المورد هو القسم: الصنف الجديد بينزل في قسم بنفس اسم المورد اللي على الفاتورة
    const sectionForNew = supplier.trim();
    // نطاق البحث في الفاتورة: اسم المورد + الأقسام المسجلة عليه + أي قسم اسمه زي اسمه أو بيبدأ باسمه
    // (زي «الزفتاوي» اللي أقسامه «الزفتاوي عادي» و«الزفتاوي بيانو»: يظهر أصنافهم مع بعض)
    const supplierScope = React.useMemo(() => {
        const row = suppliers.find((item) => norm(String(item.title ?? '')) === norm(supplier));
        const listed = String(row?.detail ?? '').split('أقسام:')[1] || '';
        const extra = listed.split(/[،·+]/).map((entry) => entry.trim()).filter(Boolean);
        const name = norm(supplier);
        const related: string[] = [];
        if (name) {
            for (const item of products) {
                const section = String(productParts(item).section ?? '').trim();
                if (!section) continue;
                const key = norm(section);
                if (key !== name && !key.startsWith(`${name} `)) continue;
                if (!related.some((entry) => norm(entry) === key)) related.push(section);
            }
        }
        // من غير تكرار: القسم اللي مكتوب في سطر المورد ومتطابق بالاسم مايتكررش
        const out: string[] = [];
        const push = (value: string) => {
            const clean = value.trim();
            if (!clean) return;
            if (!out.some((entry) => norm(entry) === norm(clean))) out.push(clean);
        };
        push(supplier);
        extra.forEach(push);
        related.forEach(push);
        // اسم المورد نفسه بنسيبه في الأول بس لو فيه قسم بالاسم ده، وإلا مش هنحتاجه
        return out.filter((entry, index) => index > 0 || related.some((section) => norm(section) === norm(entry)) || extra.length === 0);
    }, [supplier, suppliers, products]);
    const rememberSection = (name: string) => {
        if (!name) return;
        try { localStorage.setItem('abbasi-last-section', name); } catch (error) { /* ignore */ }
    };
    const sections = React.useMemo(() => {
        const out: string[] = [];
        for (const item of categoryItems) { const name = String(item.title ?? '').trim(); if (name && !out.includes(name)) out.push(name); }
        for (const item of products) { const part = productParts(item).section; if (part && !out.includes(part)) out.push(part); }
        return out;
    }, [categoryItems, products]);

    React.useEffect(() => {
        if (!editing) return;
        setSupplier(editing.supplier || editing.customer || '');
        setPhone(editing.phone || '');
        setAddress(editing.address || '');
        setPayment(editing.payment || PAYMENTS[0]);
        setPaid(editing.paid ? String(editing.paid) : '');
        setReturnDiscount(Number(editing.returnDiscount) || 0);
        setDiscountDraft('');
        setDiscountNote('');
        setAdditions(editing.additions ? String(editing.additions) : '');
        const next = editing.lines.map((line, index) => ({
            id: index + 1,
            name: line.name || '',
            code: line.code || '',
            unit: line.unit || '',
            section: line.section || '',
            qty: String(line.unitQty ?? line.qty ?? 1),
            wholesale: String(line.unitPrice ?? line.wholesale ?? ''),
            retail: '',
            pack: line.packSize ? String(line.packSize) : '',
            qtyMode: 'piece' as const,
            rollSize: '',
            discount: line.discount ? String(line.discount) : '',
            note: line.note || '',
        }));
        setLines(next.length ? next : [{ id: 1, name: '', code: '', unit: '', section: '', qty: '1', wholesale: '', retail: '', pack: '', qtyMode: 'piece', rollSize: '', discount: '', note: '' }]);
        setNextId(next.length + 1);
        setOpenLine(next.length ? next[0].id : 1);
        setNote('');
    }, [editing && editing.id]);

    // سعر التكلفة اللي جاي من الصنف نفسه (السعر الفعلي) — مبيغطيش على رقم كتبه هو
    const autoCost = React.useRef<Record<number, string>>({});
    const storedCostOf = (name: string) => {
        const product = products.find((row) => norm(String(row.title ?? '')) === norm(name));
        if (!product) return '';
        return String(productParts(product).cost || '').trim();
    };
    const costPatch = (line: DraftLine, name: string) => {
        const stored = storedCostOf(name);
        if (!stored) return {};
        const current = String(line.wholesale ?? '').trim();
        const auto = autoCost.current[line.id];
        if (current === '' || (auto !== undefined && current === auto)) {
            autoCost.current[line.id] = stored;
            return { wholesale: stored };
        }
        return {};
    };
    const change = (id: number, patch: Partial<DraftLine>) =>
        setLines((current) => current.map((line) => {
            if (line.id !== id) return line;
            const next = { ...line, ...patch };
            if (patch.name !== undefined && patch.wholesale === undefined) {
                const filled = costPatch(line, patch.name);
                if (filled.wholesale !== undefined) next.wholesale = filled.wholesale;
            }
            return next;
        }));
    const addLine = () => {
        setLines((current) => [...current, { id: nextId, name: '', code: '', unit: '', section: '', qty: '1', wholesale: '', retail: '', pack: '', qtyMode: 'piece', rollSize: '', discount: '', note: '' }]);
        setOpenLine(nextId);
        setNextId(nextId + 1);
    };
    const removeLine = (id: number) => setLines((current) => (current.length === 1 ? current : current.filter((line) => line.id !== id)));

    // «حفظ الصنف» جوه استمارة «صنف جديد»: يضيفه للقايمة لو جديد، ويثبّته في أصناف الفاتورة، ويفضي الاستمارة للي بعده
    const commitNewProduct = (line: DraftLine) => {
        const cleanName = newDraft.name.trim();
        if (!cleanName) { setLineNote('اكتب اسم الصنف الأول.'); return; }
        const qty = (newDraft.qty || '').trim();
        if (!(Number(qty) > 0)) { setLineNote(`اكتب الكمية للصنف "${cleanName}".`); return; }
        const cost = newDraft.cost.trim();
        if (!(Number(cost) > 0)) { setLineNote(`اكتب سعر الشراء للصنف "${cleanName}".`); return; }
        const code = newDraft.code.trim();
        const unit = newDraft.unit.trim();
        const section = sectionForNew.trim();
        const wholesale = newDraft.wholesale.trim();
        const retail = newDraft.retail.trim();
        const exists = products.some((row) => norm(String(row.title ?? '')) === norm(cleanName));
        if (!exists) {
            const edits = invoiceEditsFor('products');
            if (!edits) { setLineNote('مش قادر أضيف الصنف دلوقتي. جرب تاني.'); return; }
            const detail = [code, unit, section ? `تصنيف ${section}` : '', wholesale ? `جملة ${wholesale}` : '', cost ? `شراء ${cost}` : ''].filter(Boolean).join(' · ');
            try {
                edits.add({ title: cleanName, detail, price: retail });
            } catch (error) {
                setLineNote('مش قادر أضيف الصنف. جرب تاني.');
                return;
            }
            rememberSection(section);
        }
        change(line.id, { name: cleanName, code, unit, section, wholesale: cost, qty });
        setLineNote(`اتحفظ "${cleanName}" في أصناف الفاتورة: ${Number(qty)} × ${money(Number(cost))} = ${money(Number(qty) * Number(cost))} ج.م. اكتب الصنف اللي بعده.`);
        setNewDraft({ name: '', code: '', unit: 'وحدة', section: '', cost: '', wholesale: '', retail: '', qty: '1' });
        addLine();
    };

    // «حفظ الصنف»: بيثبّت السطر اللي في الاستمارة في أصناف الفاتورة اللي فوق، ويفتح استمارة فاضية للي بعده
    const commitLine = (line: DraftLine) => {
        const name = line.name.trim();
        if (!name) { setLineNote('اكتب اسم الصنف الأول.'); return; }
        if (!(Number(line.qty) > 0)) { setLineNote(`اكتب الكمية للصنف "${name}".`); return; }
        if (!(priceOf(line) > 0)) { setLineNote(`اكتب ${priceLabel} للصنف "${name}".`); return; }
        if (!(unitSizeOf(line) > 0)) { setLineNote(`اكتب عدد القطع في ${unitLabelOf(line)} للصنف "${name}".`); return; }
        setLineNote(`اتحفظ "${name}" في أصناف الفاتورة: ${Number(line.qty)} × ${money(netPriceOf(line))} = ${money(totalOf(line))} ج.م. اكتب الصنف اللي بعده.`);
        addLine();
    };

    const pickSupplier = (name: string) => {
        setSupplier(name);
        const row = suppliers.find((item) => String(item.title ?? '') === name);
        const meta = supplierParts(row);
        if (meta.phone) setPhone(meta.phone);
        if (meta.area) setAddress(meta.area);
    };

    const pickProduct = (id: number, name: string) => {
        const product = products.find((row) => String(row.title ?? '') === name);
        const parts = productParts(product);
        change(id, { name, code: parts.code, unit: parts.unit, section: parts.section, pack: parts.pack });
        if (parts.section) rememberSection(parts.section);
    };

    const pickTopProduct = (name: string) => {
        const product = products.find((row) => String(row.title ?? '') === name);
        const parts = productParts(product);
        const target = lines.find((line) => line.id === openLine) || lines[lines.length - 1];
        if (!target) return;
        change(target.id, { name, code: parts.code, unit: parts.unit, section: parts.section, pack: parts.pack, ...costPatch(target, name) });
    };
    const topLine = lines.find((line) => line.id === openLine) || lines[lines.length - 1];

    const priceLabel = 'السعر الفعلي';
    const priceOf = (line: DraftLine) => Number(line.wholesale) || 0;
    const lineDiscountOf = (line: DraftLine) => Math.min(100, Math.max(0, Number(line.discount) || 0));
    const netPriceOf = (line: DraftLine) => Math.round(priceOf(line) * (1 - lineDiscountOf(line) / 100) * 100) / 100;
    const unitCountOf = (line: DraftLine) => Number(line.qty) || 0;
    const totalOf = (line: DraftLine) => unitCountOf(line) * netPriceOf(line);
    const gross = lines.reduce((sum, line) => sum + unitCountOf(line) * priceOf(line), 0);
    const lineDiscountValue = lines.reduce((sum, line) => sum + unitCountOf(line) * (priceOf(line) - netPriceOf(line)), 0);
    const subtotal = Math.round(gross * 100) / 100;
    const additionsValue = Math.max(0, Number(additions) || 0);
    const lineDiscountTotal = Math.round(lineDiscountValue * 100) / 100;
    // خصم الفاتورة (مرتجع) بيتحسب مرة واحدة بس: فوق خصومات السطور، ومش بيتحسب مرتين
    const discountCap = Math.max(0, Math.round((subtotal - lineDiscountTotal + additionsValue) * 100) / 100);
    const extraDiscount = Math.min(discountCap, Math.max(0, Math.round(returnDiscount * 100) / 100));
    const discountValue = Math.round((lineDiscountTotal + extraDiscount) * 100) / 100;
    const net = Math.round((subtotal - discountValue + additionsValue) * 100) / 100;
    // وانت بتعدّل فاتورة: الرصيد السابق بيتحسب من غير الفاتورة نفسها، عشان ماتتحسبش مرتين
    const ledgerInvoices = purchaseInvoices(saved).filter((inv) => !editing || String(inv.id) !== String(editing.id));
    const prevLedger = supplierLedger(ledgerInvoices, supplierPayments(payLive), supplier.trim());
    const prevBalance = prevLedger.balance;
    const netWithPrev = net + prevBalance;
    const paidValue = Math.min(netWithPrev, Math.max(0, Number(paid) || 0));
    const grandDue = Math.max(0, prevBalance + net - paidValue);
    const addReturnDiscount = () => {
        const amount = Math.round((Number(discountDraft) || 0) * 100) / 100;
        if (amount <= 0) { setDiscountNote('اكتب مبلغ الخصم الأول وبعدها دوس «أضف».'); return; }
        const next = Math.min(discountCap, Math.round((extraDiscount + amount) * 100) / 100);
        setReturnDiscount(next);
        setDiscountDraft('');
        setDiscountNote(next > extraDiscount ? `اتضاف خصم مرتجع ${money(next - extraDiscount)} ج.م على الفاتورة.` : 'الخصم وصل لحد قيمة الفاتورة، مش هيزيد عنها.');
    };
    const ready = lines.filter((line) => line.name.trim() && priceOf(line) > 0);
    const missingPrice = lines.filter((line) => line.name.trim() && priceOf(line) <= 0);
    const piecesKnown = ready.length > 0 && ready.every((line) => unitSizeOf(line) > 0);
    const piecesTotal = Math.round(ready.reduce((sum, line) => sum + lineUnits(line), 0) * 100) / 100;

    // المخزون قبل الفاتورة وبعدها: نفس حساب المخزون الموحّد، وبيتحدّث وانت بتكتب
    const availability = React.useMemo(() => {
        const index = buildStockIndex(products, stockRows);
        const byName = new Map<string, { qty: number; available: boolean }>();
        const byCode = new Map<string, { qty: number; available: boolean }>();
        let before = 0;
        for (const item of products) {
            const row = parseProduct(item);
            const hit = stockRowFor(index, row);
            const qty = stockQty(hit);
            const ok = productAvailable(row, hit, qty);
            if (ok) before += 1;
            const state = { qty, available: ok };
            const nameKey = norm(row.title);
            if (nameKey && !byName.has(nameKey)) byName.set(nameKey, state);
            const codeKey = String(row.code ?? '').trim();
            if (codeKey && !byCode.has(codeKey)) byCode.set(codeKey, state);
        }
        const gained = new Set<string>();
        let incoming = 0;
        for (const line of lines) {
            const name = String(line.name ?? '').trim();
            if (!name) continue;
            const pieces = lineUnits(line);
            if (!(pieces > 0)) continue;
            const codeKey = String(line.code ?? '').trim();
            const state = (codeKey ? byCode.get(codeKey) : undefined) ?? byName.get(norm(name));
            const key = norm(name) || codeKey;
            incoming += pieces;
            if (!state) { gained.add(`new:${key}`); continue; }
            if (!state.available && state.qty + pieces > 0) gained.add(`old:${key}`);
        }
        const piecesBefore = stockPiecesFor(index, products, stockRows);
        return { before, after: before + gained.size, gained: gained.size, piecesBefore, piecesAfter: piecesBefore + incoming, incoming };
    }, [products, stockRows, lines]);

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
        if (!supplier.trim()) {
            setNote('اختار المورد اللي جالك منه الصنف الأول.');
            return;
        }
        const { date, dateText, year } = todayParts();
        const prefix = `PUR-${year}-`;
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
            customer: supplier.trim(),
            supplier: supplier.trim(),
            direction: 'purchase',
            phone: phone.trim(),
            address: address.trim(),
            rep: '',
            payment,
            kind: 'purchase',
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
                retail: 0,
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
        };
        const editingId = editing ? editing.id : '';
        const finalInvoice: SavedInvoice = editing ? { ...invoice, id: editing.id, number: editing.number, date: editing.date, dateText: editing.dateText } : invoice;
        const props: Item = {
            title: `${finalInvoice.number} — ${finalInvoice.supplier}`,
            detail: `${finalInvoice.dateText} · فاتورة مشتريات · ${finalInvoice.lines.length} صنف`,
            price: `${money(net)} ج.م`,
            badge: 'مشتريات',
            done: false,
            data: JSON.stringify(finalInvoice),
        };
        try {
            const edits = invoiceEditsFor('purchases');
            if (!edits) throw new Error('no live edits api');
            if (editingId) edits.update(editingId, props);
            else edits.add(props);
        } catch (error) {
            setNote(`مش قادر أحفظ فاتورة المشتريات: ${String(error)}`);
            return;
        }
        // أي صنف في الفاتورة اسمه مش في القايمة: بيتعمل صنف جديد في قسم المورد
        let createdProducts = 0;
        const productEdits = invoiceEditsFor('products');
        if (productEdits) {
            const seen = new Set<string>();
            for (const line of finalInvoice.lines) {
                const name = String(line.name || '').trim();
                if (!name || seen.has(norm(name))) continue;
                seen.add(norm(name));
                if (products.some((item) => norm(String(item.title ?? '')) === norm(name))) continue;
                const section = String(line.section || sectionForNew).trim();
                const code = String(line.code || '').trim();
                const unit = String(line.unit || '').trim();
                const cost = line.wholesale ? String(line.wholesale) : '';
                const detail = [code, unit, section ? `تصنيف ${section}` : '', cost ? `شراء ${cost}` : ''].filter(Boolean).join(' · ');
                try { productEdits.add({ title: name, detail, price: '' }); createdProducts += 1; } catch (error) { /* stays as is */ }
            }
        }
        let stockNotes: string[] = [];
        if (editing) {
            // التعديل: بنفرق الكمية القديمة من الجديدة بدل ما نزوّد الكل تاني
            const oldLines = editing.lines.map((line) => ({ name: line.name || '', code: line.code || '', qty: lineUnits(line) }));
            const newLines = finalInvoice.lines.map((line) => ({ name: line.name || '', code: line.code || '', qty: lineUnits(line) }));
            const removed = oldLines.filter((old) => !newLines.some((line) => norm(line.name) === norm(old.name)));
            stockNotes = adjustStock(oldLines, newLines, stockRows);
            clearPurchaseCost(removed, products);
        } else {
            stockNotes = addStock(finalInvoice.lines, stockRows);
        }
        const costNotes = applyPurchaseCost(finalInvoice.lines, products);
        setNote(`${editing ? 'اتعدلت' : 'اتحفظت'} فاتورة المشتريات ${finalInvoice.number}.${createdProducts ? ` اتضاف ${createdProducts} صنف جديد في القايمة تحت قسم ${sectionForNew}.` : ''}${stockNotes.length ? ` المخزون: ${stockNotes.join(' · ')}.` : ''}${costNotes.length ? ` أسعار الشراء اتكتبت على ${costNotes.length} صنف.` : ''}`);
        setLineNote('');
        setSupplier('');
        setPhone('');
        setAddress('');
        setPayment(PAYMENTS[0]);
        setLines([{ id: 1, name: '', code: '', unit: '', section: '', qty: '1', wholesale: '', retail: '', pack: '', qtyMode: 'piece', rollSize: '', discount: '', note: '' }]);
        setNextId(2);
        setOpenLine(1);
        setPaid('');
        setAdditions('');
        setReturnDiscount(0);
        setDiscountDraft('');
        setDiscountNote('');
        onSaved(finalInvoice);
        if (onCancelEdit) onCancelEdit();
    };

    const newProductForm = (line: DraftLine) => (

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
                                    <label className="ds-field">
                                        <span className="ds-field-label">الكمية</span>
                                        <input className="ds-input" inputMode="decimal" value={newDraft.qty} onChange={(event) => setNewDraft({ ...newDraft, qty: event.target.value.replace(/[^\d.]/g, '') })} placeholder="1" />
                                        <p className="ds-field-hint">الكمية اللي جات في الفاتورة. هتنزل على السطر وتتحسب في المخزون.</p>
                                    </label>
                                    <div className="ds-grid-2">
                                        <label className="ds-field">
                                            <span className="ds-field-label">سعر الشراء</span>
                                            <input className="ds-input" inputMode="decimal" value={newDraft.cost} onChange={(event) => setNewDraft({ ...newDraft, cost: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                                            <p className="ds-field-hint">اللي انت شاري بيه من المورد.</p>
                                        </label>
                                        <label className="ds-field">
                                            <span className="ds-field-label">سعر الجملة</span>
                                            <input className="ds-input" inputMode="decimal" value={newDraft.wholesale} onChange={(event) => setNewDraft({ ...newDraft, wholesale: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                                            <p className="ds-field-hint">السعر اللي بتبيعه بيه للتاجر.</p>
                                        </label>
                                    </div>
                                    <label className="ds-field">
                                        <span className="ds-field-label">سعر القطاعي</span>
                                        <input className="ds-input" inputMode="decimal" value={newDraft.retail} onChange={(event) => setNewDraft({ ...newDraft, retail: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                                        <p className="ds-field-hint">السعر اللي بتبيعه بيه للزبون في المحل.</p>
                                    </label>
                                    <p className="ds-hint">{`هيتحط في قسم: ${sectionForNew || 'اختار المورد الأول'} — قسم المورد اللي على الفاتورة.`}</p>
                                    <div className="ds-save-row is-form-end">
                                        <button type="button" className="ds-save-gold" onClick={() => commitNewProduct(line)}>حفظ الصنف</button>
                                        <button
                                            type="button"
                                            className="ds-save-gold"
                                            onClick={() => {
                                                const cleanName = newDraft.name.trim();
                                                if (!cleanName) { setNote('اكتب اسم الصنف الجديد.'); return; }
                                                const edits = invoiceEditsFor('products');
                                                if (!edits) { setNote('مش قادر أضيف الصنف دلوقتي. جرب تاني.'); return; }
                                                const code = newDraft.code.trim();
                                                const unit = newDraft.unit.trim();
                                                const section = sectionForNew.trim();
                                                const cost = newDraft.cost.trim();
                                                const wholesale = newDraft.wholesale.trim();
                                                const retail = newDraft.retail.trim();
                                                const detail = [code, unit, section ? `تصنيف ${section}` : '', wholesale ? `جملة ${wholesale}` : '', cost ? `شراء ${cost}` : ''].filter(Boolean).join(' · ');
                                                try {
                                                    edits.add({ title: cleanName, detail, price: retail });
                                                } catch (error) {
                                                    setNote('مش قادر أضيف الصنف. جرب تاني.');
                                                    return;
                                                }
                                                change(line.id, { name: cleanName, code, unit, section, wholesale: cost || line.wholesale, qty: (newDraft.qty || '1').trim() || '1' });
                                                rememberSection(section);
                                                setNote(`اتضاف "${cleanName}" في القايمة تحت قسم ${section || 'بدون قسم'}. كمّل الفاتورة واحفظها عشان الكمية تتحرك.`);
                                                setNewFor(0); setNewTop(false);
                                            }}
                                        >
                                            حفظ
                                        </button>
                                        <span className="ds-save-note">{lineNote || '«حفظ الصنف» يثبّت الصنف في أصناف الفاتورة فوق ويفضي الاستمارة للي بعده. «حفظ» يضيفه للقايمة ويكمّل في سطر الفاتورة تحت.'}</span>
                                    </div>
                                </div>
    );

    return (
        <SectionCard title="فاتورة مشتريات" lead="نفس فاتورة البيع بالظبط، بس في الاتجاه التاني: المورد مكان العميل، والسعر الفعلي مكان سعر البيع. الحفظ بيزوّد المخزون.">
            <div className="ds-kpis">
                <Kpi icon="layers" value={String(availability.before)} label={`صنف متوفر قبل الفاتورة · ${money(availability.piecesBefore)} قطعة`} />
                <Kpi
                    icon="box"
                    tone="good"
                    value={String(availability.after)}
                    label={`صنف بعد الفاتورة · ${money(availability.piecesAfter)} قطعة`}
                    sub={availability.gained > 0 || availability.incoming > 0 ? `${availability.gained > 0 ? `+${availability.gained} صنف` : ''}${availability.gained > 0 && availability.incoming > 0 ? ' · ' : ''}${availability.incoming > 0 ? `+${money(availability.incoming)} قطعة` : ''}` : 'زي ما هي'}
                />
            </div>
            <div className="ds-top-picks">
                <div className="ds-field">
                    <label className="ds-label" htmlFor="ds-supplier">المورد</label>
                    {suppliers.length > 0 ? (
                        <CustomerPicker id="ds-supplier" customers={suppliers} value={supplier} onPick={pickSupplier} emptyLabel="اختار مورد" noun="مورد" />
                    ) : (
                        <input className="ds-input" value={supplier} onChange={(event) => setSupplier(event.target.value)} placeholder="اسم المورد" />
                    )}
                    <p className="ds-field-hint">اللي انت بتشتري منه. لو مش في القايمة اكتب اسمه وبس.</p>
                </div>
                <div className="ds-field">
                    <label className="ds-label" htmlFor="ds-top-product">الصنف</label>
                    <ProductPicker id="ds-top-product" products={products} value={topLine ? topLine.name : ''} onPick={pickTopProduct} emptyLabel="اختار صنف" section={supplierScope} showQty />
                    <p className="ds-field-hint">طريقة سريعة تختار بيها الصنف بدل ما تنزل للسطر تحت.</p>
                </div>
                <button
                    type="button"
                    className={`ds-newprod-btn${newTop ? ' is-on' : ''}`}
                    onClick={() => {
                        setNewTop((v) => !v);
                        setNewDraft({ name: '', code: '', unit: 'وحدة', section: '', cost: '', wholesale: '', retail: '', qty: '1' });
                    }}
                    aria-expanded={newTop}
                >
                    <Icon name="plus" size={16} />
                    <span>{newTop ? 'اقفل' : 'صنف جديد'}</span>
                </button>
            </div>
            {newTop && topLine && newProductForm(topLine)}

            {supplier.trim() !== '' && (
                <div className={`ds-prev${prevBalance > 0 ? ' is-due' : ''}`}>
                    <span className="ds-prev-label">رصيد المورد قبل الفاتورة</span>
                    <span className="ds-prev-src">{prevLedger.last ? `من ${prevLedger.last.number}` : 'أول فاتورة من المورد'}</span>
                    <b className="ds-prev-amt" dir="ltr">{`${money(prevBalance)} ج.م`}</b>
                    <p className="ds-sum-hint">اللي لسه عليك للمورد من الفواتير اللي فاتت، قبل الفاتورة دي.</p>
                </div>
            )}

            <button type="button" className="ds-more-toggle" onClick={() => setSupMore((v) => !v)} aria-expanded={supMore}>
                <span>{supMore ? 'اخفي بيانات المورد' : 'بيانات المورد (التليفون، المنطقة)'}</span>
                <b aria-hidden="true">{supMore ? '▴' : '▾'}</b>
            </button>
            {supMore && (
                <div className="ds-more-panel">
                    <div className="ds-grid-2">
                        <label className="ds-field">
                            <span className="ds-field-label">التليفون</span>
                            <input className="ds-input" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="01xxxxxxxxx" />
                            <p className="ds-field-hint">رقم المورد اللي بتكلمه عليه.</p>
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">المنطقة</span>
                            <input className="ds-input" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="بلطيم" />
                            <p className="ds-field-hint">المكان اللي بتستلم منه البضاعة.</p>
                        </label>
                    </div>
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
                        section={supplierScope}
                        onText={(text) => change(line.id, { name: text })}
                        onPick={(row) => change(line.id, { name: row.title, code: row.code, unit: row.unit, section: row.category, pack: row.pack, ...costPatch(line, row.title) })}
                    />
                    {line.section && <small className="ds-line-sec-under">{line.section}</small>}
                    <div className="ds-line-grid">
                        <div className="ds-field">
                            <span className="ds-field-label">الكمية</span>
                            <input className="ds-input" inputMode="decimal" value={line.qty} onChange={(event) => change(line.id, { qty: event.target.value })} />
                            <p className="ds-field-hint">عدد الوحدات اللي جالك في الفاتورة.</p>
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
                            <p className="ds-field-hint">بتعد إزاي: قطعة أو كرتونة أو لفة.</p>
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
                            <input className="ds-input" inputMode="decimal" value={line.wholesale} onChange={(event) => change(line.id, { wholesale: event.target.value })} placeholder="0" />
                            <p className="ds-field-hint">السعر الفعلي للصنف: اللي انت شاري بيه الوحدة. بييجي لوحده من الصنف، وتقدر تغيّره.</p>
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">خصم %</span>
                            <input className="ds-input" inputMode="decimal" value={line.discount} onChange={(event) => change(line.id, { discount: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                            <p className="ds-field-hint">نسبة الخصم اللي المورد عملهالك على السطر. لو مفيش، سيبه فاضي.</p>
                        </label>
                        {Number(line.qty) > 0 && priceOf(line) > 0 && (
                            <div className="ds-line-calc">
                                <span className="ds-line-money">
                                    <b>{`${Number(line.qty)}`}</b>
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
                                showQty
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
                            <button
                                type="button"
                                className="ds-link-btn"
                                onClick={() => {
                                    if (newFor === line.id) { setNewFor(0); return; }
                                    setNewFor(line.id);
                                    setNewDraft({ name: line.name, code: line.code, unit: line.unit || 'وحدة', section: line.section, cost: line.wholesale, wholesale: '', retail: '', qty: line.qty || '1' });
                                }}
                            >
                                {newFor === line.id ? 'إلغاء إضافة صنف جديد' : 'الصنف مش في القايمة؟ ضيفه جديد'}
                            </button>
                            {newFor === line.id && newProductForm(line)}
                        </div>
                    )}
                    <div className="ds-save-row is-form-end">
                        <button type="button" className="ds-save-gold" onClick={() => commitLine(line)}>حفظ الصنف</button>
                        <span className="ds-save-note">{lineNote || 'يثبّت الصنف ده في أصناف الفاتورة اللي فوق، والاستمارة بتفضل فاضية للي بعده.'}</span>
                    </div>
                </div>
            ))}

            <div className="ds-actions">
                <button type="button" className="ds-add-btn ds-add-line" onClick={addLine}><Icon name="plus" size={18} /><span>أضف صنف تاني للفاتورة</span></button>
            </div>

            <div className="ds-sum">
                <div className="ds-sum-row">
                    <span>قيمة الفاتورة</span>
                    <b dir="ltr">{money(subtotal)} ج.م</b>
                </div>
                <p className="ds-sum-hint">مجموع كل السطور قبل أي خصم.</p>
                {piecesKnown && (
                    <div className="ds-sum-row">
                        <span>إجمالي القطع</span>
                        <b dir="ltr">{money(piecesTotal)}</b>
                    </div>
                )}
                {piecesKnown && <p className="ds-sum-hint">كام قطعة داخلة المخزون من الفاتورة دي.</p>}
                <div className="ds-sum-row ds-sum-in ds-sum-add">
                    <label htmlFor="ds-pur-return">خصم مرتجع</label>
                    <input id="ds-pur-return" className="ds-input ds-input-sm" inputMode="decimal" value={discountDraft} onChange={(event) => setDiscountDraft(event.target.value)} placeholder="0" />
                    <button type="button" className="ds-sum-addbtn" onClick={addReturnDiscount}>أضف</button>
                    <b dir="ltr">{money(discountValue)} ج.م</b>
                </div>
                <p className="ds-sum-hint">{`خصومات السطور ${money(lineDiscountTotal)} ج.م + خصم الفاتورة ${money(extraDiscount)} ج.م. اكتب المبلغ ودوس «أضف» — الخصم بيقلل اللي عليك للمورد.`}</p>
                {discountNote && <p className="ds-sum-note">{discountNote}</p>}
                {extraDiscount > 0 && (
                    <button type="button" className="ds-link-btn ds-sum-clear" onClick={() => { setReturnDiscount(0); setDiscountDraft(''); setDiscountNote(''); }}>امسح خصم الفاتورة</button>
                )}
                <div className="ds-sum-row ds-sum-net">
                    <span>قيمة بعد الخصم</span>
                    <b dir="ltr">{money(net)} ج.م</b>
                </div>
                <p className="ds-sum-hint">قيمة الفاتورة بعد ما شيلنا الخصم.</p>
                <div className={`ds-sum-row ds-sum-prev${prevBalance > 0 ? '' : ' is-quiet'}`}>
                    <span>الرصيد السابق</span>
                    <b dir="ltr">{money(prevBalance)} ج.م</b>
                </div>
                <p className="ds-sum-hint">اللي كان لسه عليك للمورد من الفواتير اللي فاتت، قبل الفاتورة دي.</p>
                <div className="ds-sum-row ds-sum-in">
                    <label htmlFor="ds-pur-paid">المدفوع للمورد (ج.م)</label>
                    <input id="ds-pur-paid" className="ds-input ds-input-sm" inputMode="decimal" value={paid} onChange={(event) => setPaid(event.target.value)} placeholder="0" />
                    <b dir="ltr">{money(paidValue)} ج.م</b>
                </div>
                <p className="ds-sum-hint">اللي دفعته للمورد مع الفاتورة دي. لو مدفعتش، سيبه فاضي.</p>
                <div className="ds-sum-row ds-sum-due">
                    <span>الباقي للمورد</span>
                    <b dir="ltr">{money(grandDue)} ج.م</b>
                </div>
                <p className="ds-sum-hint">اللي هيفضل عليك للمورد بعد الفاتورة والدفع، وهو اللي بيترحّل للفاتورة اللي بعدها.</p>
            </div>
            <p className="ds-hint">الحساب زي فاتورة البيع بالظبط: الكمية × السعر الفعلي لكل سطر، والخصم بالنسبة، وبعدها رصيد المورد السابق. الباقي هو اللي بيتحسب عليه بعد كده.</p>

            <div className="ds-save-row">
                <button type="button" className="ds-save-green" onClick={save}>حفظ فاتورة المشتريات</button>
                <span className="ds-save-note">{note || 'الحفظ بياخد الرقم اللي بعده (PUR-سنة-رقم)، وبيزوّد كمية الأصناف في المخزون.'}</span>
            </div>
        </SectionCard>
    );
}


// تعديل فاتورة: بنزوّد أو ننقص المخزون بالفرق بس
export const adjustStock = (oldLines: Array<{ name: string; code: string; qty: number }>, newLines: Array<{ name: string; code: string; qty: number }>, stockRows: Item[]) => {
    const notes: string[] = [];
    const edits = invoiceEditsFor('stock');
    if (!edits) return notes;
    const names = [...new Set([...oldLines.map((l) => l.name), ...newLines.map((l) => l.name)])];
    for (const name of names) {
        if (!name.trim()) continue;
        const before = oldLines.find((l) => norm(l.name) === norm(name));
        const after = newLines.find((l) => norm(l.name) === norm(name));
        const delta = (after ? after.qty : 0) - (before ? before.qty : 0);
        if (!delta) continue;
        const code = (after && after.code) || (before && before.code) || '';
        const row = stockRows.find((item) => norm(String(item.title ?? '')) === norm(name));
        try {
            if (!row) {
                if (delta > 0) edits.add({ title: name, detail: stockDetailWith(undefined, code, delta) });
                notes.push(`${name}: ${delta > 0 ? '+' : ''}${delta}`);
                continue;
            }
            const total = Math.max(0, stockQty(row) + delta);
            edits.update(String(row.id), { detail: stockDetailWith(row, code, total) });
            notes.push(`${name}: المتاح بقى ${total}`);
        } catch (error) {
            notes.push(`${name}: المخزون ماتعدلش`);
        }
    }
    return notes;
};

// بنشيل سعر الشراء من الأصناف اللي خرجت من الفاتورة أو اتمسحت الفاتورة
export const clearPurchaseCost = (lines: Array<{ name: string; code: string }>, products: Item[]) => {
    const edits = invoiceEditsFor('products');
    if (!edits) return 0;
    const byCode = new Map<string, Item>();
    const byName = new Map<string, Item>();
    for (const product of products) {
        const parts = productParts(product);
        if (parts.code) byCode.set(norm(parts.code), product);
        const key = norm(String(product.title ?? ''));
        if (!byName.has(key)) byName.set(key, product);
    }
    let cleared = 0;
    for (const line of lines) {
        const name = String(line.name ?? '').trim();
        if (!name) continue;
        const product = (line.code ? byCode.get(norm(line.code)) : undefined) ?? byName.get(norm(name));
        if (!product) continue;
        try {
            edits.update(String(product.id), { detail: detailWithCost(product.detail, '') });
            cleared += 1;
        } catch (error) { /* يفضل زي ما هو */ }
    }
    return cleared;
};

// سعر الشراء اللي في الفاتورة بيكتب على الصنف نفسه (شراء X في وصف الصنف)
export const applyPurchaseCost = (lines: Array<{ name: string; code: string; wholesale: string; qtyMode: string; pack?: string; rollSize?: string; discount: string }>, products: Item[]) => {
    const notes: string[] = [];
    const edits = invoiceEditsFor('products');
    if (!edits) return notes;
    const byCode = new Map<string, Item>();
    const byName = new Map<string, Item>();
    for (const product of products) {
        const parts = productParts(product);
        if (parts.code) byCode.set(norm(parts.code), product);
        const key = norm(String(product.title ?? ''));
        if (!byName.has(key)) byName.set(key, product);
    }
    for (const line of lines) {
        const name = String(line.name ?? '').trim();
        if (!name) continue;
        const gross = Number(line.wholesale) || 0;
        if (!(gross > 0)) continue;
        const discount = Math.min(100, Math.max(0, Number(line.discount) || 0));
        const net = Math.round(gross * (1 - discount / 100) * 100) / 100;
        const size = unitSizeOf(line as never) || 1;
        const perUnit = Math.round((net / (line.qtyMode === 'carton' || line.qtyMode === 'roll' ? size : 1)) * 100) / 100;
        if (!(perUnit > 0)) continue;
        const product = (line.code ? byCode.get(norm(line.code)) : undefined) ?? byName.get(norm(name));
        if (!product) { notes.push(`${name}: مش موجود في القايمة`); continue; }
        try {
            edits.update(String(product.id), { detail: detailWithCost(product.detail, String(perUnit)) });
            notes.push(`${name}: ${perUnit}`);
        } catch (error) {
            notes.push(`${name}: مش قادر أحفظ`);
        }
    }
    return notes;
};

export const addStock = (lines: Array<{ name: string; qty: number; code: string }>, stockRows: Item[]) => {
    const notes: string[] = [];
    try {
        const edits = invoiceEditsFor('stock');
        if (!edits) throw new Error('no live edits api');
        lines.forEach((line) => {
            const row = stockRows.find((item) => norm(String(item.title ?? '')) === norm(line.name));
            if (!row) {
                edits.add({ title: line.name, detail: stockDetailWith(undefined, line.code, line.qty) });
                notes.push(`${line.name}: ماكانش في المخزون، عملتله سطر بالمتاح ${line.qty}`);
                return;
            }
            const total = stockQty(row) + line.qty;
            edits.update(String(row.id), { detail: stockDetailWith(row, line.code, total) });
            notes.push(`${line.name}: المتاح بقى ${total}`);
        });
    } catch (error) {
        notes.push(`المخزون ما اتزودش (${String(error)})`);
    }
    return notes;
};

// فواتير المشتريات وسداد الموردين: نفس مستندات البيع، بس في الاتجاه التاني

export const supplierParts = (row: Record<string, unknown> | undefined) => {
    const detail = String(row?.detail ?? '');
    const parts = detail.split('·').map((part) => part.trim()).filter(Boolean);
    const phonePart = parts.find((part) => part.replace(/[^\d]/g, '').length >= 9) ?? '';
    const rest = parts.filter((part) => part !== phonePart && part.indexOf('أقسام') !== 0);
    return { phone: phonePart.replace(/[^\d+]/g, ''), area: rest[0] ?? '' };
};

// تكميل أسعار الشراء الناقصة من الفواتير المحفوظة: بيكتب سعر الشراء على الصنف
// للأصناف اللي ليها سطر في فاتورة مشتريات وسعر الشراء بتاعها ناقص، ومابيلمسش أي صنف عنده سعر.
function PurchaseCostFix() {
    const invoices = useLiveItems('purchases');
    const products = useLiveItems('products');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const plan = React.useMemo(() => {
        const out: Array<{ productId: string; name: string; price: number; invoice: string }> = [];
        const seen = new Set<string>();
        for (const item of invoices) {
            let inv: SavedInvoice;
            try { inv = parseInvoice(item, 0); } catch (error) { continue; }
            for (const line of inv.lines || []) {
                const name = String(line.name || '').trim();
                if (!name) continue;
                const price = Number(line.unitPrice || line.wholesale || 0);
                if (!(price > 0)) continue;
                const product = products.find((row) => norm(String(row.title ?? '')) === norm(name));
                if (!product) continue;
                const id = String(product.id ?? '');
                if (!id || seen.has(id)) continue;
                const parts = productParts(product);
                if (Number(parts.cost) > 0) continue;
                seen.add(id);
                out.push({ productId: id, name, price, invoice: inv.number || '' });
            }
        }
        return out;
    }, [invoices, products]);
    const write = async () => {
        const edits = invoiceEditsFor('products');
        if (!edits) { setNote('مش قادر أعدّل الأصناف دلوقتي.'); return; }
        setBusy(true);
        let done = 0;
        for (const entry of plan) {
            const product = products.find((row) => String(row.id ?? '') === entry.productId);
            if (!product) continue;
            try {
                edits.update(entry.productId, { detail: detailWithCost(product.detail, String(entry.price)) });
                done += 1;
            } catch (error) { /* الصف اللي فشل بيفضل زي ما هو */ }
        }
        setBusy(false);
        setNote(done ? `اتكتب سعر شراء ${done} صنف. بنزامن دلوقتي عشان يوصل للسيرفر.` : 'مفيش حاجة اتكتبت.');
        if (done) { try { await syncNow(); setNote(`اتكتب سعر شراء ${done} صنف، واتزامن مع السيرفر.`); } catch (error) { /* المزامنة بتحاول لوحدها */ } }
    };
    if (plan.length === 0) return null;
    return (
        <SectionCard title="أسعار شراء ناقصة" chip={`${plan.length} صنف`} lead="أصناف ليها سطر في فاتورة مشتريات محفوظة وسعر الشراء بتاعها مش متسجل. الكتابة بتاخد سعر الفاتورة نفسه — من غير أي تخمين، ومش بتلمس أي صنف عنده سعر بالفعل.">
            <div className="ds-edit-actions">
                <button type="button" className="file-button" onClick={write} disabled={busy}>{busy ? 'بيكتب…' : `اكتب سعر الشراء لـ ${plan.length} صنف`}</button>
            </div>
            {note && <div className="ds-catnote">{note}</div>}
            <div className="ds-pl">
                {plan.slice(0, 30).map((entry) => (
                    <div className="ds-pl-row is-static" key={entry.productId}>
                        <span className="ds-pl-row-main">
                            <b className="ds-pl-name">{entry.name}</b>
                            <span className="ds-pl-meta"><span className="ds-pl-code">{entry.invoice}</span></span>
                        </span>
                        <span className="ds-sv-nums"><b>{`${money(entry.price)} ج.م`}</b></span>
                    </div>
                ))}
            </div>
        </SectionCard>
    );
}

export function PurchasesPage() {
    const [opened, setOpened] = useState<SavedInvoice | null>(null);
    const [editing, setEditing] = useState<SavedInvoice | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<SavedInvoice | null>(null);
    const [note, setNote] = useState('');
    const stockRows = useLiveItems('stock');
    const products = useLiveItems('products');
    const [justSaved, setJustSaved] = useState<SavedInvoice[]>([]);
    const [query, setQuery] = useState('');
    const items = useLiveItems('purchases');
    const stored = items.map((item, index) => parseInvoice(item, index));
    const numbers = stored.map((inv) => inv.number);
    const all = [...justSaved.filter((inv) => numbers.indexOf(inv.number) === -1), ...stored]
        .sort((a, b) => (invStamp(a) < invStamp(b) ? 1 : -1));
    const q = norm(query);
    const shown = q ? all.filter((inv) => norm([inv.number, inv.supplier, inv.customer, inv.dateText, inv.net].join(' ')).indexOf(q) !== -1) : all;
    return (
        <>
            <PurchaseInvoiceBuilder
                editing={editing}
                onCancelEdit={() => setEditing(null)}
                onSaved={(invoice) => {
                    setJustSaved((current) => [invoice, ...current.filter((item) => item.number !== invoice.number)]);
                    setEditing(null);
                    setOpened(invoice);
                }}
            />

            <PurchaseCostFix />

            <SectionCard
                title="فواتير المشتريات"
                chip={q ? `${shown.length} من ${all.length}` : `${all.length} فاتورة`}
                lead="كل فاتورة مشتريات بتتحفظ برقمها PUR-سنة-رقم، وبتزوّد المخزون، وتفتحها وتطبعها في أي وقت."
            >
                <SearchPanel
                    label="ابحث في فواتير المشتريات"
                    placeholder="رقم الفاتورة أو اسم المورد"
                    value={query}
                    onChange={setQuery}
                    shown={shown.length}
                    total={all.length}
                    variant="nav"
                />
                {all.length === 0 && <EmptyHint text="لسه مفيش فواتير مشتريات. سجل فاتورة من الفورم اللي فوق، وهتلاقيها هنا برقمها." />}
                {all.length > 0 && shown.length === 0 && <EmptyHint text="مفيش فاتورة بالكلمة دي. جرب رقم أو اسم تاني." />}
                <div className="ds-inv-list">
                    {shown.map((inv) => (
                        <CompactInvoiceRow
                            key={inv.id || inv.number}
                            name={inv.supplier || inv.customer}
                            amount={inv.net}
                            number={inv.number || '—'}
                            dateText={inv.dateText}
                            item={inv.lines[0]?.name ?? ''}
                            more={Math.max(0, (inv.lines?.length ?? 0) - 1)}
                            due={Number(inv.due) > 0}
                            onOpen={() => setOpened(inv)}
                            actions={(
                                <>
                                    <button
                                        type="button"
                                        className="ds-row-edit"
                                        aria-label={`تعديل ${inv.number || 'الفاتورة'}`}
                                        title="تعديل الفاتورة"
                                        onClick={() => { setEditing(inv); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                                    >
                                        <Icon name="pencil" size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        className="ds-row-del"
                                        aria-label={`حذف ${inv.number || 'الفاتورة'}`}
                                        title="حذف الفاتورة"
                                        onClick={() => setConfirmDelete(inv)}
                                    >
                                        <Icon name="trash" size={16} />
                                    </button>
                                </>
                            )}
                        />
                    ))}
                </div>
            </SectionCard>

            {editing && (
                <p className="ds-hint" role="status">{`بتعدّل فاتورة ${editing.number}. غيّر اللي محتاج تغيير واضغط حفظ، أو إلغاء التعديل.`}</p>
            )}
            {confirmDelete && (
                <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد حذف فاتورة المشتريات">
                    <div className="ds-confirm">
                        <div className="ds-confirm-icon" aria-hidden="true"><Icon name="trash" size={26} /></div>
                        <b className="ds-confirm-title">هتحذف فاتورة المشتريات دي؟</b>
                        <p className="ds-confirm-name">{`${confirmDelete.number} — ${confirmDelete.supplier || confirmDelete.customer}`}</p>
                        <p className="ds-confirm-note">هتتشال من القايمة، والكميات اللي دخلت المخزون منها هتتشال تاني، وسعر الشراء اللي جاي منها هيتشال من أصنافها.</p>
                        <div className="ds-confirm-actions">
                            <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setConfirmDelete(null)}>إلغاء</button>
                            <button
                                type="button"
                                className="ds-danger-solid"
                                onClick={() => {
                                    const target = confirmDelete;
                                    setConfirmDelete(null);
                                    if (!target.id) return;
                                    const edits = invoiceEditsFor('purchases');
                                    const rows = items as Array<Record<string, unknown>>;
                                    const direct = rows.find((row) => String(row.id ?? '') === String(target.id));
                                    let removed = 0;
                                    if (direct && direct.id && edits) {
                                        try { edits.remove(String(direct.id)); removed = 1; } catch (error) { removed = 0; }
                                    }
                                    if (!removed) {
                                        // صف قديم من غير معرّف: بنمسحه برقم الفاتورة
                                        removed = removeRowsWhere('purchases', (row) => parseInvoice(row as Item, 0).number === target.number);
                                    }
                                    clearPurchaseCost(target.lines.map((line) => ({ name: line.name || '', code: line.code || '' })), products);
                                    const stockNotes = takeStockOut(
                                        target.lines.map((line) => ({ name: line.name || '', code: line.code || '', qty: Number(line.qty) || 0 })),
                                        stockRows,
                                    );
                                    setJustSaved((current) => current.filter((item) => item.id !== target.id));
                                    setOpened(null);
                                    if (editing && editing.id === target.id) setEditing(null);
                                    setNote(`اتحذفت فاتورة المشتريات ${target.number} (${money(target.net)} ج.م).${stockNotes.length ? ` المخزون: ${stockNotes.join(' · ')}.` : ''}`);
                                }}
                            >أيوه، احذف</button>
                        </div>
                    </div>
                </div>
            )}
            {note && <p className="ds-hint" role="status">{note}</p>}
            {opened && <InvoiceSheet invoice={opened} doc="purchase" onClose={() => setOpened(null)} onDelete={() => { const target = opened; setOpened(null); setConfirmDelete(target); }} />}
        </>
    );
}

export default PurchasesPage;
