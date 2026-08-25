import React from 'react';
import type { Job } from '@titan/common';
export interface JobCardProps {
    job: Job;
    selected?: boolean;
    onClick?: () => void;
    onCancel?: () => void;
    className?: string;
}
export declare function JobCard({ job, selected, onClick, onCancel, className }: JobCardProps): React.JSX.Element;
//# sourceMappingURL=JobCard.d.ts.map