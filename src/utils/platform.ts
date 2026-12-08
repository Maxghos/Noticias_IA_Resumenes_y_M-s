export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneQuery =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches);
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return standaloneQuery || iosStandalone;
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

export function shouldSaveData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const navWithConn = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  const conn =
    navWithConn.connection ??
    navWithConn.mozConnection ??
    navWithConn.webkitConnection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

export function syncStatusBarThemeColor(hexColor: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  if (meta.content !== hexColor) {
    meta.content = hexColor;
  }
}
