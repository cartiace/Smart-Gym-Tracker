import { Capacitor } from '@capacitor/core';

export const APP_VERSION = '1.12';
export const GITHUB_RELEASES_REPO = 'cartiace/Smart-Gym-Tracker';
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_RELEASES_REPO}/releases/latest`;
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_RELEASES_REPO}/releases/latest`;

export interface ReleaseAssetInfo {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface AvailableUpdateInfo {
  version: string;
  tagName: string;
  title: string;
  notes: string;
  publishedAt: string | null;
  releaseUrl: string;
  downloadUrl: string;
  downloadLabel: string;
  downloadSizeBytes: number | null;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '').split('-')[0].trim();
}

export function parseVersionParts(raw: string): number[] {
  const clean = normalizeVersion(raw);
  if (!clean) return [];
  return clean.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
}

/**
 * Numeric semver-like comparison so e.g. 1.10 > 1.9 and 1.12 > 1.11.
 */
export function isNewerVersion(candidate: string, current: string = APP_VERSION): boolean {
  const a = parseVersionParts(candidate);
  const b = parseVersionParts(current);
  if (a.length === 0) return false;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

export function detectClientPlatform(): 'android' | 'ios' | 'web' {
  try {
    const cap = Capacitor.getPlatform();
    if (cap === 'android' || cap === 'ios') return cap;
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('android')) return 'android';
    if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'ios';
  }
  return 'web';
}

export function pickPlatformDownload(
  assets: ReleaseAssetInfo[],
  releaseUrl: string,
  platform: 'android' | 'ios' | 'web' = detectClientPlatform()
): { url: string; label: string; sizeBytes: number | null } {
  if (platform === 'android') {
    const apk = assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
    if (apk) {
      return {
        url: apk.browser_download_url,
        label: `Download ${apk.name}`,
        sizeBytes: apk.size || null,
      };
    }
  }
  if (platform === 'ios') {
    const ipa = assets.find((a) => a.name.toLowerCase().endsWith('.ipa'));
    if (ipa) {
      return {
        url: ipa.browser_download_url,
        label: `Download ${ipa.name}`,
        sizeBytes: ipa.size || null,
      };
    }
  }
  return {
    url: releaseUrl || GITHUB_RELEASES_PAGE,
    label: 'Open Release Page',
    sizeBytes: null,
  };
}

export interface CheckUpdateResult {
  status: 'update_available' | 'up_to_date' | 'error';
  update?: AvailableUpdateInfo;
  errorMessage?: string;
}

export async function checkForAppUpdate(
  currentVersion: string = APP_VERSION,
  timeoutMs = 6000
): Promise<CheckUpdateResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_API, {
      method: 'GET',
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { status: 'error', errorMessage: `GitHub returned HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      draft?: boolean;
      prerelease?: boolean;
      assets?: ReleaseAssetInfo[];
    };
    if (!data.tag_name || data.draft || data.prerelease) {
      return { status: 'up_to_date' };
    }

    const latestVersion = normalizeVersion(data.tag_name);
    if (!isNewerVersion(latestVersion, currentVersion)) {
      return { status: 'up_to_date' };
    }

    const releaseUrl = data.html_url || GITHUB_RELEASES_PAGE;
    const download = pickPlatformDownload(data.assets ?? [], releaseUrl);

    return {
      status: 'update_available',
      update: {
        version: latestVersion,
        tagName: data.tag_name,
        title: (data.name || `SMART GYM ${data.tag_name}`).trim(),
        notes: (data.body || '').trim(),
        publishedAt: data.published_at ?? null,
        releaseUrl,
        downloadUrl: download.url,
        downloadLabel: download.label,
        downloadSizeBytes: download.sizeBytes,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      errorMessage: err instanceof Error ? err.message : 'Unable to reach GitHub Releases.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export function openUpdateDownload(url: string): void {
  const platform = detectClientPlatform();
  if (platform === 'android' || platform === 'ios') {
    window.open(url, '_system');
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function formatReleaseNotesPreview(markdown: string, maxLines = 8): string[] {
  const beforeDownloads = markdown.split(/^##\s+Downloads\b/im)[0] ?? markdown;
  return beforeDownloads
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('---'))
    .map((l) => l.replace(/^#{1,4}\s+/, '').replace(/`/g, '').replace(/\*\*/g, ''))
    .slice(0, maxLines);
}
