// PACK-51: which pages have role-guide steps (task ids by route), small enough for the Help panel of the first download; the steps
// themselves are in site-roles.js and load with the Help page. tests/guides.test.js checks this index against site-roles.js.
export const GUIDE_ROUTES = Object.freeze({
  '/field': ['start'], '/att/punch': ['punch'], '/field/sync': ['sync'], '/site/dpr-entry': ['dpr'], '/proc/material-requests/new': ['mr'],
  '/qa/inspection-requests/new': ['ir'], '/engg/rfi-raise': ['rfi'], '/site/hindrances': ['hindrance'], '/site/daily-plans': ['dailyplan'],
  '/site/wa-mobile': ['wa'], '/att/crew-punch': ['crewpunch'], '/att/today': ['today'], '/att/regularisation': ['regularise'],
  '/att/overtime': ['overtime'], '/plan/weekly': ['weekly'], '/inv/gate-entry': ['gate'], '/inv/grn-new': ['grn'], '/inv/issue-new': ['issue'],
  '/inv/site-returns': ['returns'], '/inv/blind-count': ['count'],
});
