import { describe, it, expect } from 'vitest';
import {
  formatReleaseNotesPreview,
  isNewerVersion,
  normalizeVersion,
  pickPlatformDownload,
} from '../lib/app-updates';

describe('App update checker helpers', () => {
  it('normalizes version tags and compares numerically (1.10 > 1.9, 1.12 > 1.11)', () => {
    expect(normalizeVersion('v1.11')).toBe('1.11');
    expect(normalizeVersion('V2.0.1-beta')).toBe('2.0.1');

    expect(isNewerVersion('v1.10', '1.9')).toBe(true);
    expect(isNewerVersion('v1.12', '1.11')).toBe(true);
    expect(isNewerVersion('v2.0', '1.11')).toBe(true);
    expect(isNewerVersion('v1.11', '1.11')).toBe(false);
    expect(isNewerVersion('v1.9', '1.11')).toBe(false);
    expect(isNewerVersion('v1.11.1', '1.11')).toBe(true);
  });

  it('picks platform-appropriate release assets', () => {
    const assets = [
      { name: 'SMART-GYM-Android16.apk', browser_download_url: 'https://example.com/app.apk', size: 5000000 },
      { name: 'SMART-GYM-iOS-unsigned.ipa', browser_download_url: 'https://example.com/app.ipa', size: 1100000 },
    ];
    const releaseUrl = 'https://github.com/cartiace/Smart-Gym-Tracker/releases/tag/v1.12';

    expect(pickPlatformDownload(assets, releaseUrl, 'android').url).toBe('https://example.com/app.apk');
    expect(pickPlatformDownload(assets, releaseUrl, 'ios').url).toBe('https://example.com/app.ipa');
    expect(pickPlatformDownload(assets, releaseUrl, 'web').url).toBe(releaseUrl);
  });

  it('strips markdown headings and download boilerplate in release note previews', () => {
    const preview = formatReleaseNotesPreview(
      '## What’s New\n- **Added** update popup\n- Fixed `bug`\n## Downloads\n- APK link'
    );
    expect(preview).toEqual(['What’s New', '- Added update popup', '- Fixed bug']);
  });
});
