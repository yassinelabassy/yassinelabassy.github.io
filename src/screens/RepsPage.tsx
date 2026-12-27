import React from 'react';

import { LiveListSection } from '../shared';

export function RepsPage() {
    return (
        <LiveListSection
            title="المناديب"
            chipWord="مندوب"
            lead="الاسم، ومنطقته، ونسبة عمولته."
            collection="reps"
            label="ابحث في المناديب"
            placeholder="اسم المندوب أو منطقته"
            emptyText="لسه مفيش مناديب. من زرار الإضافة تضيف مندوب، ومنطقته، ونسبة عمولته."
        />
    );
}

export default RepsPage;
