import { Buffer } from 'buffer/';

export { Buffer };
export const process = { env: {}, platform: 'web', emitWarning() {}, memoryUsage: () => ({ rss: performance.memory?.usedJSHeapSize ?? 0 }) };
