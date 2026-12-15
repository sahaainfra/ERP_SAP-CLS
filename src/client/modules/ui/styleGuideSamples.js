// Synthetic examples for the Style Guide. Both money formats use the same amount.
const sampleAmount = 123456789;
export const fitExamples = [
  { label: 'parts.attendance', shortLabel: 'parts.attendance.short', kind: 'people', value: 142 },
  { label: 'parts.vendor', shortLabel: 'parts.vendor.short', kind: 'money', amount: sampleAmount, value: '₹ ' + sampleAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) },
  { label: 'parts.activities', shortLabel: 'parts.activities.short', kind: 'progress', value: 85, unit: '%' },
  { label: 'parts.attendanceHi', kind: 'people', tint: 'teal', value: 318 },
];

export const SAMPLE_STATUSES = ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'COMPLETED', 'RETURNED', 'AT_RISK', 'REJECTED', 'OVERDUE', 'CRITICAL', 'CANCELLED'];
