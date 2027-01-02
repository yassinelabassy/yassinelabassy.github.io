import { FileButton } from '@app/files';
import React, { useState } from 'react';

import { NavLink } from 'react-router-dom';

import { AR_MONTHS, DELETED_CHARGES, InvoiceSheet, DELETED_PAYMENTS, EmptyHint, Icon, SESSION_CHARGES, SESSION_INVOICES, SESSION_PAYMENTS, SALES_ORDER, SearchPanel, SectionCard, allCharges, allInvoices, allPayments, asText, balanceFor, chargesTotalFor, customerBalance, customerParts, customerProps, dueLabel, isLatestFor, invRef, invoiceEditsFor, matchItem, money, norm, parseInvoice, todayParts, useLiveItems } from '../shared';

import type { Charge, Item, Payment, SavedInvoice } from '../shared';

export function CustomerForm({ initial, reps, onSave, onCancel }: {
    initial?: CustomerRow;
    reps: string[];
    onSave: (value: { name: string; type: 'wholesale' | 'retail'; phone: string; area: string; rep: string }) => void;
    onCancel?: () => void;
}) {
    const [name, setName] = useState(initial?.name ?? '');
    const [phone, setPhone] = useState(initial?.phone ?? '');
    const [area, setArea] = useState(initial?.area ?? '');
    const [type, setType] = useState<'wholesale' | 'retail'>(initial?.type ?? 'wholesale');
    const [rep, setRep] = useState(initial?.rep ?? '');
    const [problem, setProblem] = useState('');

    const save = () => {
        if (!name.trim()) { setProblem('اكتب اسم العميل الأول.'); return; }
        onSave({ name: name.trim(), type, phone: phone.trim(), area: area.trim().replace(/·/g, ' '), rep: rep.trim().replace(/·/g, ' ') });
        if (!initial) { setName(''); setPhone(''); setArea(''); setRep(''); }
        setProblem('');
    };

    return (
        <div className="ds-add-panel">
            <label className="ds-field">
                <span className="ds-field-label">اسم العميل</span>
                <input className="ds-input" value={name} onChange={(event) => { setName(event.target.value); setProblem(''); }} placeholder="مثال: ورشة النور للكهرباء" />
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
                <span className="ds-field-label">نوع العميل</span>
                <div className="ds-cat-pick">
                    <button type="button" className={`ds-catchip${type === 'wholesale' ? ' is-on' : ''}`} onClick={() => setType('wholesale')}>جملة</button>
                    <button type="button" className={`ds-catchip${type === 'retail' ? ' is-on' : ''}`} onClick={() => setType('retail')}>قطاعي</button>
                </div>
            </div>
            <div className="ds-field">
                <span className="ds-field-label">المندوب</span>
                {reps.length > 0 && (
                    <div className="ds-cat-pick">
                        {reps.map((entry) => (
                            <button type="button" key={entry} className={`ds-catchip${rep === entry ? ' is-on' : ''}`} onClick={() => setRep(entry)}>{entry}</button>
                        ))}
                    </div>
                )}
                <input className="ds-input" value={rep} onChange={(event) => setRep(event.target.value)} placeholder="اسم المندوب (اختياري)" />
            </div>
            {problem && <p className="ds-problem" role="alert">{problem}</p>}
            <div className="ds-save-row">
                <FileButton onClick={save}>{initial ? 'احفظ التعديل' : 'أضف العميل'}</FileButton>
                {onCancel && <button type="button" className="ds-link-btn" onClick={onCancel}>إلغاء</button>}
            </div>
        </div>
    );
}

export type CustomerRow = { id: string; name: string; type: 'wholesale' | 'retail'; phone: string; area: string; rep: string };

export { customerProps };

export const parseCustomerRow = (item: Item): CustomerRow => {
    const parts = customerParts(item);
    return {
        id: String(item.id ?? ''),
        name: String(item.title ?? ''),
        type: String(item.badge ?? '').includes('جملة') ? 'wholesale' : 'retail',
        phone: parts.phone,
        area: parts.address,
        rep: parts.rep,
    };
};

