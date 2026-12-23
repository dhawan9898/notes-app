// Talking to the service worker (public/sw.js).
import { href, inApp } from './ui';

export const workerSupported = () => 'serviceWorker' in navigator && 'caches' in window && location.protocol !== 'file:' && !inApp() && !(window as unknown as { Capacitor?: unknown }).Capacitor;

/** Sends one request to the worker and waits for its answer. A worker that the browser has stopped, or an older one that does not
 *  know these messages, never answers, so every request has a time limit. */
export function ask<T>(worker: ServiceWorker, message: Record<string, unknown>, limitMs = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error('The offline worker did not answer.')); }, limitMs);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer); channel.port1.close();
      if (e.data?.error) reject(Object.assign(new Error(e.data.error), { name: e.data.name }));
      else resolve(e.data as T);
    };
    worker.postMessage(message, [channel.port2]);
  });
}

export function registerWorker() {
  if (!workerSupported()) return;
  const firstVisit = !navigator.serviceWorker.controller;
  const start = async () => {
    try {
      await navigator.serviceWorker.register(href('/sw.js'));
      if (!firstVisit) return;
      // this page and its files were loaded before the worker was there: have it save them too
      const { active } = await navigator.serviceWorker.ready;
      if (!active) return;
      await ask(active, { type: 'seen', urls: [location.href, ...performance.getEntriesByType('resource').map((r) => r.name)] });
    } catch { /* private mode, or the browser refuses: the site still works online */ }
  };
  if (document.readyState === 'complete') void start(); else addEventListener('load', () => void start());
}
