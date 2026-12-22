import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RELEASE_NOTES,
  GITHUB_LATEST_RELEASE_API,
  buildReleaseUrl,
  compareVersions,
  decodeHtmlEntities,
  formatReleaseNotes,
  getErrorMessage,
  isNewerVersion,
  normalizeLineEndings,
  normalizeVersion,
  parseGitHubRelease,
  parseVersion,
  releaseNotesToPlainText,
  summarizeReleaseNotes,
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
      'https://github.com/ZhangJialinZack/MiguDesktop/releases/tag/v0.2.0',
    );
    expect(buildReleaseUrl('v1.0.0-beta.1')).toBe(
      'https://github.com/ZhangJialinZack/MiguDesktop/releases/tag/v1.0.0-beta.1',
    );
    expect(buildReleaseUrl('bad')).toBe(
      'https://github.com/ZhangJialinZack/MiguDesktop/releases',
    );
    expect(GITHUB_LATEST_RELEASE_API).toBe(
      'https://api.github.com/repos/ZhangJialinZack/MiguDesktop/releases/latest',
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

describe('releaseNotesToPlainText HTML & Markdown cleaning', () => {
  const HTML_V101 = [
    '<h2>MiguDesktop v1.0.1</h2>',
    '<h3>任务栏歌词底层重构</h3>',
    '<ul>',
    '<li><strong>告别失焦闪烁</strong>：使用 <code>GWLP_HWNDPARENT = Shell_TrayWnd</code> 绑定任务栏，切歌与悬停不再闪烁 &amp; 抖动</li>',
    '<li><strong>精准层级</strong>：条件满足时跳过 <code>SetWindowPos</code>（耗时 &lt; 16ms &gt; 阈值时生效）</li>',
    '<li><p>修复 &quot;歌词&quot; 与 &#39;窗口&#39;&nbsp;错位问题，&#x27;已恢复&#x27;。</p></li>',
    '</ul>',
  ].join('\n');

  const MARKDOWN_V101 = [
    '## MiguDesktop v1.0.1',
    '',
    '### 任务栏歌词底层重构',
    '',
    '- **告别失焦闪烁**：使用 `GWLP_HWNDPARENT = Shell_TrayWnd` 绑定任务栏',
    '- __精准层级__：*显著*减少 `SetWindowPos` 调用，详见 [更新说明](https://github.com/ZhangJialinZack/MiguDesktop/releases/tag/v1.0.1)',
    '- 截图 ![示意图](https://example.com/notes.png) 与 ~~旧方案~~ 已移除',
    '',
    '> 提示：`Shell_TrayWnd` 与 `GWLP_HWNDPARENT` 标识符保持不变。',
  ].join('\n');

  it('cleans the real v1.0.1 HTML release notes from electron-updater', () => {
    const output = releaseNotesToPlainText(HTML_V101);

    expect(output).toBe(
      [
        'MiguDesktop v1.0.1',
        '',
        '任务栏歌词底层重构',
        '',
        '• 告别失焦闪烁：使用 GWLP_HWNDPARENT = Shell_TrayWnd 绑定任务栏，切歌与悬停不再闪烁 & 抖动',
        '• 精准层级：条件满足时跳过 SetWindowPos（耗时 < 16ms > 阈值时生效）',
        '• 修复 "歌词" 与 \'窗口\' 错位问题，\'已恢复\'。',
      ].join('\n'),
    );
    expect(output).not.toMatch(/<\/?[a-z][^>]*>/i);
    expect(output).not.toMatch(
      /&(?:nbsp|amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/i,
    );
    expect(output).toContain('Shell_TrayWnd');
    expect(output).toContain('GWLP_HWNDPARENT');
  });

  it('cleans the real v1.0.1 Markdown release notes from the GitHub API', () => {
    const output = releaseNotesToPlainText(MARKDOWN_V101);

    expect(output).toBe(
      [
        'MiguDesktop v1.0.1',
        '',
        '任务栏歌词底层重构',
        '',
        '• 告别失焦闪烁：使用 GWLP_HWNDPARENT = Shell_TrayWnd 绑定任务栏',
        '• 精准层级：显著减少 SetWindowPos 调用，详见 更新说明',
        '• 截图 示意图 与 旧方案 已移除',
        '',
        '提示：Shell_TrayWnd 与 GWLP_HWNDPARENT 标识符保持不变。',
      ].join('\n'),
    );
    expect(output).not.toContain('#');
    expect(output).not.toContain('**');
    expect(output).not.toContain('__');
    expect(output).not.toContain('~~');
    expect(output).not.toContain('`');
    expect(output).not.toContain('](');
    expect(output).toContain('Shell_TrayWnd');
    expect(output).toContain('GWLP_HWNDPARENT');
  });

  it('drops Markdown code fence lines without discarding their content', () => {
    const output = releaseNotesToPlainText(
      '```ts\nconst target = "Shell_TrayWnd";\n```\n## 更新',
    );
    expect(output).toBe('const target = "Shell_TrayWnd";\n\n更新');
    expect(output).not.toContain('```');
  });

  it('formats electron-updater multi-version HTML arrays', () => {
    const output = formatReleaseNotes([
      {
        version: 'v1.0.1',
        note: '<h2>任务栏歌词底层重构</h2><ul><li><strong>告别失焦闪烁</strong>：使用 <code>Shell_TrayWnd</code></li><li>移除旧方案</li></ul>',
      },
      {
        version: '1.0.0',
        note: '<h3>首个正式版</h3><p>支持 &amp; 自动更新</p>',
      },
      { version: '0.9.0', note: '<div></div>' },
    ]);

    expect(output).toBe(
      [
        '【v1.0.1】',
        '任务栏歌词底层重构',
        '',
        '• 告别失焦闪烁：使用 Shell_TrayWnd',
        '• 移除旧方案',
        '',
        '【v1.0.0】',
        '首个正式版',
        '',
        '支持 & 自动更新',
      ].join('\n'),
    );
    expect(output).not.toMatch(/<\/?[a-z][^>]*>/i);
    expect(output).not.toContain('&amp;');
  });

  it('strips malicious script/style blocks and their text completely', () => {
    const output = releaseNotesToPlainText(
      '<p>正常说明</p><script>alert(1)</script><style>.x{color:red}</style><p>结尾</p>',
    );
    expect(output).toBe('正常说明\n结尾');
    expect(output).not.toContain('alert');
    expect(output).not.toContain('xss');
    expect(output).not.toContain('color');
    expect(output).not.toContain('<');
    expect(releaseNotesToPlainText('说明<script>alert(2)')).toBe('说明');
  });

  it('decodes HTML entities in a single pass', () => {
    expect(
      decodeHtmlEntities('&nbsp;&amp;&lt;&gt;&quot;&apos;&#39;&#x27;&#X27;'),
    ).toBe(' &<>"\'\'\'\'');
    expect(decodeHtmlEntities('&amp;lt;')).toBe('&lt;');
    expect(decodeHtmlEntities('&#x1F600;')).toBe('😀');
  });

  it('falls back to DEFAULT_RELEASE_NOTES for empty or tag-only input', () => {
    expect(formatReleaseNotes('')).toBe(DEFAULT_RELEASE_NOTES);
    expect(formatReleaseNotes('   \n\t ')).toBe(DEFAULT_RELEASE_NOTES);
    expect(formatReleaseNotes('<div><p></p><br/></div>')).toBe(
      DEFAULT_RELEASE_NOTES,
    );
    expect(
      formatReleaseNotes([
        {
          version: '1.0.1',
          note: '<style>.a{color:red}</style><script>alert(1)</script>',
        },
      ]),
    ).toBe(DEFAULT_RELEASE_NOTES);
    expect(releaseNotesToPlainText('<ul></ul>')).toBe('');
  });
});

describe('summarizeReleaseNotes', () => {
  it('keeps short notes untouched and truncates long notes at a line boundary', () => {
    expect(summarizeReleaseNotes('简短更新说明')).toBe('简短更新说明');
    expect(summarizeReleaseNotes('abc', 0)).toBe('');

    const line = '• 这是一条比较长的更新说明';
    const longNotes = Array.from({ length: 40 }, () => line).join('\n');
    const summary = summarizeReleaseNotes(longNotes, 120);
    expect(summary.length).toBeLessThanOrEqual(120);
    expect(summary.endsWith('\n…')).toBe(true);
    expect(summary.slice(0, -2).split('\n').at(-1)).toBe(line);

    expect(summarizeReleaseNotes('x'.repeat(100), 10)).toBe('xxxxxxxxx…');
  });
});

describe('parseGitHubRelease', () => {
  const payload = {
    tag_name: 'v0.2.0',
    name: 'MiguDesktop v0.2.0',
    body: '## 更新\r\n- 新增迷你播放器\r\n- 修复问题',
    html_url: 'https://github.com/ZhangJialinZack/MiguDesktop/releases/tag/v0.2.0',
    published_at: '2026-01-02T03:04:05Z',
    prerelease: false,
    draft: false,
    assets: [
      {
        name: 'MiguDesktop-Setup-0.2.0-x64.exe',
        size: 12345678,
        browser_download_url:
          'https://github.com/ZhangJialinZack/MiguDesktop/releases/download/v0.2.0/MiguDesktop-Setup-0.2.0-x64.exe',
      },
    ],
  };

  it('parses a valid GitHub Release payload and compares versions', () => {
    const release = parseGitHubRelease(payload, '0.1.0');
    expect(release).toMatchObject({
      version: '0.2.0',
      tagName: 'v0.2.0',
      name: 'MiguDesktop v0.2.0',
      notes: '更新\n\n• 新增迷你播放器\n• 修复问题',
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
      'https://github.com/ZhangJialinZack/MiguDesktop/releases/tag/v0.2.0',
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
        'https://github.com/ZhangJialinZack/MiguDesktop/releases/tag/v0.2.0',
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
