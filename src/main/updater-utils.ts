import {
  GITHUB_OWNER,
  GITHUB_REPO,
  isRecord,
  RELEASES_PAGE_URL,
  REPO_URL,
} from '../shared/defaults';

export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const DEFAULT_RELEASE_NOTES = '暂无更新说明';

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

export interface ParsedReleaseAsset {
  name: string;
  size: number;
  browserDownloadUrl: string;
}

export interface GitHubReleaseInfo {
  version: string;
  tagName: string;
  name: string;
  notes: string;
  htmlUrl: string;
  publishedAt: string;
  prerelease: boolean;
  draft: boolean;
  isNewer: boolean;
  assets: ParsedReleaseAsset[];
}

const VERSION_PATTERN =
  /^[vV]?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseVersion(raw: string): ParsedVersion | null {
  if (typeof raw !== 'string') return null;
  const match = VERSION_PATTERN.exec(raw.trim());
  if (!match) return null;
  const major = Number(match[1]);
  const minor = match[2] === undefined ? 0 : Number(match[2]);
  const patch = match[3] === undefined ? 0 : Number(match[3]);
  if (![major, minor, patch].every((part) => Number.isSafeInteger(part))) {
    return null;
  }
  const prerelease = match[4]
    ? match[4].split('.').filter((identifier) => identifier.length > 0)
    : [];
  return { major, minor, patch, prerelease };
}

export function normalizeVersion(raw: string): string {
  const parsed = parseVersion(raw);
  if (!parsed) return '';
  const core = `${parsed.major}.${parsed.minor}.${parsed.patch}`;
  return parsed.prerelease.length > 0
    ? `${core}-${parsed.prerelease.join('.')}`
    : core;
}

function comparePrerelease(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1; // release > prerelease
  if (b.length === 0) return -1;

  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index++) {
    const left = a[index];
    const right = b[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      const diff = Number(left) - Number(right);
      if (diff !== 0) return diff < 0 ? -1 : 1;
      continue;
    }
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

/**
 * Compare two semver-like versions. Build metadata is ignored, prereleases sort
 * before their matching release. Unparsable versions compare equal (0) so a
 * malformed tag can never trigger a bogus update prompt.
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  if (left.major !== right.major) return left.major > right.major ? 1 : -1;
  if (left.minor !== right.minor) return left.minor > right.minor ? 1 : -1;
  if (left.patch !== right.patch) return left.patch > right.patch ? 1 : -1;
  const pre = comparePrerelease(left.prerelease, right.prerelease);
  return pre === 0 ? 0 : pre > 0 ? 1 : -1;
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0;
}

export function buildReleaseUrl(version: string): string {
  const normalized = normalizeVersion(version);
  if (!normalized) return RELEASES_PAGE_URL;
  return `${REPO_URL}/releases/tag/v${normalized}`;
}

export function truncateText(value: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  if (value.length <= maxLength) return value;
  if (maxLength === 1) return '…';
  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

export function normalizeLineEndings(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

/**
 * Normalize electron-updater / GitHub markdown release notes into safe plain
 * text (the renderer always assigns it via textContent).
 */
export function formatReleaseNotes(notes: unknown, maxLength = 4000): string {
  let text = '';

  if (typeof notes === 'string') {
    text = normalizeLineEndings(notes);
  } else if (Array.isArray(notes)) {
    const blocks: string[] = [];
    for (const entry of notes) {
      if (typeof entry === 'string') {
        const clean = normalizeLineEndings(entry);
        if (clean) blocks.push(clean);
        continue;
      }
      if (!isRecord(entry)) continue;
      const noteSource =
        typeof entry.note === 'string'
          ? entry.note
          : typeof entry.notes === 'string'
            ? entry.notes
            : '';
      const note = normalizeLineEndings(noteSource);
      if (!note) continue;
      const version =
        typeof entry.version === 'string' ? normalizeVersion(entry.version) : '';
      blocks.push(version ? `【v${version}】\n${note}` : note);
    }
    text = blocks.join('\n\n');
  }

  if (!text) return DEFAULT_RELEASE_NOTES;
  return truncateText(text, maxLength);
}

function safeGitHubReleaseUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'github.com') {
      return null;
    }
    const expectedPrefix = `/${GITHUB_OWNER}/${GITHUB_REPO}/`;
    if (!url.pathname.startsWith(expectedPrefix)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function parseGitHubRelease(
  payload: unknown,
  currentVersion: string,
): GitHubReleaseInfo {
  if (!isRecord(payload) || typeof payload.tag_name !== 'string') {
    throw new Error('GitHub Release 响应缺少 tag_name');
  }
  const tagName = payload.tag_name.trim();
  const version = normalizeVersion(tagName);
  if (!version) {
    throw new Error(`无法解析 Release 版本号：${tagName || '(空)'}`);
  }

  const htmlUrl =
    safeGitHubReleaseUrl(payload.html_url) ?? buildReleaseUrl(version);
  const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
  const rawPublished =
    typeof payload.published_at === 'string' ? payload.published_at.trim() : '';

  const assets: ParsedReleaseAsset[] = [];
  if (Array.isArray(payload.assets)) {
    for (const item of payload.assets) {
      if (!isRecord(item) || typeof item.name !== 'string') continue;
      assets.push({
        name: item.name,
        size: typeof item.size === 'number' && Number.isFinite(item.size) ? item.size : 0,
        browserDownloadUrl:
          typeof item.browser_download_url === 'string'
            ? item.browser_download_url
            : '',
      });
    }
  }

  return {
    version,
    tagName,
    name: rawName || `v${version}`,
    notes: formatReleaseNotes(payload.body),
    htmlUrl,
    publishedAt: rawPublished,
    prerelease: payload.prerelease === true,
    draft: payload.draft === true,
    isNewer: isNewerVersion(version, currentVersion),
    assets,
  };
}

export function getErrorMessage(error: unknown, fallback = '未知错误'): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (isRecord(error) && typeof error.message === 'string' && error.message.trim()) {
    return error.message.trim();
  }
  return fallback;
}
