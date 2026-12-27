import React, { useMemo, useState } from 'react';

import { EmptyHint, Icon, SectionCard, buildStockIndex, invoiceEditsFor, money, norm, num, parseProduct, stockQty, stockRowFor, useLiveItems } from '../shared';

import { syncNow } from '../sync';

type Kind = 'all' | 'nocost' | 'noretail' | 'nowholesale' | 'swap';

type FixRow = {
    id: string;
    title: string;
    code: string;
    section: string;
    qty: number;
    cost: string;
    wholesale: string;
    retail: string;
    kinds: Kind[];
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const median = (values: number[]) => {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
};

// بيغيّر «شراء X» و«جملة X» في وصف الصنف، وبيسيب الكود والوحدة والتصنيف زي ما هم
const detailWithPrices = (detail: unknown, cost: string, wholesale: string) => {
    const parts = String(detail ?? '').split('·').map((part) => part.trim()).filter(Boolean);
    const put = (label: 'شراء' | 'جملة', value: string) => {
        const clean = String(value || '').trim().replace(/[^\d.]/g, '');
        const at = parts.findIndex((part) => new RegExp(`^${label}`).test(part));
        if (!clean) { if (at >= 0) parts.splice(at, 1); return; }
        if (at >= 0) parts[at] = `${label} ${clean}`;
        else parts.push(`${label} ${clean}`);
    };
    put('شراء', cost);
    put('جملة', wholesale);
    return parts.join(' · ');
};

const KINDS: Array<{ key: Kind; label: string }> = [
    { key: 'all', label: 'الكل' },
    { key: 'nocost', label: 'بدون شراء' },
    { key: 'noretail', label: 'بدون قطاعي' },
    { key: 'nowholesale', label: 'بدون جملة' },
    { key: 'swap', label: 'جملة أعلى من قطاعي' },
];

export function PriceEditPage() {
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    const [kind, setKind] = useState<Kind>('all');
    const [query, setQuery] = useState('');
    const [note, setNote] = useState('');
    const [noteKind, setNoteKind] = useState<'bad' | 'warn' | 'ok'>('bad');
    const [busy, setBusy] = useState(false);
    const [values, setValues] = useState<Record<string, { cost?: string; wholesale?: string; retail?: string }>>({});

    const { rows, counts, ratios } = useMemo(() => {
        const index = buildStockIndex(products, stockRows);
        const all: FixRow[] = [];
        for (const item of products) {
            const parsed = parseProduct(item);
            const qty = stockQty(stockRowFor(index, parsed));
            if (!(qty > 0)) continue;
            const cost = num(parsed.cost);
            const wholesale = num(parsed.wholesale);
            const retail = num(parsed.retail);
            const kinds: Kind[] = [];
            if (cost <= 0) kinds.push('nocost');
            if (retail <= 0) kinds.push('noretail');
            if (wholesale <= 0) kinds.push('nowholesale');
            if (wholesale > 0 && retail > 0 && wholesale > retail) kinds.push('swap');
            if (!kinds.length) continue;
            all.push({
                id: String(item.id ?? ''),
                title: parsed.title,
                code: parsed.code,
                section: parsed.category,
                qty,
                cost: parsed.cost,
                wholesale: parsed.wholesale,
                retail: parsed.retail,
                kinds,
            });
        }
        const withCost = all.filter((row) => num(row.cost) > 0 && num(row.wholesale) > 0);
        const costRatio = median(withCost.map((row) => num(row.cost) / num(row.wholesale))) || 0.9;
        const withRetail = all.filter((row) => num(row.retail) > 0 && num(row.wholesale) > 0);
        const retailRatio = median(withRetail.map((row) => num(row.retail) / num(row.wholesale))) || 1.1;
        const counts: Record<Kind, number> = {
            all: all.length,
            nocost: all.filter((row) => row.kinds.indexOf('nocost') !== -1).length,
            noretail: all.filter((row) => row.kinds.indexOf('noretail') !== -1).length,
            nowholesale: all.filter((row) => row.kinds.indexOf('nowholesale') !== -1).length,
            swap: all.filter((row) => row.kinds.indexOf('swap') !== -1).length,
        };
        all.sort((a, b) => (b.qty - a.qty) || a.title.localeCompare(b.title, 'ar'));
        return { rows: all, counts, ratios: { costRatio, retailRatio } };
    }, [products, stockRows]);

    const q = norm(query);
    const shown = rows
        .filter((row) => (kind === 'all' ? true : row.kinds.indexOf(kind) !== -1))
        .filter((row) => (q ? norm(`${row.title} ${row.code} ${row.section}`).indexOf(q) !== -1 : true));

    const field = (row: FixRow, name: 'cost' | 'wholesale' | 'retail') => {
        const edited = values[row.id]?.[name];
        return edited !== undefined ? edited : row[name];
    };
    const changed = rows.filter((row) => (['cost', 'wholesale', 'retail'] as const).some((name) => {
        const edited = values[row.id]?.[name];
        return edited !== undefined && num(edited) !== num(row[name]);
    }));

    const suggest = (row: FixRow, name: 'cost' | 'wholesale' | 'retail') => {
        if (String(field(row, name)).trim() !== '') return 0;
        const wholesale = num(field(row, 'wholesale'));
        const cost = num(field(row, 'cost'));
        const retail = num(field(row, 'retail'));
        if (name === 'cost') return wholesale > 0 ? round2(wholesale * ratios.costRatio) : 0;
        if (name === 'retail') return wholesale > 0 ? round2(wholesale * ratios.retailRatio) : cost > 0 ? round2(cost / ratios.costRatio) : 0;
        return cost > 0 ? round2(cost / ratios.costRatio) : retail > 0 ? round2(retail / ratios.retailRatio) : 0;
    };

    const save = async () => {
        const edits = invoiceEditsFor('products');
        if (!edits) { setNoteKind('bad'); setNote('مش قادر أعدّل الأصناف دلوقتي — افتح التطبيق من حسابك.'); return; }
        setBusy(true);
        let done = 0;
        for (const row of changed) {
            const source = products.find((item) => String(item.id ?? '') === row.id);
            if (!source) continue;
            const costEdited = values[row.id]?.cost;
            const wholesaleEdited = values[row.id]?.wholesale;
            const retailEdited = values[row.id]?.retail;
            const props: Record<string, string> = {};
            if ((costEdited !== undefined && num(costEdited) !== num(row.cost)) || (wholesaleEdited !== undefined && num(wholesaleEdited) !== num(row.wholesale))) {
                props.detail = detailWithPrices(
                    source.detail,
                    costEdited !== undefined ? String(num(costEdited)) : row.cost,
                    wholesaleEdited !== undefined ? String(num(wholesaleEdited)) : row.wholesale,
                );
            }
            if (retailEdited !== undefined && num(retailEdited) !== num(row.retail)) props.price = String(num(retailEdited));
            if (!Object.keys(props).length) continue;
            try {
                edits.update(row.id, props);
                done += 1;
            } catch (error) { /* الصف اللي فشل بيفضل زي ما هو */ }
        }
        setValues({});
        setBusy(false);
        if (!done) { setNoteKind('bad'); setNote('مفيش تعديلات تتحفظ.'); return; }
        setNoteKind('warn');
        setNote(`اتحفظ ${done} صنف. بنزامن دلوقتي…`);
        try {
            const result = await syncNow();
            setNoteKind(result.ok ? 'ok' : 'warn');
            setNote(result.ok ? `اتحفظ ${done} صنف واتزامن مع السيرفر.` : `اتحفظ ${done} صنف على الجهاز، والمزامنة هتحصل لما النت/الجلسة ترجع.`);
        } catch (error) {
            setNoteKind('warn');
            setNote(`اتحفظ ${done} صنف على الجهاز.`);
        }
    };

    return (
        <SectionCard
            title="تصحيح الأسعار"
            chip={`${counts.all} صنف`}
            lead="سعر الشراء والجملة والقطاعي في مكان واحد، والأرقام اللي عندك ظاهرة جاهزة. عدّل اللي تحبه واحفظ مرة واحدة — الحفظ بيمسك اللي اتغيّر بس وبيزامن على طول. المقترح بيتعرض في الخانة الفاضية بس، ومش بيتكتب غير لما تدوس عليه."
        >
            <div className="ds-field">
                <input className="ds-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث باسم الصنف أو الكود" />
            </div>
            <div className="ds-edit-actions">
                {KINDS.map((entry) => (
                    <button
                        key={entry.key}
                        type="button"
                        className={`ds-catchip${kind === entry.key ? ' is-on' : ''}`}
                        onClick={() => setKind(entry.key)}
                    >
                        {`${entry.label} (${counts[entry.key]})`}
                    </button>
                ))}
            </div>
            {note && <div className={`ds-catnote${noteKind === 'ok' ? ' is-ok' : noteKind === 'warn' ? ' is-warn' : ''}`}>{note}</div>}
            {shown.length === 0 && <EmptyHint text="مفيش أصناف في الحالة دي." />}
            <div className="ds-entry-list">
                {shown.slice(0, 80).map((row) => (
                    <div className={`ds-entry-row is-price is-stack${changed.indexOf(row) !== -1 ? ' is-dirty' : ''}`} key={row.id}>
                        <span className="ds-entry-main">
                            <b>{row.title}</b>
                            <small>{[row.code, row.section].filter(Boolean).join(' · ') || 'بدون كود'}</small>
                            <small>{`الكمية ${money(row.qty)}`}</small>
                        </span>
                        <div className="ds-price3">
                            {(['cost', 'wholesale', 'retail'] as const).map((name) => (
                                <label key={name}>
                                    <small>{name === 'cost' ? 'شراء' : name === 'wholesale' ? 'جملة' : 'قطاعي'}</small>
                                    <input
                                        className="ds-input"
                                        inputMode="decimal"
                                        value={field(row, name)}
                                        onChange={(event) => setValues((prev) => ({ ...prev, [row.id]: { ...prev[row.id], [name]: event.target.value } }))}
                                        aria-label={`${name === 'cost' ? 'شراء' : name === 'wholesale' ? 'جملة' : 'قطاعي'} ${row.title}`}
                                    />
                                </label>
                            ))}
                        </div>
                        <div className="ds-price3-sug">
                            {(['cost', 'wholesale', 'retail'] as const).map((name) => {
                                const value = suggest(row, name);
                                if (!(value > 0)) return null;
                                const label = name === 'cost' ? 'شراء' : name === 'wholesale' ? 'جملة' : 'قطاعي';
                                return (
                                    <button
                                        key={name}
                                        type="button"
                                        className="ds-link-btn ds-suggest-fill"
                                        onClick={() => setValues((prev) => ({ ...prev, [row.id]: { ...prev[row.id], [name]: String(value) } }))}
                                    >
                                        {`مقترح ${label}: ${money(value)} — استخدمه`}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
            {shown.length > 80 && <p className="ds-hint">{`بيتعرض أول 80 من ${shown.length} — ابحث بالاسم توصل للباقي.`}</p>}
            <button type="button" className="ds-add-btn ds-add-line" onClick={() => { void save(); }} disabled={busy || changed.length === 0}>
                <Icon name="check" size={18} />
                <span>{busy ? 'بيحفظ…' : changed.length ? `احفظ ${changed.length} تعديل` : 'عدّل سعر الأول'}</span>
            </button>
        </SectionCard>
    );
}

export default PriceEditPage;