export function CustomersPage() {
    const live = useLiveItems('customers');
    const repItems = useLiveItems('reps');
    const invoiceItems = useLiveItems('invoices');
    const payItems = useLiveItems('payments');
    const [, bumpPay] = useState(0);
    const [payOpen, setPayOpen] = useState('');
    const [payAmount, setPayAmount] = useState('');
    // فواتير العميل: بتتفتح من المربع اللي في كارت العميل
    const [invOpen, setInvOpen] = useState(false);
    const [openedInv, setOpenedInv] = useState<SavedInvoice | null>(null);
    const [delPay, setDelPay] = useState('');
    const [selId, setSelId] = useState('');
    const [query, setQuery] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState('');
    const [added, setAdded] = useState<CustomerRow[]>([]);
    const [patches, setPatches] = useState<Record<string, CustomerRow>>({});
    const [note, setNote] = useState('');
    const returnItems = useLiveItems('returns');
    const orderItems = useLiveItems('orders');
    const [retOpen, setRetOpen] = useState('');
    const [retAmount, setRetAmount] = useState('');
    // مبالغ مضافة من غير فاتورة
    const chargeItems = useLiveItems('charges');
    const [chOpen, setChOpen] = useState('');
    const [chAmount, setChAmount] = useState('');
    const [chNote, setChNote] = useState('');
    const [chDate, setChDate] = useState('');
    const [delCh, setDelCh] = useState('');
    const charges = allCharges(chargeItems);

    const liveRows = live.map(parseCustomerRow).map((row) => patches[row.id] ?? row);
    const rows = [
        ...added.filter((row) => !liveRows.some((entry) => norm(entry.name) === norm(row.name) && entry.phone === row.phone)),
        ...liveRows,
    ].map((row) => patches[row.id] ?? row);
    const repNames = repItems.map((item) => String(item.title ?? '')).filter(Boolean);

    const stored = invoiceItems.map((item, index) => parseInvoice(item, index));
    const storedNumbers = stored.map((inv) => inv.number);
    const allInvoices = [...SESSION_INVOICES.filter((inv) => storedNumbers.indexOf(inv.number) === -1), ...stored].filter((inv) => !inv.quick);
    const statsFor = (row: CustomerRow) => {
        const mine = allInvoices.filter((inv) => norm(inv.customer) === norm(row.name)).slice().sort(SALES_ORDER);
        const total = mine.reduce((sum, inv) => sum + (inv.net || 0), 0);
        const bal = balanceFor(allInvoices, allPayments(payItems), row.name);
        const owed = bal.balance;
        const dated = mine.filter((inv) => /^\d{4}\/\d{2}\/\d{2}$/.test(inv.date)).sort((a, b) => (a.date < b.date ? 1 : -1));
        const credit = returnItems
            .map((item, index) => ({ item, index }))
            .filter((entry) => norm(String(entry.item.customer ?? entry.item.title ?? '')) === norm(row.name))
            .reduce((sum, entry) => sum + (Number(entry.item.amount ?? entry.item.price ?? 0) || 0), 0);
        // المبالغ المضافة بتزيد «عليه»، والسداد اللي من غير فاتورة بيقلّلها
        // ونفس الحساب بالظبط بيستخدمه رصيد الفاتورة الجديدة (customerBalance)
        const myCharges = charges.filter((x) => norm(x.customer) === norm(row.name));
        const chargeTotal = chargesTotalFor(charges, row.name);
        const chargePaid = allPayments(payItems)
            .filter((x) => norm(x.customer) === norm(row.name) && !x.supplier && !String(x.after || '').trim())
            .reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
        const owedWithCharges = customerBalance(allInvoices, allPayments(payItems), charges, returnItems, row.name).total;
        return { count: mine.length, total, owed: owedWithCharges, credit, mine, myCharges, chargeTotal, chargePaid, last: dated.length > 0 ? dated[0].dateText : '' };
    };

    const q = norm(query);
    const sel = selId ? rows.find((row) => (row.id || row.name) === selId || row.name === selId) : undefined;
    const shown = q ? rows.filter((row) => matchItem({ title: row.name, detail: `${row.phone} ${row.area} ${row.rep}`, badge: row.type === 'wholesale' ? 'جملة' : 'قطاعي' }, q)) : rows;
    const totalOwed = rows.reduce((sum, row) => sum + statsFor(row).owed, 0);
    const todayStamp = () => todayParts();
    const removePayment = (pay: Payment) => {
        const edits = invoiceEditsFor('payments');
        if (edits && !pay.id.startsWith('pay-')) {
            try { edits.remove(pay.id); } catch (error) { /* stays hidden on screen */ }
        }
        DELETED_PAYMENTS.push(pay.id);
        const k = SESSION_PAYMENTS.findIndex((x) => x.id === pay.id);
        if (k >= 0) SESSION_PAYMENTS.splice(k, 1);
        bumpPay((n) => n + 1);
        setDelPay('');
        setNote(`اتحذف سداد ${money(pay.amount)} ج.م من "${pay.customer}". الرصيد رجع زي ما كان.`);
    };
    const savePayment = (row: CustomerRow) => {
        const amount = Number(String(payAmount).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(',', '.'));
        const cur = statsFor(row);
        const bal = balanceFor(allInvoices, allPayments(payItems), row.name);
        if (!(cur.owed > 0)) { setNote('مفيش رصيد على العميل ده عشان نخصم منه.'); return; }
        if (!(amount > 0)) { setNote('اكتب مبلغ السداد بالأرقام.'); return; }
        const value = Math.min(amount, cur.owed);
        // بنقسم السداد: جزء على رصيد الفاتورة وجزء على المبالغ المضافة اللي من غير فاتورة
        const onInvoice = Math.min(value, Math.max(0, bal.balance));
        const onCharges = Math.round((value - onInvoice) * 100) / 100;
        const t = todayStamp();
        const edits = invoiceEditsFor('payments');
        const record = (part: number, after: string, before: number) => {
            const pay: Payment = { id: `pay-${Date.now()}-${after ? 'inv' : 'chg'}`, customer: row.name, customerId: row.id, amount: part, date: t.date, dateText: t.dateText, after, before, balanceAfter: Math.round((before - part) * 100) / 100 };
            if (edits) {
                try {
                    pay.id = edits.add({ title: `سداد — ${row.name}`, detail: `${t.dateText} · ${money(part)} ج.م`, price: String(part), data: JSON.stringify(pay) }) || pay.id;
                } catch (error) { /* stays on screen */ }
            }
            SESSION_PAYMENTS.unshift(pay);
            return pay;
        };
        if (onInvoice > 0 && bal.last) record(onInvoice, invRef(bal.last), cur.owed);
        if (onCharges > 0) record(onCharges, '', Math.round((cur.owed - onInvoice) * 100) / 100);
        bumpPay((n) => n + 1);
        setPayOpen('');
        setPayAmount('');
        setNote(`اتسجل سداد ${money(value)} ج.م من "${row.name}". الرصيد بقى ${money(Math.round((cur.owed - value) * 100) / 100)} ج.م.${amount > value ? ' (المبلغ كان أكبر من الرصيد فاتخصم الرصيد بس)' : ''}`);
    };

    // مبلغ مضاف: بيتحسب في «عليه» وبيقل بالسداد، وعدد الفواتير ما بيتغيرش
    const partsFromInput = (iso: string) => {
        const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(iso || '').trim());
        if (!m) return todayParts();
        const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        const mm = String(m[2]).padStart(2, '0');
        const dd = String(m[3]).padStart(2, '0');
        return { date: `${m[1]}/${mm}/${dd}`, dateText: `${Number(dd)} ${AR_MONTHS[d.getMonth()]} ${m[1]}`, year: Number(m[1]) };
    };
    const saveCharge = (row: CustomerRow) => {
        const amount = Number(String(chAmount).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(',', '.'));
        if (!(amount > 0)) { setNote('اكتب المبلغ بالأرقام.'); return; }
        const edits = invoiceEditsFor('charges');
        if (!edits) { setNote('مش قادر أسجّل المبلغ دلوقتي. جرب تاني.'); return; }
        const before = statsFor(row).owed;
        const when = partsFromInput(chDate);
        const noteText = chNote.trim().replace(/·/g, ' ').slice(0, 80);
        const charge: Charge = { id: `chg-${Date.now()}`, customer: row.name, customerId: row.id, amount, note: noteText, date: when.date, dateText: when.dateText };
        try {
            charge.id = edits.add({ title: row.name, customer: row.name, detail: `${when.dateText}${noteText ? ` · ${noteText}` : ''}`, price: String(amount), data: JSON.stringify(charge) }) || charge.id;
        } catch (error) { setNote('مش قادر أسجّل المبلغ دلوقتي. جرب تاني.'); return; }
        SESSION_CHARGES.unshift(charge);
        bumpPay((n) => n + 1);
        setChOpen('');
        setChAmount('');
        setChNote('');
        const after = Math.round((before + amount) * 100) / 100;
        setNote(`اتضاف ${money(amount)} ج.م على "${row.name}". الرصيد بقى ${money(after)} ج.م.`);
    };
    const removeCharge = (charge: Charge) => {
        const edits = invoiceEditsFor('charges');
        if (edits && !charge.id.startsWith('chg-')) {
            try { edits.remove(charge.id); } catch (error) { /* stays hidden on screen */ }
        }
        DELETED_CHARGES.push(charge.id);
        const k = SESSION_CHARGES.findIndex((x) => x.id === charge.id);
        if (k >= 0) SESSION_CHARGES.splice(k, 1);
        bumpPay((n) => n + 1);
        setDelCh('');
        setNote(`اتشال مبلغ ${money(charge.amount)} ج.م من "${charge.customer}". الرصيد رجع زي ما كان.`);
    };

    const addCustomer = (value: { name: string; type: 'wholesale' | 'retail'; phone: string; area: string; rep: string }) => {
        let id = `new-${Date.now()}`;
        const edits = invoiceEditsFor('customers');
        if (edits) {
            try { id = edits.add(customerProps(value)) || id; } catch (error) { /* stays on screen */ }
        }
        setAdded((prev) => [{ id, ...value }, ...prev]);
        setNote(`اتضاف "${value.name}" في العملاء.`);
    };

    // تغيير اسم العميل لازم يمشي على كل المستندات المربوطة بيه:
    // اللي معاه رقم العميل (customerId) بيلقط الاسم الجديد لوحده من غير ما نكتب فيه حاجة،
    // واللي لسه بالاسم القديم بنكتب فيه الاسم الجديد ورقم العميل مع بعض.
    const renameEverywhere = (oldName: string, newName: string, customerId: string) => {
        const key = norm(oldName);
        let count = 0;
        const invEdits = invoiceEditsFor('invoices');
        if (invEdits) {
            for (const item of invoiceItems) {
                let data: Item = {};
                try { data = JSON.parse(String(item.data ?? '{}')) as Item; } catch (error) { data = {}; }
                // معاه رقم العميل؟ الاسم بيتحل وقت القراءة، مفيش داعي نكتب
                if (customerId && String(data.customerId ?? '') === customerId) continue;
                const parsed = parseInvoice(item, 0);
                if (norm(parsed.customer) !== key) continue;
                try {
                    invEdits.update(String(item.id), { customer: newName, title: `${parsed.number} — ${newName}`, data: JSON.stringify({ ...data, customer: newName, customerId }) });
                    count += 1;
                } catch (error) { /* الصف اللي فشل بيفضل زي ما هو */ }
            }
        }
        const groups: [string, Item[]][] = [['payments', payItems], ['charges', chargeItems], ['returns', returnItems], ['orders', orderItems]];
        for (const [collection, rows] of groups) {
            const edits = invoiceEditsFor(collection);
            if (!edits) continue;
            for (const item of rows) {
                let data: Item = {};
                try { data = JSON.parse(String(item.data ?? '{}')) as Item; } catch (error) { continue; }
                if (customerId && String(data.customerId ?? '') === customerId) continue;
                if (norm(String(data.customer ?? '')) !== key) continue;
                const patch: Item = { data: JSON.stringify({ ...data, customer: newName, customerId }) };
                if ('customer' in item) patch.customer = newName;
                const title = String(item.title ?? '');
                if (title.includes(oldName)) patch.title = title.split(oldName).join(newName);
                const detail = String(item.detail ?? '');
                if (detail.includes(oldName)) patch.detail = detail.split(oldName).join(newName);
                try { edits.update(String(item.id), patch); count += 1; } catch (error) { /* same */ }
            }
        }
        return count;
    };

    const saveEdit = (row: CustomerRow, value: { name: string; type: 'wholesale' | 'retail'; phone: string; area: string; rep: string }) => {
        const edits = invoiceEditsFor('customers');
        if (edits && !row.id.startsWith('new-')) {
            try { edits.update(row.id, customerProps(value)); } catch (error) { /* stays on screen */ }
        }
        // الاسم اتغيّر: بنغيّره في كل حاجة مربوطة بالعميل عشان مايفقدش فواتيره
        const renamed = norm(value.name) !== norm(row.name) ? renameEverywhere(row.name, value.name, row.id) : 0;
        setPatches((prev) => ({ ...prev, [row.id]: { id: row.id, ...value } }));
        setEditingId('');
        setNote(`اتعدّل "${value.name}".${renamed > 0 ? ` واتغيّر الاسم في ${renamed} مستند مرتبط بيه (فواتير/مدفوعات/مستحقات/طلبيات).` : ''}`);
    };

    return (
        <SectionCard title="العملاء" chip={q ? `${shown.length} من ${rows.length}` : `${rows.length} عميل`} lead="الاسم ونوعه، والتليفون والمنطقة والمندوب، وعليه كام ومرتجعه وفواتيره.">
            {false && rows.length > 0 && totalOwed > 0 && (
                <div className="ds-count-card">
                    <b>{money(totalOwed)}</b>
                    <span>ج.م مستحقة على العملاء</span>
                </div>
            )}
            {!sel && (
            <SearchPanel
                label="ابحث في العملاء"
                placeholder="اكتب اسم العميل"
                value={query}
                onChange={setQuery}
                shown={shown.length}
                total={rows.length}
                    variant="nav"
                />
            )}
            {!sel && (
            <button type="button" className="ds-add-btn" onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>
                <Icon name={showForm ? 'check' : 'plus'} size={18} />
                <span>{showForm ? 'اقفل الفورم' : 'أضف عميل جديد'}</span>
            </button>
            )}
            {!sel && showForm && <CustomerForm reps={repNames} onSave={addCustomer} />}
            {note && <p className="ds-save-note ds-cust-note">{note}</p>}
            {rows.length === 0 && <EmptyHint text="لسه مفيش عملاء. دوس أضف عميل جديد وحدد نوعه جملة ولا قطاعي عشان الفاتورة تاخد السعر الصح." />}
            {rows.length > 0 && shown.length === 0 && <EmptyHint text="مفيش عميل بالكلمة دي. جرب اسم أو تليفون تاني." />}
            <div className="ds-cust-list">
                {!sel && shown.length > 0 && (
                    <div className="ds-cust-names">
                        {shown.map((row) => (
                            <button type="button" className="ds-cust-name-row" key={row.id || row.name} onClick={() => { setSelId(row.id || row.name); setNote(''); setPayOpen(''); setRetOpen(''); setEditingId(''); setInvOpen(false); setOpenedInv(null); }}>
                                <span>{row.name}</span>
                                <i aria-hidden="true">‹</i>
                            </button>
                        ))}
                    </div>
                )}
                {sel && (
                    <button type="button" className="ds-cust-back" aria-label="رجوع لقايمة العملاء" onClick={() => { setSelId(''); setNote(''); setPayOpen(''); setRetOpen(''); setEditingId(''); setInvOpen(false); setOpenedInv(null); }}>
                        <i className="ds-cust-back-arrow" aria-hidden="true">→</i>
                        <span>كل العملاء</span>
                    </button>
                )}
                {(sel ? [sel] : []).map((row) => {
                    const stats = statsFor(row);
                    return (
                        <div className="ds-cust-card" key={row.id || row.name}>
                            <div className="ds-cust-top">
                                <b className="ds-cust-name">{row.name}</b>
                                <span className={`ds-cust-badge${row.type === 'wholesale' ? ' is-ws' : ''}`}>{row.type === 'wholesale' ? 'جملة' : 'قطاعي'}</span>
                            </div>
                            <div className="ds-cust-fields">
                                <span className="ds-cust-field"><small>التليفون</small><b dir="ltr">{row.phone || '—'}</b></span>
                                <span className="ds-cust-field"><small>المنطقة</small><b>{row.area || '—'}</b></span>
                                <span className="ds-cust-field"><small>المندوب</small><b>{row.rep || '—'}</b></span>
                                <span className="ds-cust-field"><small>النوع</small><b>{row.type === 'wholesale' ? 'جملة' : 'قطاعي'}</b></span>
                            </div>
                            <div className="ds-cust-stats">
                                <span className={`ds-cust-stat${stats.owed > 0 ? ' is-owed' : ''}`}><small>عليه</small><b>{money(stats.owed)} ج.م</b></span>
                                <span className="ds-cust-stat is-credit"><small>مرتجع العميل</small><b>{money(stats.credit)} ج.م</b></span>
                                <button type="button" className="ds-cust-stat is-link" onClick={() => { setInvOpen(true); setNote(''); }} aria-label={`فواتير ${row.name}`}>
                                    <i className="ds-cust-stat-arrow" aria-hidden="true">‹</i>
                                    <small>فواتير العميل</small>
                                    <b>{stats.mine.length} فاتورة</b>
                                </button>
                            </div>
                            <div className="ds-cust-orders">
                                <b className="ds-cust-orders-title">فواتير العميل ({stats.mine.length})</b>
                                {stats.mine.length === 0 && <span className="ds-cust-orders-empty">مفيش فواتير للعميل ده لسه.</span>}
                                {stats.mine.map((inv) => (
                                    <span className="ds-cust-order" key={inv.id || inv.number}>
                                        <span className="ds-inv-no" dir="ltr">{inv.number || '—'}</span>
                                        <small className="ds-cust-order-date">{inv.dateText || inv.date}</small>
                                        <span className="ds-cust-order-sum">
                                            <b dir="ltr">{money(inv.net)} ج.م</b>
                                            <small>{dueLabel(inv, allInvoices, allPayments(payItems))}</small>
                                        </span>
                                    </span>
                                ))}
                            </div>
                            {invOpen && (
                                <div className="ds-sheet-wrap" role="dialog" aria-modal="true" aria-label={`فواتير ${row.name}`}>
                                    <div className="ds-sheet ds-cinv-sheet">
                                        <div className="ds-sheet-band">
                                            <span className="ds-sheet-band-title">
                                                <b>فواتير {row.name}</b>
                                                <span>{`${stats.mine.length} فاتورة · عليه دلوقتي ${money(stats.owed)} ج.م`}</span>
                                            </span>
                                            <button type="button" className="ds-doc-btn" aria-label="رجوع" title="رجوع" onClick={() => setInvOpen(false)}>→</button>
                                        </div>
                                        <div className="ds-cinv-head">
                                            <span>الإجمالي · المدفوع · الباقي</span>
                                            <b>{`${money(stats.mine.reduce((sum, inv) => sum + (Number(inv.net) || 0), 0))} ج.م إجمالي`}</b>
                                        </div>
                                        {stats.mine.length === 0 && <p className="ds-cust-orders-empty">مفيش فواتير للعميل ده لسه.</p>}
                                        <div className="ds-cinv-list">
                                            {stats.mine.map((inv) => {
                                                const paidOn = Number(inv.paid) || 0;
                                                const later = allPayments(payItems)
                                                    .filter((x) => norm(x.customer) === norm(inv.customer) && x.after === invRef(inv))
                                                    .reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
                                                const paidAll = Math.round((paidOn + later) * 100) / 100;
                                                // الرصيد الجاري بيتحمل على آخر فاتورة، واللي قبلها بيبان «مرحّل» عليها
                                                const latest = isLatestFor(inv, allInvoices);
                                                const left = latest ? Math.max(0, Math.round(((Number(inv.due) || 0) - later) * 100) / 100) : 0;
                                                return (
                                                    <button type="button" className="ds-cinv-row" key={inv.id || inv.number} onClick={() => setOpenedInv(inv)}>
                                                        <span className="ds-cinv-main">
                                                            <span className="ds-cinv-no" dir="ltr">{inv.number || '—'}</span>
                                                            <span className="ds-cinv-date">{inv.dateText || inv.date}</span>
                                                        </span>
                                                        <span className="ds-cinv-nums">
                                                            <span className="ds-cinv-num"><small>الإجمالي</small><b dir="ltr">{money(inv.net)}</b></span>
                                                            <span className="ds-cinv-num"><small>المدفوع</small><b dir="ltr">{money(paidAll)}</b></span>
                                                            {latest ? (
                                                                <span className={`ds-cinv-num${left > 0 ? ' is-due' : ''}`}><small>الباقي</small><b dir="ltr">{money(left)}</b></span>
                                                            ) : (
                                                                <span className="ds-cinv-num is-carried"><small>الباقي</small><b>مرحّل</b></span>
                                                            )}
                                                        </span>
                                                        <i className="ds-cinv-arrow" aria-hidden="true">‹</i>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        {stats.mine.length > 0 && <p className="ds-hint">الباقي بيتحمل على آخر فاتورة، واللي قبلها بيبان «مرحّل». المدفوع ممكن يزيد عن إجمالي الفاتورة لو جزء منه اتخصم من رصيد قديم.</p>}
                                    </div>
                                </div>
                            )}
                            {openedInv && <InvoiceSheet invoice={openedInv} onClose={() => setOpenedInv(null)} />}
                            {(() => {
                                const mypays = allPayments(payItems).filter((x) => norm(x.customer) === norm(row.name));
                                return mypays.length > 0 ? (
                                    <div className="ds-cust-pays">
                                        <b className="ds-cust-orders-title ds-cust-pays-title">سداد العميل ({mypays.length})</b>
                                        {mypays.map((x) => (
                                            <span className="ds-cust-pay" key={x.id}>
                                                <b dir="ltr">− {money(x.amount)} ج.م</b>
                                                <small>{x.dateText || x.date}</small>
                                                <small dir="ltr">{money(x.before)} ← {money(x.balanceAfter)}</small>
                                                {delPay === x.id ? (
                                                    <span className="ds-cust-pay-del-row">
                                                        <button type="button" className="ds-pay-del is-sure" onClick={() => removePayment(x)}>تأكيد الحذف</button>
                                                        <button type="button" className="ds-pay-del" onClick={() => setDelPay('')}>رجوع</button>
                                                    </span>
                                                ) : (
                                                    <button type="button" className="ds-pay-del" onClick={() => setDelPay(x.id)}>حذف</button>
                                                )}
                                            </span>
                                        ))}
                                    </div>
                                ) : null;
                            })()}
                            {stats.myCharges.length > 0 && (
                                <div className="ds-cust-pays is-charges">
                                    <b className="ds-cust-orders-title ds-cust-charges-title">{`مبالغ مضافة (${stats.myCharges.length})`}</b>
                                    {stats.myCharges.map((c) => (
                                        <span className="ds-cust-pay is-charge" key={c.id}>
                                            <b dir="ltr">{`+ ${money(c.amount)} ج.م`}</b>
                                            <small>{[c.dateText || c.date, c.note].filter(Boolean).join(' · ')}</small>
                                            {delCh === c.id ? (
                                                <span className="ds-cust-pay-del-row">
                                                    <button type="button" className="ds-pay-del is-sure" onClick={() => removeCharge(c)}>تأكيد الحذف</button>
                                                    <button type="button" className="ds-pay-del" onClick={() => setDelCh('')}>رجوع</button>
                                                </span>
                                            ) : (
                                                <button type="button" className="ds-pay-del" onClick={() => setDelCh(c.id)}>حذف</button>
                                            )}
                                        </span>
                                    ))}
                                </div>
                            )}
                            <button type="button" className={`ds-cust-pay-btn${payOpen === row.id ? ' is-close' : ''}`} onClick={() => { setPayOpen(payOpen === row.id ? '' : row.id); setPayAmount(''); }}>{payOpen === row.id ? 'رجوع' : 'سداد'}</button>
                            {payOpen === row.id && (() => {
                                const cur = statsFor(row);
                                const amt = Number(String(payAmount).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(',', '.')) || 0;
                                const after = Math.max(0, cur.owed - amt);
                                return (
                                    <div className="ds-cust-return is-pay">
                                        <span className="ds-cust-pay-line"><small>الرصيد الحالي</small><b dir="ltr">{money(cur.owed)} ج.م</b></span>
                                        <input className="ds-input" inputMode="decimal" dir="ltr" value={payAmount} onChange={(event) => setPayAmount(asText(event))} placeholder="المبلغ اللي العميل سدده بالجنيه" />
                                        <span className="ds-cust-pay-line is-after"><small>الرصيد بعد السداد</small><b dir="ltr">{money(after)} ج.م</b></span>
                                        <FileButton onClick={() => savePayment(row)}>سجّل السداد</FileButton>
                                    </div>
                                );
                            })()}
                            <button
                                type="button"
                                className={`ds-cust-pay-btn${chOpen === row.id ? ' is-close' : ''}`}
                                onClick={() => {
                                    setChOpen(chOpen === row.id ? '' : row.id);
                                    setChAmount('');
                                    setChNote('');
                                    setChDate(todayParts().date.replace(/\//g, '-'));
                                }}
                            >{chOpen === row.id ? 'رجوع' : 'أضف مبلغ'}</button>
                            {chOpen === row.id && (() => {
                                const amt = Number(String(chAmount).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(',', '.')) || 0;
                                return (
                                    <div className="ds-cust-return is-pay is-charge">
                                        <span className="ds-cust-pay-line"><small>الرصيد الحالي</small><b dir="ltr">{money(stats.owed)} ج.م</b></span>
                                        <input className="ds-input" inputMode="decimal" dir="ltr" value={chAmount} onChange={(event) => setChAmount(asText(event))} placeholder="المبلغ اللي عليه بالجنيه" />
                                        <input className="ds-input" value={chNote} onChange={(event) => setChNote(event.target.value)} placeholder="ملاحظة قصيرة (اختياري)" />
                                        <input className="ds-input" type="date" value={chDate} onChange={(event) => setChDate(event.target.value)} aria-label="تاريخ المبلغ" />
                                        <span className="ds-cust-pay-line is-after"><small>الرصيد بعد الإضافة</small><b dir="ltr">{money(Math.round((stats.owed + amt) * 100) / 100)} ج.م</b></span>
                                        <FileButton onClick={() => saveCharge(row)}>سجّل المبلغ</FileButton>
                                    </div>
                                );
                            })()}
                            <NavLink className="ds-cust-return-btn" to={`/statement?name=${encodeURIComponent(row.name)}`}>كشف حساب</NavLink>
                            <button type="button" className="ds-cust-return-btn" onClick={() => { setRetOpen(retOpen === row.id ? '' : row.id); setRetAmount(''); }}>{retOpen === row.id ? 'إلغاء المرتجع' : 'مرتجع'}</button>
                            {retOpen === row.id && (
                                <div className="ds-cust-return">
                                    <input className="ds-input" inputMode="decimal" dir="ltr" value={retAmount} onChange={(event) => setRetAmount(asText(event))} placeholder="مبلغ المرتجع بالجنيه" />
                                    <FileButton onClick={() => {
                                        const amount = Number(String(retAmount).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(',', '.'));
                                        if (!(amount > 0)) { setNote('اكتب مبلغ المرتجع بالأرقام.'); return; }
                                        const edits = invoiceEditsFor('returns');
                                        const when = todayParts();
                                        if (!edits) { setNote('مش قادر أسجل المرتجع دلوقتي. جرب تاني.'); return; }
                                        try {
                                            edits.add({ title: row.name, customer: row.name, amount, date: when.date, dateText: when.dateText, detail: `${when.dateText} · مرتجع` });
                                            setNote(`اتسجل مرتجع ${money(amount)} ج.م لـ "${row.name}".`);
                                        } catch (error) {
                                            setNote('مش قادر أسجل المرتجع دلوقتي. جرب تاني.');
                                            return;
                                        }
                                        setRetOpen('');
                                        setRetAmount('');
                                    }}>سجّل المرتجع</FileButton>
                                </div>
                            )}
                            <button type="button" className="ds-cust-edit" onClick={() => setEditingId(editingId === row.id ? '' : row.id)}>{editingId === row.id ? 'إلغاء التعديل' : 'تعديل'}</button>
                            {editingId === row.id && (
                                <CustomerForm key={row.id} initial={row} reps={repNames} onSave={(value) => saveEdit(row, value)} onCancel={() => setEditingId('')} />
                            )}
                        </div>
                    );
                })}
            </div>
        </SectionCard>
    );
}

export default CustomersPage;
