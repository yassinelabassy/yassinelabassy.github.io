import React, { useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getRows, liveListEdits, subscribe } from './store';

export { Routes, Route } from 'react-router-dom';

export function FileRouter({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}

export function FileCard({ children, className, lang, dir, width }: any) {
    return (
        <main dir={dir || 'rtl'} lang={lang || 'ar'} className={'file-card' + (className ? ' ' + className : '')} data-width={width || 'fluid'}>
            {children}
        </main>
    );
}

export function FileButton({ children, className, onClick, type, disabled, ...rest }: any) {
    return (
        <button
            type={type || 'button'}
            className={'file-button' + (className ? ' ' + className : '')}
            onClick={onClick}
            disabled={disabled}
            {...rest}
        >
            {children}
        </button>
    );
}

export function NavLink({ to, children, className, end, onClick }: any) {
    const location = useLocation();
    const path = location.pathname.replace(/\/+$/, '') || '/';
    const target = String(to || '/').replace(/\/+$/, '') || '/';
    const active = end ? path === target : path === target || path.indexOf(target + '/') === 0;
    return (
        <Link
            to={to}
            className={(className || '') + (active ? ' active' : '')}
            aria-current={active ? 'page' : undefined}
            onClick={onClick}
            data-discover="true"
        >
            {children}
        </Link>
    );
}

export function ChoiceRow({ label, options, value, onChange }: any) {
    const list = Array.isArray(options) ? options : [];
    return (
        <div className="file-choice">
            {label ? <span className="file-choice-label">{label}</span> : null}
            <div className="file-choice-row">
                {list.map((option: any) => {
                    const on = String(option.value) === String(value);
                    return (
                        <button
                            key={String(option.value)}
                            type="button"
                            className={'file-choice-option' + (on ? ' is-on' : '')}
                            aria-pressed={on}
                            onClick={() => onChange && onChange(option.value)}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

export function List({ collection, checks }: any) {
    const items = useLiveItems(collection);
    const [open, setOpen] = useState<string | null>(null);
    if (!items.length) return null;
    return (
        <ul className="file-list">
            {items.map((item: any, index: number) => {
                const id = String(item.id ?? index);
                const lifted = open === id;
                const title = String(item.title ?? '');
                const detail = String(item.detail ?? '');
                const price = String(item.price ?? '');
                return (
                    <li className="file-list-row" key={id} data-lifted={lifted ? '' : undefined}>
                        <span className="file-list-pillow" aria-hidden="true" />
                        <div className="file-list-card" data-lifted={lifted ? '' : undefined}>
                            <div className="file-list-stack">
                                <div className="file-list-summary">
                                    <div className="file-list-text">
                                        <span className="file-list-title">{title}</span>
                                        {detail ? <span className="file-list-sub">{detail}</span> : null}
                                    </div>
                                    {price ? <span className="file-list-price">{price}</span> : null}
                                </div>
                                <button
                                    type="button"
                                    className="file-list-hit"
                                    aria-label={title}
                                    aria-expanded={lifted}
                                    onClick={() => setOpen(lifted ? null : id)}
                                />
                            </div>
                            <div className="file-list-reveal">
                                <div className="file-list-reveal-inner">
                                    <div className="file-list-details">
                                        <div className="file-list-body">
                                            <div className="file-list-head">
                                                <span className="file-list-shows">
                                                    <button type="button" className="file-list-more" onClick={() => setOpen(null)}>
                                                        اقفل
                                                    </button>
                                                </span>
                                            </div>
                                            {detail ? (
                                                <div className="file-list-group">
                                                    <span className="file-list-sub" data-note>{detail}</span>
                                                </div>
                                            ) : null}
                                            {price ? (
                                                <div className="file-list-group">
                                                    <div className="file-list-price-line">
                                                        <span className="file-list-price">{price}</span>
                                                    </div>
                                                </div>
                                            ) : null}
                                            {checks ? (
                                                <div className="file-list-foot">
                                                    <label className="file-list-check-line">
                                                        <input
                                                            type="checkbox"
                                                            checked={!!item.done}
                                                            onChange={() => liveListEdits(collection).update(id, { done: !item.done })}
                                                        />
                                                        <span>اتسلّم</span>
                                                    </label>
                                                </div>
                                            ) : null}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

export function useLiveItems(collection: string): Array<Record<string, any>> {
    return useSyncExternalStore(
        subscribe,
        () => getRows(collection),
        () => getRows(collection),
    );
}

export function liveListEditsFor(collection: string) {
    return liveListEdits(collection);
}

export { liveListEdits };

export function useFileContext() {
    return { ready: true, owner: true };
}

export function useWakeAgent() {
    return { wake: async () => null };
}
