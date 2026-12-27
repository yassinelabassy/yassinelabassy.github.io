import React, { useMemo, useState } from 'react';

import { EmptyHint, Icon, SectionCard, buildStockIndex, invoiceEditsFor, money, norm, parseProduct, stockDetailWith, stockQty, stockRowFor, useLiveItems } from '../shared';

// شاشة إدخال كميات المخزون بسرعة: كل صنف عنده سطر مخزون في سطر واحد بخانة رقم.
// بتستخدم نفس مسار تعديل المخزون العادي (بيسجّل updated_at)، فالمزامنة بتشوف التعديل صح.
type Entry = { stockId: string; title: string; code: string; section: string; qty: number; min: number };

export function StockEntryPage() {
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    const [query, setQuery] = useState('');
    const [values, setValues] = useState<Record<string, string>>({});
    const [note, setNote] = useState('');
    const [onlyEmpty, setOnlyEmpty] = useState(false);

    const entries = useMemo(() => {
        const index = buildStockIndex(products, stockRows);
        const out: Entry[] = [];
        for (const item of products) {
            const row = parseProduct(item);
            const hit = stockRowFor(index, row);
            if (!hit) continue;
            const detail = String(hit.detail ?? '');
            const minMatch = /الحد الأدنى\s*(\d+)/.exec(detail);
            out.push({
                stockId: String(hit.id ?? ''),
                title: row.title,
                code: row.code,
                section: row.category,
                qty: stockQty(hit),
                min: minMatch ? Number(minMatch[1]) : 0,
            });
        }
        return out.sort((a, b) => (a.qty === b.qty ? a.title.localeCompare(b.title, 'ar') : a.qty - b.qty));
    }, [products, stockRows]);

    const q = norm(query);
    const shown = entries.filter((entry) => {
        if (onlyEmpty && entry.qty !== 0) return false;
        if (!q) return true;
        return norm(`${entry.title} ${entry.code} ${entry.section}`).indexOf(q) !== -1;
    });

    const changed = Object.keys(values).filter((id) => {
        const entry = entries.find((item) => item.stockId === id);
        if (!entry) return false;
        const next = Number(String(values[id]).replace(/[^\d.-]/g, ''));
        return String(values[id]).trim() !== '' && Number.isFinite(next) && next !== entry.qty;
    });

    const save = () => {
        const edits = invoiceEditsFor('stock');
        if (!edits) { setNote('مش قادر أعدّل المخزون دلوقتي.'); return; }
        let saved = 0;
        for (const id of changed) {
            const entry = entries.find((item) => item.stockId === id);
            if (!entry) continue;
            const next = Math.max(0, Number(String(values[id]).replace(/[^\d.-]/g, '')) || 0);
            try {
                const source = stockRows.find((row) => String(row.id ?? '') === id);
                edits.update(id, { detail: stockDetailWith(source, entry.code, next) });
                saved += 1;
            } catch (error) { /* الصف اللي فشل بيفضل على حاله */ }
        }
        setValues({});
        setNote(saved ? `اتحفظت كمية ${saved} صنف. المزامنة هترفعهم لوحدها.` : 'مفيش تعديلات تتحفظ.');
    };

    return (
        <SectionCard
            title="تصحيح كميات المخزون"
            chip={`${entries.length} صنف · ${entries.filter((entry) => entry.qty === 0).length} بكمية صفر`}
            lead="اكتب الكمية الصح قدام الأصناف المهمة واحفظ. الأصناف بتيجي الأول اللي كميتها صفر، وكل تعديل بيتسجل بتاريخه زي أي تعديل عادي."
        >
            <div className="ds-field">
                <input className="ds-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث باسم الصنف أو الكود" />
            </div>
            <div className="ds-edit-actions">
                <button type="button" className={`ds-catchip${onlyEmpty ? ' is-on' : ''}`} onClick={() => setOnlyEmpty((value) => !value)}>{onlyEmpty ? 'بيعرض اللي كميته صفر بس ✓' : 'اعرض اللي كميته صفر بس'}</button>
                <button type="button" className="file-button" onClick={save} disabled={changed.length === 0}>{changed.length ? `احفظ ${changed.length} تعديل` : 'مفيش تعديلات'}</button>
            </div>
            {note && <div className="ds-catnote">{note}</div>}
            {shown.length === 0 && <EmptyHint text="مفيش صنف بالكلمة دي." />}
            <div className="ds-entry-list">
                {shown.slice(0, 200).map((entry) => {
                    const value = values[entry.stockId] !== undefined ? values[entry.stockId] : String(entry.qty);
                    const dirty = changed.indexOf(entry.stockId) !== -1;
                    return (
                        <div className={`ds-entry-row${dirty ? ' is-dirty' : ''}`} key={entry.stockId}>
                            <span className="ds-entry-main">
                                <b>{entry.title}</b>
                                <small>{[entry.code && entry.code !== 'وحدة' ? entry.code : '', entry.section].filter(Boolean).join(' · ') || 'بدون كود'}</small>
                                {entry.qty === 0 && <i className="ds-entry-zero">كميته صفر دلوقتي</i>}
                            </span>
                            <input
                                className="ds-input ds-entry-input"
                                inputMode="numeric"
                                value={value}
                                onChange={(event) => setValues((prev) => ({ ...prev, [entry.stockId]: event.target.value }))}
                                aria-label={`كمية ${entry.title}`}
                            />
                        </div>
                    );
                })}
            </div>
            {shown.length > 200 && <p className="ds-hint">{`بيتعرض أول 200 من ${shown.length} — ابحث بالاسم توصل للباقي.`}</p>}
            <p className="ds-hint">{`الأصناف اللي عندها سطر مخزون: ${entries.length} · إجمالي القطع دلوقتي: ${money(entries.reduce((sum, entry) => sum + entry.qty, 0))}`}</p>
            <button type="button" className="ds-add-btn ds-add-line" onClick={save} disabled={changed.length === 0}>
                <Icon name="check" size={18} />
                <span>{changed.length ? `احفظ ${changed.length} تعديل` : 'اكتب كمية الأول'}</span>
            </button>
        </SectionCard>
    );
}
