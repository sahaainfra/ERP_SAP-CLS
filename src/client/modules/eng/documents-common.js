// What the document pages share (part 04.10).
export const STATUS = { DRAFT: ['draft', 'engChoice.Draft'], IN_REVIEW: ['submitted', 'engChoice.InApproval'], ISSUED: ['approved', 'engChoice.Issued'], ARCHIVED: ['cancelled', 'engChoice.Archived'], CANCELLED: ['cancelled', 'verify.cancelled'] };
export const VERSION_STATUS = { DRAFT: ['draft', 'engChoice.Draft'], RETURNED: ['returned', 'accountabilityReport.returned'], IN_REVIEW: ['submitted', 'engChoice.InApproval'], ISSUED: ['approved', 'generatedDocuments.current'], SUPERSEDED: ['cancelled', 'verify.superseded'], REJECTED: ['rejected', 'approveLink.titleRejected'] };
export const LEVELS = { PUBLIC: 'engChoice.Public', INTERNAL: 'engChoice.Internal', CONFIDENTIAL: 'engChoice.Confidential', RESTRICTED: 'engChoice.Restricted' };
export const RETENTION = { permanent: 'engChoice.Permanent', statutory: 'engChoice.Statutory', standard: 'engChoice.Standard', short: 'engChoice.Short' };
export const docLink = (id) => `/documents/document?id=${id}`;
