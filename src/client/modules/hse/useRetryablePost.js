import { useRetryableWrite } from '../../platform/forms/useRetryableWrite.js';
import { hse } from './api.js';

export const useRetryablePost = () => useRetryableWrite(hse.make);
export const useRetryablePatch = () => useRetryableWrite(hse.patch);
