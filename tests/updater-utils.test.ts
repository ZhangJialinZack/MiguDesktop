import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RELEASE_NOTES,
  GITHUB_LATEST_RELEASE_API,
  buildReleaseUrl,
  compareVersions,
  formatReleaseNotes,
  getErrorMessage,
  isNewerVersion,
  normalizeLineEndings,
  normalizeVersion,
  parseGitHubRelease,
  parseVersion,
  truncateText,
} from '../src/main/updater-utils';

describe('version comparison', () => {
  it('normalizes tags and strips leading v and build metadata', () => {
    expect(normalizeVersion(' v0.2.0 ')).toBe('0.2.0');
    expect(normalizeVersion('v1.2.3-beta.1+build.5')).toBe('1.2.3-beta.1');
    expect(normalizeVersion('V1.2.3')).toBe('1.2.3');
    expect(normalizeVersion('1.2')).toBe('1.2.0');
    expect(normalizeVersion('not-a-version')).toBe('');
    expect(normalizeVersion('')).toBe('');
    expect(parseVersion('v1.2.3-rc.1')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: ['rc', '1'],
    });
    expect(parseVersion('1.x.0')).toBeNull();
  });

  it('orders major, minor, patch, prerelease and build metadata correctly', () => {
    expect(compareVersions('0.2.0', '0.1.0')).toBe(1);
    expect(compareVersions('0.1.0', '0.2.0')).toBe(-1);
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.2.10', '1.2.9')).toBe(1);
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1);
    expect(compareVersions('1.0.0+build.1', '1.0.0+build.2')).toBe(0);
    expect(compareVersions('1.0.0', '1.0.0-beta.1')).toBe(1);
    expect(compareVersions('1.0.0-beta.1', '1.0.0')).toBe(-1);
    expect(compareVersions('1.0.0-beta.2', '1.0.0-beta.1')).toBe(1);
    expect(compareVersions('1.0.0-alpha.1', '1.0.0-alpha.beta')).toBe(-1);
    expect(compareVersions('1.0.0-alpha', '1.0.0-alpha.1')).toBe(-1);
    expect(compareVersions('1.0.0-beta.11', '1.0.0-beta.2')).toBe(1);
    expect(compareVersions('garbage', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.0', 'garbage')).toBe(0);
  });

  it('reports newer versions and never treats malformed tags as updates', () => {
    expect(isNewerVersion('0.2.0', '0.1.0')).toBe(true);
    expect(isNewerVersion('0.1.0', '0.1.0')).toBe(false);
    expect(isNewerVersion('0.0.9', '0.1.0')).toBe(false);
    expect(isNewerVersion('garbage', '0.1.0')).toBe(false);
  });
});

describe('release URLs and text formatting', () => {
  it('builds GitHub tag URLs with a single v prefix', () => {
    expect(buildReleaseUrl('0.2.0')).toBe(
      'https://github.com/luck9527c-eng/migu-music/releases/tag/v0.2.0',
    );
    expect(buildReleaseUrl('v1.0.0-beta.1')).toBe(
      'https://github.com/luck9527c-eng/migu-music/releases/tag/v1.0.0-beta.1',
    );
    expect(buildReleaseUrl('bad')).toBe(
      'https://github.com/luck9527c-eng/migu-music/releases',
    );
    expect(GITHUB_LATEST_RELEASE_API).toBe(
      'https://api.github.com/repos/luck9527c-eng/migu-music/releases/latest',
    );
  });

  it('formats string and electron-updater array release notes', () => {
    expect(formatReleaseNotes('  First line\r\nSecond line  ')).toBe(
      'First line\nSecond line',
    );
    expect(formatReleaseNotes('')).toBe(DEFAULT_RELEASE_NOTES);
    expect(formatReleaseNotes(null)).toBe(DEFAULT_RELEASE_NOTES);
    expect(
      formatReleaseNotes([
        { version: '0.2.0', note: '新增迷你播放器\n修复若干问题' },
        { version: '0.1.1', note: '稳定性改进' },
        { version: '0.1.0', note: '' },
      ]),
    ).toBe('【v0.2.0】\n新增迷你播放器\n修复若干问题\n\n【v0.1.1】\n稳定性改进');
    expect(formatReleaseNotes('abcdefghij', 6)).toBe('abcde…');
    expect(formatReleaseNotes('abc', 1)).toBe('…');
    expect(normalizeLineEndings('a\r\nb\rc')).toBe('a\nb\nc');
    expect(truncateText('abcdef', 4)).toBe('abc…');
    expect(truncateText('abc', 10)).toBe('abc');
    expect(truncateText('abc', 0)).toBe('');
  });
});

