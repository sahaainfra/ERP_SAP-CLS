// What the Excel engine pages share (part 04.13).
export const JOB_STATUS = { UPLOADED: ['submitted', 'engChoice.WaitingToBeChecked'], VALIDATING: ['submitted', 'engChoice.BeingChecked'], FAILED: ['rejected', 'engChoice.FileRefused'], PREVIEW: ['info', 'engChoice.CheckedReview'], COMMITTING: ['submitted', 'engChoice.BeingSaved'], COMMITTED: ['approved', 'engChoice.Imported'], PARTIAL: ['returned', 'engChoice.StoppedPartWay'], CANCELLED: ['cancelled', 'verify.cancelled'] };
export const ACTION = { CREATE: ['approved', 'engChoice.WillCreate'], UPDATE: ['info', 'engChoice.WillUpdate'], SKIP: ['cancelled', 'engChoice.LeftOut'], ERROR: ['rejected', 'engChoice.HasErrors'], DONE: ['approved', 'engChoice.Saved'] };
export const ON_EXISTING = { ERROR: 'engChoice.ReportExistingRecordsAsErrors', UPDATE: 'engChoice.UpdateExistingRecords', SKIP: 'engChoice.LeaveExistingRecordsAlone' };
export const jobLink = (id) => `/import/job?id=${id}`;
