import React, { useMemo, useState } from 'react';

import { EmptyHint, Icon, SectionCard, invoiceEditsFor, money, norm, orphanStockRows, parseProduct, useDeletedProductKeys, useLiveItems } from '../shared';

import { syncNow } from '../sync';

// الأربعة اللي اتوافق عليهم: سطور مخزون بكمية ومفيش لها صنف في القايمة
const APPROVED = [
    'شاسية معدن اسود بيانو',
    'مفتاح اتوماتيك 10,32 A الزفتاوي',
    'مفتاح ديفاتوري 3طرف سلم اسود',
    'مفتاح سخان 20امبير عريض',
];

// القسم اللي الأصناف الجديدة بتتضاف فيه
const SECTION = 'الزفتاوي عادي';

// مفتاح مقارنة واسع: بيتجاهل المسافات والرموز و«ال» والفروق في الأرقام والكتابة،
// عشان الصنف اللي موجود باسم «مفتاح سخان ٢٠ امبير عريض» يتعرف قبل ما نضيف نسخة تانية منه
const looseKey = (value: unknown) => String(value ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[\u0623\u0625\u0622\u0671]/g, 'ا')
    .replace(/\u0649/g, 'ي')
    .replace(/\u0629/g, 'ه')
    .replace(/ديفاتوري|ديفاتورى|ديفاتر/g, 'ديفاتر')
    .replace(/اوتوماتيك|أتوماتيك/g, 'اتوماتيك')
    .replace(/[\s\-\.,×*+_/\\·]/g, '')
    .toLowerCase();

type Row = {
    title: string;
    stockId: string;
    stockDetail: string;
    qty: number;
    min: string;
    wholesale: string;
    retail: string;
    cost: string;
    action: 'add' | 'link';
    linkTitle: string;
    linkRetail: string;
};

