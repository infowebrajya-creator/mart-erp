export const WINDOWS_EXE_URL =
  'https://github.com/infowebrajya-creator/mart-erp/releases/latest/download/PRO-MART-POS-Setup.exe';

export const MAC_ARM64_DMG_URL =
  'https://github.com/infowebrajya-creator/mart-erp/releases/latest/download/PRO-MART-POS-Mac-arm64.dmg';

export const MAC_X64_DMG_URL =
  'https://github.com/infowebrajya-creator/mart-erp/releases/latest/download/PRO-MART-POS-Mac-x64.dmg';

export const DEVELOPER_PASSWORD_HASH =
  '485097b0415604325f95903d3aa8fbe3c5020d5cd5eb761a85421723515649d4';

export type DesktopPlatformTarget = 'windows' | 'mac-arm64' | 'mac-x64';

export function getDesktopDownloadUrl(target: DesktopPlatformTarget): string {
  if (target === 'mac-arm64') return MAC_ARM64_DMG_URL;
  if (target === 'mac-x64') return MAC_X64_DMG_URL;
  return WINDOWS_EXE_URL;
}

export function triggerDesktopDownload(target: DesktopPlatformTarget): void {
  if (typeof window === 'undefined') return;
  const url = getDesktopDownloadUrl(target);
  window.open(url, '_blank', 'noopener,noreferrer');
}