describe('parseGitHubRelease', () => {
  const payload = {
    tag_name: 'v0.2.0',
    name: 'MiguDesktop v0.2.0',
    body: '## 更新\r\n- 新增迷你播放器\r\n- 修复问题',
    html_url: 'https://github.com/luck9527c-eng/migu-music/releases/tag/v0.2.0',
    published_at: '2026-01-02T03:04:05Z',
    prerelease: false,
    draft: false,
    assets: [
      {
        name: 'MiguDesktop-Setup-0.2.0-x64.exe',
        size: 12345678,
        browser_download_url:
          'https://github.com/luck9527c-eng/migu-music/releases/download/v0.2.0/MiguDesktop-Setup-0.2.0-x64.exe',
      },
    ],
  };

  it('parses a valid GitHub Release payload and compares versions', () => {
    const release = parseGitHubRelease(payload, '0.1.0');
    expect(release).toMatchObject({
      version: '0.2.0',
      tagName: 'v0.2.0',
      name: 'MiguDesktop v0.2.0',
      notes: '## 更新\n- 新增迷你播放器\n- 修复问题',
      htmlUrl: payload.html_url,
      publishedAt: '2026-01-02T03:04:05Z',
      prerelease: false,
      draft: false,
      isNewer: true,
    });
    expect(release.assets).toEqual([
      {
        name: 'MiguDesktop-Setup-0.2.0-x64.exe',
        size: 12345678,
        browserDownloadUrl: payload.assets[0]!.browser_download_url,
      },
    ]);
    expect(parseGitHubRelease(payload, '0.2.0').isNewer).toBe(false);
    expect(parseGitHubRelease(payload, '0.3.0').isNewer).toBe(false);
  });

  it('falls back to a constructed release URL for untrusted or missing html_url', () => {
    const release = parseGitHubRelease(
      { ...payload, html_url: 'https://evil.example/releases/tag/v0.2.0', body: '' },
      '0.1.0',
    );
    expect(release.htmlUrl).toBe(
      'https://github.com/luck9527c-eng/migu-music/releases/tag/v0.2.0',
    );
    expect(release.notes).toBe(DEFAULT_RELEASE_NOTES);
    expect(release.name).toBe('MiguDesktop v0.2.0');
  });

  it('uses sensible defaults for optional fields', () => {
    const release = parseGitHubRelease({ tag_name: '0.2.0' }, '0.1.0');
    expect(release).toMatchObject({
      version: '0.2.0',
      name: 'v0.2.0',
      notes: DEFAULT_RELEASE_NOTES,
      htmlUrl:
        'https://github.com/luck9527c-eng/migu-music/releases/tag/v0.2.0',
      publishedAt: '',
      prerelease: false,
      draft: false,
      isNewer: true,
      assets: [],
    });
  });

  it('throws on malformed payloads and unparsable tags', () => {
    expect(() => parseGitHubRelease(null, '0.1.0')).toThrow('tag_name');
    expect(() => parseGitHubRelease({}, '0.1.0')).toThrow('tag_name');
    expect(() => parseGitHubRelease({ tag_name: 'release-latest' }, '0.1.0')).toThrow(
      '版本号',
    );
  });
});

describe('getErrorMessage', () => {
  it('extracts useful messages from Error, string and object inputs', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage('  text failure  ')).toBe('text failure');
    expect(getErrorMessage({ message: 'object failure' })).toBe('object failure');
    expect(getErrorMessage(null)).toBe('未知错误');
    expect(getErrorMessage({}, 'fallback')).toBe('fallback');
    expect(getErrorMessage(new Error(''), 'fallback')).toBe('fallback');
  });
});
