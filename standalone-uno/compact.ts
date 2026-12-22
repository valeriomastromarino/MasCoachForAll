// The single app is always the phone version: replaces src/lib/compact.ts (alias in vite.config.mts), so a browser shows it too.
export const isCompact = () => true;
export const useCompact = (): boolean => true;
