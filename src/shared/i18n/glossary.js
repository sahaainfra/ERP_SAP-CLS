// PACK-59: the glossary of construction and statutory terms that site teams, accountants and the forms they fill say in English, whatever the
// language of the screen. A translation keeps them in Latin letters (DPR, not డీపీఆర్ or डीपीआर); scripts/i18n_coverage.mjs checks it and the
// translators' export lists them. A word people say in their own language (a PIN code is పిన్ కోడ్) is not here.
export const KEEP_IN_ENGLISH = Object.freeze([
  'DPR', 'GRN', 'BOQ', 'MB', 'RA', 'QR', 'OTP', 'GST', 'GSTIN', 'PAN', 'TDS', 'PDF', 'CSV', 'UTR', 'IFSC', 'NCR', 'RFI', 'PTW', 'UAN', 'ESI', 'PF',
  'PO', 'WO', 'HSE', 'ERP', 'SKU', 'IRN', 'EMD', 'LD',
]);

/** What each term means, for the translators' export and the review. */
export const GLOSSARY_NOTES = Object.freeze({
  DPR: 'Daily progress report', GRN: 'Goods receipt note', BOQ: 'Bill of quantities', MB: 'Measurement book', RA: 'Running account (bill)', QR: 'QR code',
  OTP: 'One-time password', GST: 'Goods and services tax', GSTIN: 'GST identification number', PAN: 'Permanent account number', TDS: 'Tax deducted at source',
  PDF: 'PDF file', CSV: 'CSV file', UTR: 'Unique transaction reference (bank)', IFSC: 'Bank branch code', NCR: 'Non-conformance report', RFI: 'Request for inspection / information',
  PTW: 'Permit to work', UAN: 'Universal account number (PF)', ESI: 'Employees\' state insurance', PF: 'Provident fund', PO: 'Purchase order', WO: 'Work order',
  HSE: 'Health, safety and environment', ERP: 'This application', SKU: 'Stock keeping unit', IRN: 'Invoice reference number (e-invoice)', EMD: 'Earnest money deposit', LD: 'Liquidated damages',
});
