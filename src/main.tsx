import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { initStore } from './store';
import './sdk.css';
import './style.css';

const mount = () => {
    // الهيكل اللي في index.html بيتشال أول ما التطبيق يرسم نفسه
    const boot = document.getElementById('boot');
    if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
    createRoot(document.getElementById('root')!).render(
        <BrowserRouter>
            <App />
        </BrowserRouter>,
    );
};

// البيانات بتتقرأ قبل أول رسم، عشان أول شاشة تطلع والقايمة جاهزة
initStore().then(mount).catch(mount);
