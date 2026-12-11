import base from './playwright.config.js';

export default {
  ...base,
  testMatch: ['rmc-production.spec.js', 'rmc-costing.spec.js', 'rmc-plants.spec.js', 'rmc-route-access.spec.js'],
  use: process.env.PW_EXE ? {
    ...base.use,
    channel: undefined,
    launchOptions: { ...base.use.launchOptions, executablePath: process.env.PW_EXE },
  } : base.use,
  projects: [...base.projects, { name: 'tablet', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } }],
};
