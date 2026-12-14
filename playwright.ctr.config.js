import base from './playwright.config.js';

// The contract, subcontract, PVC and LD routes P594–P612 and the measurement book P613–P615 at desktop, tablet and phone. Set PW_EXE to use an installed Chromium.
export default {
  ...base,
  testMatch: ['ctr-registers.spec.js', 'ctr-route-access.spec.js', 'ctr-contracts.spec.js', 'ctr-securities.spec.js', 'ctr-claims.spec.js', 'ctr-workorders.spec.js', 'ctr-subcontractors.spec.js', 'ctr-variations.spec.js', 'ctr-registers-p600.spec.js', 'ctr-docbar.spec.js', 'ctr-pvc.spec.js', 'ctr-pvc-p610.spec.js', 'bill-mb.spec.js', 'bill-mb-p613.spec.js', 'bill-qty-p616.spec.js', 'bill-cert-p621.spec.js', 'bill-sub-p626.spec.js', 'bill-hub-p631.spec.js', 'bill-cvr-p632.spec.js', 'bill-cvr.spec.js', 'bill-cert.spec.js', 'p633-probe.spec.js', 'bill-ledger-p633.spec.js', 'fin-p638.spec.js', 'p641-probe.spec.js', 'p646-probe.spec.js', 'p651-probe.spec.js', 'p656-probe.spec.js', 'p661-probe.spec.js', 'gst-p661.spec.js', 'p666-probe.spec.js', 'fa-p666.spec.js', 'p676-probe.spec.js', 'p671-probe.spec.js', 'cl-p676.spec.js', 'p681-probe.spec.js', 'icr-p681.spec.js', 'p683-probe.spec.js', 'jvm-p683.spec.js', 'p685-probe.spec.js', 'pay-p685.spec.js', 'p691-probe.spec.js', 'pay-p691.spec.js', 'p696-probe.spec.js', 'pay-p696.spec.js', 'p701-probe.spec.js', 'close-p701.spec.js', 'p705-probe.spec.js', 'close-p705.spec.js', 'p709-probe.spec.js', 'close-p709.spec.js', 'p713-probe.spec.js', 'close-p713.spec.js', 'p716-probe.spec.js', 'bi-p716.spec.js', 'p719-probe.spec.js', 'bi-p719.spec.js', 'p722-probe.spec.js', 'bi-p722.spec.js', 'p726-probe.spec.js', 'bi-p726.spec.js', 'p729-probe.spec.js', 'bi-p729.spec.js', 'p731-probe.spec.js', 'bi-p731.spec.js', 'p734-probe.spec.js', 'ai-p734.spec.js', 'p737-probe.spec.js', 'ai-p737.spec.js', 'p741-probe.spec.js', 'adm-p741.spec.js', 'p744-probe.spec.js', 'adm-p744.spec.js', 'p747-probe.spec.js', 'adm-p747.spec.js', 'p749-probe.spec.js', 'adm-p749.spec.js', 'p751-probe.spec.js', 'adm-p751.spec.js', 'p753-probe.spec.js', 'adm-p753.spec.js', 'p756-probe.spec.js', 'adm-p756.spec.js', 'p757-probe.spec.js', 'adm-p757.spec.js', 'p759-probe.spec.js', 'adm-p759.spec.js', 'p762-probe.spec.js', 'adm-p762.spec.js', 'pl-p671.spec.js', 'pm-p651.spec.js', 'ar-p656.spec.js', 'pe-p646.spec.js', 'gl-p641.spec.js'],
  use: process.env.PW_EXE ? {
    ...base.use,
    channel: undefined,
    launchOptions: { ...base.use.launchOptions, executablePath: process.env.PW_EXE },
  } : base.use,
  projects: [...base.projects, { name: 'tablet', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } }],
};
