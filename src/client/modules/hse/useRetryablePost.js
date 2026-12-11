import { useRef } from 'react';
import { hse } from './api.js';

function useRetryableWrite(send) {
  const pending = useRef(null);
  return async (path, body) => {
    const signature = JSON.stringify([path, body]);
    if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() };
    const result = await send(path, body, pending.current.key);
    pending.current = null;
    return result;
  };
}

export const useRetryablePost = () => useRetryableWrite(hse.make);
export const useRetryablePatch = () => useRetryableWrite(hse.patch);
