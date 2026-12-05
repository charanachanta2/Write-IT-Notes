import type { WriteItApi } from '../types/api';
import { webApi } from './webApi';

/** Electron exposes `window.writeIt` via the preload script; otherwise use the browser fallback. */
export const isDesktop = typeof window !== 'undefined' && Boolean(window.writeIt);

export const api: WriteItApi = (isDesktop ? (window.writeIt as unknown as WriteItApi) : webApi);
