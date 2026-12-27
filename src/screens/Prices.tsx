import React, { useState } from 'react';

import { EmptyHint, Icon, SearchBox, SectionCard, invoiceEditsFor, matchItem, norm, num, parseProduct, stockQty, todayParts, useLiveItems } from '../shared';

import type { ProductRow } from '../shared';

export type PendingItem = { id: string; name: string; code: string; unit: string; ws: string; rt: string; pack: string };

export type PriceChange = { name: string; oldWs: string; newWs: string; oldRt: string; newRt: string };

export function Prices() {
    const products = useLiveItems('products');
    const logItems = useLiveItems('price_log');
    const [query, setQuery] = useState('');
    const [drafts, setDrafts] = useState<Record<string, { ws: string; rt: string }>>({});
    const [over, setOver] = useState<Record<string, { wholesale: string; retail: string }>>({});
    const [summary, setSummary] = useState<PriceChange[] | null>(null);
    const [savedDate, setSavedDate] = useState('');
    const [note, setNote] = useState('');
    const [pending, setPending] = useState<PendingItem[]>([]);
    const [added, setAdded] = useState<ProductRow[]>([]);
    const [form, setForm] = useState<PendingItem>({ id: '', name: '', code: '', unit: '', ws: '', rt: '', pack: '' });
    const [formNote, setFormNote] = useState('');
    const [openExisting, setOpenExisting] = useState(true);
    const [openMissing, setOpenMissing] = useState(false);
    const [avail, setAvail] = useState<Record<string, 'yes' | 'no'>>({});

    const liveRows = products.map(parseProduct).map((row) => {
        const patched = over[row.id] ? { ...row, wholesale: over[row.id].wholesale, retail: over[row.id].retail } : row;
        return avail[row.id] ? { ...patched, available: avail[row.id] } : patched;
    });
    const rows = [...added.filter((row) => !liveRows.some((live) => live.id === row.id)), ...liveRows];
    const stockRows = useLiveItems('stock');
    const qtyOf = (row: ProductRow) => {
        const code = String(row.code ?? '').trim();
        if (code) {
            const byCode = stockRows.find((item) => String(item.detail ?? '').split('·')[0].trim() === code);
            if (byCode) return stockQty(byCode);
        }
        const key = norm(row.title);
        const sameName = rows.filter((item) => norm(String(item.title ?? '')) === key).map((item) => String(item.id ?? ''));
        if (sameName.length > 1 && sameName.slice().sort()[0] !== String(row.id ?? '')) return 0;
        return stockQty(stockRows.find((item) => norm(String(item.title ?? '')) === key));
    };
    const isAvailable = (row: ProductRow) => qtyOf(row) > 0 || row.available === 'yes';
    const availableRows = rows.filter(isAvailable);
    const unavailableRows = rows.filter((row) => !isAvailable(row));
    const unavailableCount = unavailableRows.length + pending.length;
    const stockPiecesTotal = stockRows.reduce((sum, row) => sum + stockQty(row), 0);
    const q = norm(query);
    const shown = q ? rows.filter((row) => matchItem({ title: row.title, detail: `${row.code} ${row.unit} ${row.category}` }, q)) : rows;

    const lastLog = (() => {
        for (let i = logItems.length - 1; i >= 0; i -= 1) {
            try {
                const parsed = JSON.parse(String(logItems[i].data ?? '')) as { dateText?: string; count?: number; changes?: PriceChange[] };
                if (parsed && parsed.dateText) return parsed;
            } catch (error) { /* skip a broken row */ }
        }
        return null;
    })();

    const draftOf = (row: ProductRow) => drafts[row.id] ?? { ws: row.wholesale, rt: row.retail };
    const isChanged = (row: ProductRow) => {
        const draft = drafts[row.id];
        return !!draft && (draft.ws.trim() !== row.wholesale || draft.rt.trim() !== row.retail);
    };
    const changedRows = rows.filter(isChanged);

    const setField = (row: ProductRow, field: 'ws' | 'rt', value: string) => {
        const base = drafts[row.id] ?? { ws: row.wholesale, rt: row.retail };
        const clean = value.replace(/[^\d.]/g, '');
        setDrafts((prev) => ({ ...prev, [row.id]: { ...base, [field]: clean } }));
        setNote('');
    };

    const save = () => {
        if (changedRows.length === 0) {
            setNote('مفيش سعر اتغير. عدّل سعر صنف الأول وبعدين احفظ.');
            return;
        }
        const edits = invoiceEditsFor('products');
        const nextOver: Record<string, { wholesale: string; retail: string }> = {};
        const changes: PriceChange[] = [];
        const failed: string[] = [];
        changedRows.forEach((row) => {
            const draft = draftOf(row);
            const source = products.find((item) => String(item.id ?? '') === row.id);
            const parts = String(source?.detail ?? row.code ?? '').split('·').map((part) => part.trim()).filter(Boolean);
            const index = parts.findIndex((part) => /^جملة/.test(part));
            let detail: string;
            if (draft.ws.trim()) {
                detail = index >= 0
                    ? parts.map((part, i) => (i === index ? `جملة ${draft.ws.trim()}` : part)).join(' · ')
                    : [...parts, `جملة ${draft.ws.trim()}`].join(' · ');
            } else {
                detail = parts.filter((part, i) => i !== index).join(' · ');
            }
            nextOver[row.id] = { wholesale: draft.ws.trim(), retail: draft.rt.trim() };
            changes.push({ name: row.title, oldWs: row.wholesale, newWs: draft.ws.trim(), oldRt: row.retail, newRt: draft.rt.trim() });
            if (!edits) { failed.push(row.title); return; }
            try {
                edits.update(row.id, { detail, price: draft.rt.trim() });
            } catch (error) {
                failed.push(row.title);
            }
        });
        setOver((prev) => ({ ...prev, ...nextOver }));
        setDrafts({});
        setSummary(changes);
        const when = todayParts();
        setSavedDate(when.dateText);
        setNote(failed.length > 0
            ? `اتحفظ ${changes.length - failed.length} من ${changes.length}. اللي ماتحفظش: ${failed.join('، ')}`
            : `اتحفظ ${changes.length} صنف. ملخص التغيير تحت.`);
        const logEdits = invoiceEditsFor('price_log');
        if (logEdits) {
            try {
                logEdits.add({
                    title: `تحديث أسعار ${when.dateText}`,
                    detail: `${changes.length} صنف اتغيروا · ${when.dateText}`,
                    data: JSON.stringify({ date: when.date, dateText: when.dateText, count: changes.length, changes }),
                });
            } catch (error) { /* the summary stays on screen */ }
        }
    };

    const queueMissing = () => {
        const name = form.name.trim();
        if (!name) { setFormNote('اكتب اسم المنتج الأول.'); return; }
        if (rows.some((row) => norm(row.title) === norm(name))) { setFormNote('المنتج ده متوفر في القايمة فوق.'); return; }
        if (pending.some((item) => norm(item.name) === norm(name))) { setFormNote('المنتج ده مستني تحت بالفعل.'); return; }
        setPending((prev) => [...prev, {
            id: `miss-${Date.now()}`,
            name,
            code: form.code.trim(),
            unit: form.unit.trim(),
            ws: form.ws.trim(),
            rt: form.rt.trim(),
            pack: form.pack.trim(),
        }]);
        setForm({ id: '', name: '', code: '', unit: '', ws: '', rt: '', pack: '' });
        setFormNote('اتضاف تحت. دوس "أضفه للمنتجات" علشان يدخل القايمة.');
    };

    const addMissing = (item: PendingItem) => {
        const edits = invoiceEditsFor('products');
        if (!edits) { setFormNote('مش قادر أضيف دلوقتي. جرب تاني.'); return; }
        const head = [item.code, item.unit].filter(Boolean).join(' · ');
        const detail = [head, item.ws ? `جملة ${item.ws}` : '', item.pack && Number(item.pack) > 0 ? `الكرتونة ${item.pack}` : ''].filter(Boolean).join(' · ');
        let newId = `local-${Date.now()}`;
        try {
            newId = edits.add({ title: item.name, detail, price: item.rt });
        } catch (error) {
            setFormNote('مش قادر أضيف الصنف. جرب تاني.');
            return;
        }
        setAdded((prev) => [{ id: newId, title: item.name, code: item.code, unit: item.unit, wholesale: item.ws, retail: item.rt, category: '', pack: item.pack }, ...prev]);
        setPending((prev) => prev.filter((entry) => entry.id !== item.id));
        setFormNote(`${item.name} اتضاف للقايمة فوق.`);
    };

    const toggleAvailable = (row: ProductRow) => {
        const next: 'yes' | 'no' = isAvailable(row) ? 'no' : 'yes';
        const source = products.find((item) => String(item.id ?? '') === row.id);
        const parts = String(source?.detail ?? '').split('·').map((part) => part.trim()).filter((part) => part && part !== 'متوفر' && part !== 'غير متوفر');
        parts.push(next === 'yes' ? 'متوفر' : 'غير متوفر');
        setAvail((prev) => ({ ...prev, [row.id]: next }));
        const edits = invoiceEditsFor('products');
        if (edits) {
            try {
                edits.update(row.id, { detail: parts.join(' · ') });
            } catch (error) { /* الحالة بتفضل على الشاشة */ }
        }
    };

    const shownSummary = summary ?? (lastLog && Array.isArray(lastLog.changes) && lastLog.changes.length > 0 ? lastLog.changes : null);
    const summaryDate = summary ? savedDate : (lastLog?.dateText ?? '');
    const lead = lastLog
        ? `آخر تحديث: ${lastLog.dateText}${lastLog.count ? ` · ${lastLog.count} صنف` : ''}. عدّل السعر اللي اتغير واحفظ.`
        : 'لسه مفيش تحديث محفوظ. عدّل أسعار الأصناف واحفظ أول تحديث.';

    return (
        <>
            <div className="ds-hero is-light">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="tag" size={22} /></span>
                    <span className="ds-hero-chip">تحديث أسبوعي</span>
                </div>
                <p className="ds-hero-title">تحديث أسعار الأسبوع</p>
                <p className="ds-hero-sub">أسعار الجملة والقطاعي لكل صنف قدامك. عدّل اللي اتغير، احفظ، وشوف ملخص التغيير.</p>
            </div>

            <div className="ds-counts">
                <button type="button" className={`ds-count${openExisting ? ' is-open' : ''}`} onClick={() => { const next = !openExisting; setOpenExisting(next); setOpenMissing(!next); }} aria-expanded={openExisting}>
                    <span className="ds-count-top">
                        <span className="ds-count-ico"><Icon name="box" size={17} /></span>
                        <span className="ds-count-num">{availableRows.length}</span>
                        <svg className="ds-count-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 9 12 15.5 18.5 9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </span>
                    <span className="ds-count-label">عدد منتجات متوفرة</span>
                </button>
                <button type="button" className={`ds-count is-missing${openMissing ? ' is-open' : ''}`} onClick={() => { const next = !openMissing; setOpenMissing(next); setOpenExisting(!next); }} aria-expanded={openMissing}>
                    <span className="ds-count-top">
                        <span className="ds-count-ico"><Icon name="plus" size={17} /></span>
                        <span className="ds-count-num">{unavailableCount}</span>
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

            {openExisting && (
            <SectionCard title="أسعار الأصناف" chip={`${rows.length} صنف`} lead={lead}>
                {rows.length === 0 ? (
                    <EmptyHint text="لسه مفيش أصناف. ضيف أصنافك من تاب المنتجات الأول وبعدها ترجع هنا تحدّث أسعارها." />
                ) : (
                    <>
                        <SearchBox value={query} onChange={setQuery} placeholder="اسم الصنف أو الكود" label="ابحث في الأصناف" variant="nav" />
                        <div className="ds-up-bar">
                            <span>{changedRows.length > 0 ? `${changedRows.length} صنف اتغير` : 'مفيش تغيير لسه'}</span>
                            <div className="ds-up-actions">
                                {changedRows.length > 0 && (
                                    <button type="button" className="ds-link-btn" onClick={() => { setDrafts({}); setNote(''); }}>إلغاء التعديل</button>
                                )}
                                <button type="button" className="ds-save-green" onClick={save}>احفظ التحديث</button>
                            </div>
                        </div>
                        {note && <p className="ds-hint" role="status">{note}</p>}
                        {shownSummary && (
                            <div className="ds-up-sum-wrap">
                                <p className="ds-up-sum-title">{`ملخص آخر تحديث${summaryDate ? ` · ${summaryDate}` : ''}`}</p>
                                <div className="ds-up-sum">
                                    {shownSummary.map((change) => (
                                        <div className="ds-up-sum-row" key={`${change.name}-${change.newWs}-${change.newRt}`}>
                                            <b>{change.name}</b>
                                            {change.oldWs !== change.newWs && <span>{`جملة ${change.oldWs || '—'} بقى ${change.newWs || '—'}`}</span>}
                                            {change.oldRt !== change.newRt && <span>{`قطاعي ${change.oldRt || '—'} بقى ${change.newRt || '—'}`}</span>}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {shown.length === 0 ? (
                            <EmptyHint text="مفيش صنف بالاسم أو الكود ده." />
                        ) : (
                            <div className="ds-up-list">
                                {shown.map((row) => {
                                    const draft = draftOf(row);
                                    return (
                                        <div className={`ds-up-row${isChanged(row) ? ' is-changed' : ''}`} key={row.id || row.title}>
                                            <div className="ds-up-name">
                                                <div className="ds-up-name-top">
                                                    <b>{row.title || 'بدون اسم'}</b>
                                                    <button
                                                        type="button"
                                                        className={`ds-avail${isAvailable(row) ? ' is-on' : ' is-off'}`}
                                                        disabled={qtyOf(row) > 0}
                                                        aria-pressed={isAvailable(row)}
                                                        title={qtyOf(row) > 0 ? 'الكمية أكبر من صفر، فالمنتج بيتحسب متوفر تلقائي' : 'اضغط لتغيير حالة توفر المنتج'}
                                                        onClick={() => toggleAvailable(row)}
                                                    >
                                                        {isAvailable(row) ? 'متوفر' : 'غير متوفر'}
                                                    </button>
                                                </div>
                                                <small>{[row.code, row.unit, row.pack ? `الكرتونة ${row.pack}` : '', `الكمية ${qtyOf(row)}`].filter(Boolean).join(' · ') || 'من غير كود'}</small>
                                            </div>
                                            <div className="ds-up-fields">
                                                <label className="ds-up-field">
                                                    <span>جملة</span>
                                                    <input className="ds-input" inputMode="decimal" value={draft.ws} onChange={(event) => setField(row, 'ws', event.target.value)} placeholder="—" />
                                                </label>
                                                <label className="ds-up-field">
                                                    <span>قطاعي</span>
                                                    <input className="ds-input" inputMode="decimal" value={draft.rt} onChange={(event) => setField(row, 'rt', event.target.value)} placeholder="—" />
                                                </label>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </>
                )}
            </SectionCard>
            )}

            {openMissing && (
            <SectionCard title="منتجات غير متوفرة" chip={`${unavailableCount} منتج`} lead="المنتجات اللي كميتها صفر أو موقوفة، والمنتجات اللي لسه مش مسجلة. زوّد الكمية من تاب المنتجات وهيظهر هنا متوفر على طول.">
                {unavailableRows.length > 0 && (
                    <div className="ds-miss-group">
                        <p className="ds-miss-sub">{`كميتها صفر أو موقوفة · ${unavailableRows.length}`}</p>
                        <div className="ds-miss-list">
                            {unavailableRows.map((row) => (
                                <div className="ds-miss-row" key={`off-${row.id || row.title}`}>
                                    <div className="ds-miss-name">
                                        <b>{row.title || 'بدون اسم'}</b>
                                        <small>{[row.code, row.unit, row.pack ? `الكرتونة ${row.pack}` : '', `الكمية ${qtyOf(row)}`].filter(Boolean).join(' · ') || 'من غير كود'}</small>
                                    </div>
                                    <button type="button" className="ds-avail is-off" onClick={() => toggleAvailable(row)} title="اضغط لتحويله لمتوفر">غير متوفر</button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                {pending.length > 0 && (
                    <div className="ds-miss-group">
                        <p className="ds-miss-sub">{`لسه مش مسجلة في المنتجات · ${pending.length}`}</p>
                        <div className="ds-miss-list">
                            {pending.map((item) => (
                                <div className="ds-miss-row" key={item.id}>
                                    <div className="ds-miss-name">
                                        <b>{item.name}</b>
                                        <small>{[item.code, item.unit, item.ws ? `جملة ${item.ws}` : '', item.rt ? `قطاعي ${item.rt}` : '', item.pack ? `الكرتونة ${item.pack}` : ''].filter(Boolean).join(' · ') || 'من غير بيانات'}</small>
                                    </div>
                                    <div className="ds-miss-actions">
                                        <button type="button" className="ds-miss-add" onClick={() => addMissing(item)}>أضفه للمنتجات</button>
                                        <button type="button" className="ds-miss-del" aria-label="امسح المنتج" onClick={() => setPending((prev) => prev.filter((entry) => entry.id !== item.id))}>✕</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                {unavailableRows.length === 0 && pending.length === 0 && (
                    <EmptyHint text="كل المنتجات متوفرة دلوقتي. لو عندك منتج ناقص اكتبه تحت وضيفه." />
                )}
                <div className="ds-miss-group">
                <p className="ds-miss-sub">ضيف منتج مش مسجل</p>
                <div className="ds-miss-form">
                    <label className="ds-miss-field is-wide">
                        <span>اسم المنتج</span>
                        <input id="ds-miss-name" className="ds-input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="مثال: كشاف ليد 100 وات" />
                    </label>
                    <div className="ds-miss-grid">
                        <label className="ds-miss-field">
                            <span>الكود</span>
                            <input className="ds-input" dir="ltr" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="A-130" />
                        </label>
                        <label className="ds-miss-field">
                            <span>الوحدة</span>
                            <input className="ds-input" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="قطعة" />
                        </label>
                        <label className="ds-miss-field">
                            <span>جملة</span>
                            <input className="ds-input" inputMode="decimal" value={form.ws} onChange={(event) => setForm({ ...form, ws: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                        </label>
                        <label className="ds-miss-field">
                            <span>قطاعي</span>
                            <input className="ds-input" inputMode="decimal" value={form.rt} onChange={(event) => setForm({ ...form, rt: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                        </label>
                        <label className="ds-miss-field">
                            <span>الكرتونة</span>
                            <input className="ds-input" inputMode="decimal" value={form.pack} onChange={(event) => setForm({ ...form, pack: event.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                        </label>
                    </div>
                    <button type="button" className="ds-miss-queue" onClick={queueMissing}>ضيفه للقايمة</button>
                </div>
                </div>
                {formNote && <p className="ds-hint" role="status">{formNote}</p>}
            </SectionCard>
            )}

        </>
    );
}

export default Prices;
