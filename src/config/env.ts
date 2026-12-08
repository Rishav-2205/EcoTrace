export type ApiMode = 'mock' | 'live';

const STORAGE_MODE_KEY = 'ecotrace-api-mode-override';

export const envConfig = {
  /** Mock mode is disabled by default; enable explicitly via VITE_API_MODE=mock */
  defaultApiMode: (import.meta.env.VITE_API_MODE === 'mock' ? 'mock' : 'live') as ApiMode,
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000',
  appEnv: (import.meta.env.VITE_APP_ENV as string | undefined) || 'development',
};

export function getActiveApiMode(): ApiMode {
  try {
    const override = localStorage.getItem(STORAGE_MODE_KEY);
    if (override === 'mock' || override === 'live') {
      return override;
    }
  } catch {
    // Ignore storage errors
  }
  return envConfig.defaultApiMode;
}

export function setApiModeOverride(mode: ApiMode | null): void {
  try {
    if (mode === null) {
      localStorage.removeItem(STORAGE_MODE_KEY);
    } else {
      localStorage.setItem(STORAGE_MODE_KEY, mode);
    }
  } catch {
    // Ignore storage errors
  }
}
