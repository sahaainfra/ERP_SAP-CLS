import { useRef } from 'react';
import { hse } from './api.js';

export function useRetryablePost() {
  const pending = useRef(null);
  return async (path, body) => {
    const signature = JSON.stringify([path, body]);
    if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() };
    const result = await hse.make(path, body, pending.current.key);
    pending.current = null;
    return result;
  };
}
