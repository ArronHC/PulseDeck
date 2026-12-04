export type ResizeEdge =
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

interface PulseDeckDesktopAPI {
  isDesktop: boolean;
  isFrameless?: boolean;
  minimize?: () => void;
  toggleMaximize?: () => void;
  close?: () => void;
  startDrag?: () => void;
  startResize?: (edge: ResizeEdge) => void;
  setTheme: (mode: "dark" | "light") => void;
  openExternal: (url: string) => void;
}

declare global {
  interface Window {
    __PULSEDECK_DESKTOP__?: PulseDeckDesktopAPI;
  }
}

export function getDesktopAPI(): PulseDeckDesktopAPI | null {
  if (typeof window === "undefined") return null;
  return window.__PULSEDECK_DESKTOP__ ?? null;
}

export function isDesktopHost(): boolean {
  return Boolean(getDesktopAPI()?.isDesktop);
}

export function desktopSyncTheme(isDark: boolean): void {
  getDesktopAPI()?.setTheme(isDark ? "dark" : "light");
}
