import React, { useMemo, useState } from 'react';

import { EmptyHint, Icon, SectionCard, buildStockIndex, detailWithCost, invoiceEditsFor, money, norm, num, parseProduct, stockQty, stockRowFor, useLiveItems } from '../shared';

import { syncNow } from '../sync';

type Mode = 'cost' | 'retail' | 'swap';

type FixRow = {
    id: string;
    title: string;
    code: string;
    section: string;
    qty: number;
    cost: number;
    wholesale: number;
    retail: number;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const median = (values: number[]) => {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
};

// تعديل «جملة X» في وصف الصنف، وبيسيب باقي الوصف زي ما هو
const detailWithWholesale = (detail: unknown, value: string) => {
    const parts = String(detail ?? '').split('·').map((part) => part.trim()).filter(Boolean);
    const clean = String(value || '').trim();
    const has = parts.some((part) => /^جملة\s/.test(part));
    if (!clean) return parts.filter((part) => !/^جملة\s/.test(part)).join(' · ');
    if (has) return parts.map((part) => (/^جملة\s/.test(part) ? `جملة ${clean}` : part)).join(' · ');
    return [...parts, `جملة ${clean}`].join(' · ');
};

export function PriceFixPage({ mode }: { mode: Mode }) {
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    const [values, setValues] = useState<Record<string, string>>({});
    const [retailValues, setRetailValues] = useState<Record<string, string>>({});
    const [note, setNote] = useState('');
    const [query, setQuery] = useState('');

    const { rows, ratios } = useMemo(() => {
        const index = buildStockIndex(products, stockRows);
        const all: FixRow[] = products.map((item) => {
            const row = parseProduct(item);
            const hit = stockRowFor(index, row);
            return {
                id: String(item.id ?? ''),
                title: row.title,
                code: row.code,
                section: row.category,
                qty: stockQty(hit),
                cost: num(row.cost),
                wholesale: num(row.wholesale),
                retail: num(row.retail),
            };
        });
        const withBoth = all.filter((row) => row.cost > 0 && row.wholesale > 0);
        const costRatio = median(withBoth.map((row) => row.cost / row.wholesale)) || 0.9;
        const retailBoth = all.filter((row) => row.retail > 0 && row.wholesale > 0);
        const retailRatio = median(retailBoth.map((row) => row.retail / row.wholesale)) || 1.1;
        let picked: FixRow[] = [];
        if (mode === 'cost') picked = all.filter((row) => row.qty > 0 && row.cost <= 0);
        if (mode === 'retail') picked = all.filter((row) => row.qty > 0 && row.retail <= 0);
        if (mode === 'swap') picked = all.filter((row) => row.wholesale > 0 && row.retail > 0 && row.wholesale > row.retail);
        picked.sort((a, b) => (b.qty - a.qty) || a.title.localeCompare(b.title, 'ar'));
        return { rows: picked, ratios: { costRatio, retailRatio } };
    }, [products, stockRows, mode]);

    const q = norm(query);
    const shown = rows.filter((row) => (q ? norm(`${row.title} ${row.code} ${row.section}`).indexOf(q) !== -1 : true));

    const suggestion = (row: FixRow) => {
        if (mode === 'cost') return row.wholesale > 0 ? round2(row.wholesale * ratios.costRatio) : 0;
        if (mode === 'retail') return row.wholesale > 0 ? round2(row.wholesale * ratios.retailRatio) : row.cost > 0 ? round2(row.cost / ratios.costRatio) : 0;
        return 0;
    };

    const pending = (row: FixRow) => {
        const main = String(values[row.id] ?? '').trim();
        const retail = String(retailValues[row.id] ?? '').trim();
        if (mode === 'swap') return (main !== '' && num(main) !== row.wholesale) || (retail !== '' && num(retail) !== row.retail);
        return main !== '' && num(main) !== (mode === 'cost' ? row.cost : row.retail);
    };
    const changed = rows.filter(pending);

    const save = async () => {
        const edits = invoiceEditsFor('products');
        if (!edits) { setNote('مش قادر أعدّل الأصناف دلوقتي.'); return; }
        let done = 0;
        for (const row of changed) {
            const source = products.find((item) => String(item.id ?? '') === row.id);
            if (!source) continue;
            const main = String(values[row.id] ?? '').trim();
            const retail = String(retailValues[row.id] ?? '').trim();
            try {
                if (mode === 'cost') {
                    edits.update(row.id, { detail: detailWithCost(source.detail, String(num(main))) });
                } else if (mode === 'retail') {
                    edits.update(row.id, { price: String(num(main)) });
                } else {
                    edits.update(row.id, {
                        detail: main !== '' ? detailWithWholesale(source.detail, String(num(main))) : String(source.detail ?? ''),
                        ...(retail !== '' ? { price: String(num(retail)) } : {}),
                    });
                }
                done += 1;
            } catch (error) { /* الصف اللي فشل بيفضل زي ما هو */ }
        }
        setValues({});
        setRetailValues({});
        setNote(done ? `اتحفظ ${done} صنف. بنزامن دلوقتي…` : 'مفيش تعديلات تتحفظ.');
        if (done) {
            try {
                const result = await syncNow();
                setNote(result.ok ? `اتحفظ ${done} صنف واتزامن مع السيرفر.` : `اتحفظ ${done} صنف على الجهاز، والمزامنة هتحصل لما النت/الجلسة ترجع.`);
            } catch (error) {
                setNote(`اتحفظ ${done} صنف على الجهاز.`);
            }
        }
    };

    const titles: Record<Mode, { title: string; lead: string; chip: string }> = {
        cost: { title: 'أصناف من غير سعر شراء', lead: 'اكتب سعر الشراء قدام اللي تعرفه. المقترح جاي من نسبة سعر الشراء لسعر الجملة عند باقي الأصناف، ومش بيتكتب غير لما تدوس عليه وتوافق.', chip: 'سعر الشراء' },
        retail: { title: 'أصناف من غير سعر قطاعي', lead: 'اكتب سعر القطاعي قدام اللي تعرفه. المقترح محسوب من سعر الجملة، ومش بيتكتب غير لما تدوس عليه.', chip: 'سعر القطاعي' },
        swap: { title: 'جملة أعلى من القطاعي', lead: 'الأصناف دي سعر الجملة فيها أعلى من القطاعي — غالبًا غلطة في واحد منهم. عدّل اللي محتاج تعديل.', chip: 'الاتنين' },
    };

    return (
        <SectionCard title={titles[mode].title} chip={`${rows.length} صنف`} lead={titles[mode].lead}>
            <div className="ds-field">
                <input className="ds-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث باسم الصنف أو الكود" />
            </div>
            {note && <div className="ds-catnote">{note}</div>}
            {shown.length === 0 && <EmptyHint text="مفيش أصناف في الحالة دي." />}
            <div className="ds-entry-list">
                {shown.slice(0, 200).map((row) => {
                    const suggest = suggestion(row);
                    return (
                        <div className={`ds-entry-row is-price${pending(row) ? ' is-dirty' : ''}`} key={row.id}>
                            <span className="ds-entry-main">
                                <b>{row.title}</b>
                                <small>{[row.code, row.section].filter(Boolean).join(' · ') || 'بدون كود'}</small>
                                <small>{`الكمية ${row.qty} · جملة ${row.wholesale || '—'} · قطاعي ${row.retail || '—'} · شراء ${row.cost || '—'}`}</small>
                                {suggest > 0 && (
                                    <button type="button" className="ds-link-btn ds-suggest-fill" onClick={() => setValues((prev) => ({ ...prev, [row.id]: String(suggest) }))}>
                                        {`مقترح: ${money(suggest)} — استخدمه`}
                                    </button>
                                )}
                            </span>
                            <span className="ds-entry-inputs">
                                <input
                                    className="ds-input ds-entry-input"
                                    inputMode="decimal"
                                    placeholder={mode === 'swap' ? 'جملة' : titles[mode].chip}
                                    value={values[row.id] !== undefined ? values[row.id] : ''}
                                    onChange={(event) => setValues((prev) => ({ ...prev, [row.id]: event.target.value }))}
                                    aria-label={`${titles[mode].chip} ${row.title}`}
                                />
                                {mode === 'swap' && (
                                    <input
                                        className="ds-input ds-entry-input"
                                        inputMode="decimal"
                                        placeholder="قطاعي"
                                        value={retailValues[row.id] !== undefined ? retailValues[row.id] : ''}
                                        onChange={(event) => setRetailValues((prev) => ({ ...prev, [row.id]: event.target.value }))}
                                        aria-label={`قطاعي ${row.title}`}
                                    />
                                )}
                            </span>
                        </div>
                    );
                })}
            </div>
            {shown.length > 200 && <p className="ds-hint">{`بيتعرض أول 200 من ${shown.length} — ابحث بالاسم توصل للباقي.`}</p>}
            <button type="button" className="ds-add-btn ds-add-line" onClick={() => { void save(); }} disabled={changed.length === 0}>
                <Icon name="check" size={18} />
                <span>{changed.length ? `احفظ ${changed.length} تعديل` : 'اكتب سعر الأول'}</span>
            </button>
        </SectionCard>
    );
}
