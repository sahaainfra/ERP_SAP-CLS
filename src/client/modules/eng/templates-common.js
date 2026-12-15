// What the template pages share (part 04.11).
export const TEMPLATE_STATUS = { DRAFT: ['draft', 'engChoice.Draft'], IN_REVIEW: ['submitted', 'engChoice.InApproval'], ACTIVE: ['approved', 'devices.active'], RETIRED: ['cancelled', 'engChoice.Retired'], REJECTED: ['rejected', 'approveLink.titleRejected'] };
export const DELIVERY_STATUS = { QUEUED: ['submitted', 'engChoice.Queued'], SENT: ['info', 'document.sent'], DELIVERED: ['approved', 'engChoice.Delivered'], READ: ['approved', 'engChoice.Read'], FAILED: ['rejected', 'engChoice.Failed'], BLOCKED: ['rejected', 'controlPoints.blocked'], PUBLISHED: ['approved', 'engChoice.Published'], DOWNLOADED: ['info', 'engChoice.Opened'] };
export const CHANNEL = { DOWNLOAD: 'document.download', EMAIL: 'templateEditor.eMail', WHATSAPP: 'ruleBuilder.whatsapp', MESSAGE: 'alertRules.message', PORTAL: 'engChoice.Portal' };
export const PURPOSE = { OFFICIAL: 'engChoice.Official', ARCHIVAL: 'engChoice.ArchivalPdfAProfile', MILESTONE: 'engChoice.AtApproval' };
export const templateLink = (id) => `/admin/templates/editor?id=${id}`;
export const generatedLink = (id) => `/documents/generated?id=${id}`;
/** A PDF blob opened in a new tab, or saved when `save` is true. */
export function showBlob(blob, name, save = false) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener', ...(save ? { download: name } : {}) });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
