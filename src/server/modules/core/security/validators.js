import { parseListQuery } from '../../../platform/pagination/index.js';
import { parse } from '../../../platform/validation/index.js';
import { settingsChangeSchema } from '../../../../shared/forms/security-settings.js';

export const parseRouteList = (q) => parseListQuery(q, { sortable: ['path', 'module', 'result'], filterable: ['module', 'guard', 'result', 'method', 'rate'], defaultSort: [{ column: 'path', dir: 'asc' }], maxPageSize: 200 });
export const parseSettingsChange = (b) => parse(settingsChangeSchema, b);