export function OrphanStockPage() {
    const products = useLiveItems('products');
    const stockRows = useLiveItems('stock');
    const hidden = useDeletedProductKeys();
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [restNote, setRestNote] = useState('');
    const [restBusy, setRestBusy] = useState(false);

    const { rows, others } = useMemo(() => {
        const orphans = orphanStockRows(products, stockRows, hidden);
        const keys = products.map((item) => {
            const parsed = parseProduct(item);
            return { title: String(item.title ?? ''), key: looseKey(item.title), retail: parsed.retail };
        });
        const picked: Row[] = [];
        const used = new Set<string>();
        for (const name of APPROVED) {
            const hit = orphans.find((row) => norm(row.title) === norm(name));
            if (!hit) continue;
            used.add(hit.id);
            const match = keys.find((entry) => entry.key === looseKey(hit.title) || entry.key === looseKey(name));
            picked.push({
                title: hit.title,
                stockId: hit.id,
                stockDetail: hit.detail,
                qty: hit.qty,
                min: hit.min,
                wholesale: hit.wholesale,
                retail: hit.retail,
                cost: hit.cost,
                action: match ? 'link' : 'add',
                linkTitle: match ? match.title : '',
                linkRetail: match ? match.retail : '',
            });
        }
        picked.sort((a, b) => b.qty - a.qty);
        return { rows: picked, others: orphans.filter((row) => !used.has(row.id)) };
    }, [products, stockRows, hidden]);

    const addCount = rows.filter((row) => row.action === 'add').length;
    const linkCount = rows.length - addCount;

    const run = async () => {
        const productEdits = invoiceEditsFor('products');
        const stockEdits = invoiceEditsFor('stock');
        if (!productEdits) { setNote('مش قادر أعدّل الأصناف دلوقتي — افتح التطبيق من حسابك.'); return; }
        setBusy(true);
        let added = 0;
        let linked = 0;
        for (const row of rows) {
            if (row.action === 'add') {
                const detail = [
                    row.wholesale ? `جملة ${row.wholesale}` : '',
                    row.cost ? `شراء ${row.cost}` : '',
                    `تصنيف ${SECTION}`,
                ].filter(Boolean).join(' · ');
                try {
                    productEdits.add({ title: row.title, detail, price: row.retail || '' });
                    added += 1;
                } catch (error) { /* السطر اللي فشل بيفضل على الشاشة */ }
            } else if (stockEdits) {
                try {
                    stockEdits.update(row.stockId, { title: row.linkTitle, detail: row.stockDetail });
                    linked += 1;
                } catch (error) { /* نفس الحكاية */ }
            }
        }
        setBusy(false);
        if (!added && !linked) { setNote('مفيش حاجة اتعدلت.'); return; }
        const parts = [added ? `اتضاف ${added} صنف في قسم ${SECTION}` : '', linked ? `اتربط ${linked} سطر مخزون بصنفه الموجود` : ''].filter(Boolean).join(' و');
        setNote(`${parts}. بنزامن دلوقتي…`);
        try {
            const result = await syncNow();
            setNote(result.ok ? `${parts} واتزامنوا مع السيرفر.` : `${parts} على الجهاز، والمزامنة هتحصل لما النت/الجلسة ترجع.`);
        } catch (error) {
            setNote(`${parts} على الجهاز.`);
        }
    };

    // الباقي: بيتضافوا أصناف جديدة من غير قسم (بيظهروا تحت «بدون تصنيف») وهو يرتبهم بعد كده
    const addRest = async () => {
        const edits = invoiceEditsFor('products');
        if (!edits) { setRestNote('مش قادر أضيف أصناف دلوقتي — افتح التطبيق من حسابك.'); return; }
        setRestBusy(true);
        let done = 0;
        for (const row of others) {
            const detail = [row.wholesale ? `جملة ${row.wholesale}` : '', row.cost ? `شراء ${row.cost}` : ''].filter(Boolean).join(' · ');
            try {
                edits.add({ title: row.title, detail, price: row.retail || '' });
                done += 1;
            } catch (error) { /* السطر اللي فشل بيفضل على الشاشة */ }
        }
        setRestBusy(false);
        if (!done) { setRestNote('مفيش أصناف اتضافت.'); return; }
        setRestNote(`اتضاف ${done} صنف في «بدون تصنيف». بنزامن دلوقتي…`);
        try {
            const result = await syncNow();
            setRestNote(result.ok ? `اتضاف ${done} صنف في «بدون تصنيف» واتزامنوا مع السيرفر.` : `اتضاف ${done} صنف على الجهاز، والمزامنة هتحصل لما النت/الجلسة ترجع.`);
        } catch (error) {
            setRestNote(`اتضاف ${done} صنف على الجهاز.`);
        }
    };

    return (
        <>
            <SectionCard
                title="أصناف في المخزون ومش في القايمة"
                chip={`${rows.length} صنف · ${money(rows.reduce((sum, row) => sum + row.qty, 0))} قطعة`}
                lead="الكميات دي متسجلة في المخزون بس مش مربوطة بصنف في القايمة، فمش بتدخل الجرد ولا قيمة المخزون ومش بتنفع تتباع. الزرار بيضيف اللي مش موجود، وبيوصل اللي صنفه موجود بالفعل — من غير صنف مكرر ومن غير أي تغيير في الكميات."
            >
                {note && <div className="ds-catnote">{note}</div>}
                {rows.length === 0 && <EmptyHint text="الأربعة اتظبطوا — كل سطر مخزون له صنف في القايمة." />}
                <div className="ds-entry-list">
                    {rows.map((row) => (
                        <div className="ds-entry-row is-price" key={row.stockId}>
                            <span className="ds-entry-main">
                                <b>{row.title}</b>
                                <small>{`الكمية ${money(row.qty)}${row.min ? ` · الحد الأدنى ${row.min}` : ''}`}</small>
                                {row.action === 'add' ? (
                                    <small>{`هيتضاف صنف جديد في قسم ${SECTION} · ${row.wholesale || row.cost || row.retail ? `جملة ${row.wholesale || '—'} · شراء ${row.cost || '—'} · قطاعي ${row.retail || '—'}` : 'من غير أسعار — تكتبها بعد كده'}`}</small>
                                ) : (
                                    <small>{`صنفه موجود بالفعل في القايمة باسم «${row.linkTitle}»${row.linkRetail ? ` (قطاعي ${row.linkRetail})` : ''} — هيتوصل بسطر المخزون، مش هيتضاف صنف جديد`}</small>
                                )}
                            </span>
                        </div>
                    ))}
                </div>
                {rows.length > 0 && (
                    <button type="button" className="ds-add-btn ds-add-line" onClick={() => { void run(); }} disabled={busy}>
                        <Icon name="check" size={18} />
                        <span>{busy ? 'بيظبط…' : `أضف ${addCount} واربط ${linkCount}`}</span>
                    </button>
                )}
                <p className="ds-hint">{`عدد أصناف القايمة دلوقتي: ${money(products.length)}. المخزون مش هيتغير: الكميات بتتقرأ من نفس السطور.`}</p>
            </SectionCard>

            {others.length > 0 && (
                <SectionCard
                    title="أصناف في المخزون ومش في القايمة — أسماء قريبة من أصناف موجودة"
                    chip={`${others.length} صنف · ${money(others.reduce((sum, row) => sum + row.qty, 0))} قطعة`}
                    lead="دي اختلاف كتابة في اسم صنف موجود (زي «ديفاتر» و«ديفاتوري»، أو أرقام عربي وانجليزي). الزرار بيضيفهم كأصناف جديدة في قسم «بدون تصنيف» بكمياتهم زي ما هي — من غير سطر مخزون جديد ومن غير أي تغيير في الكمية — وبعدها يرتبهم هو من المنتجات وينقل كل واحد لقسمه. الأسعار اللي على سطر المخزون بتتنقل معاهم، واللي مش موجود يتكتب من شاشة تصحيح الأسعار."
                >
                    {restNote && <div className="ds-catnote">{restNote}</div>}
                    <div className="ds-entry-list">
                        {others.map((row) => (
                            <div className="ds-entry-row" key={row.id}>
                                <span className="ds-entry-main">
                                    <b>{row.title}</b>
                                    <small>{`الكمية ${money(row.qty)}${row.min ? ` · الحد الأدنى ${row.min}` : ''}`}</small>
                                </span>
                            </div>
                        ))}
                    </div>
                    <button type="button" className="ds-add-btn ds-add-line" onClick={() => { void addRest(); }} disabled={restBusy}>
                        <Icon name="check" size={18} />
                        <span>{restBusy ? 'بيضيف…' : `أضف ${others.length} صنف في «بدون تصنيف»`}</span>
                    </button>
                </SectionCard>
            )}
        </>
    );
}

export default OrphanStockPage;
