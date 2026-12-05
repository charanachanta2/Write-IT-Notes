import type { writeItApi } from '../electron/preload';

declare global {
  interface Window {
    writeIt?: typeof writeItApi;
  }
}

export {};
