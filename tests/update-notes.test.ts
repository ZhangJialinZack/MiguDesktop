import { describe, expect, it } from 'vitest';
import {
  parseUpdateNotes,
  renderUpdateNotesInto,
} from '../src/renderer/settings/update-notes';

class FakeNode {
  className = '';
  readonly children: Array<FakeNode | string> = [];
  private ownText = '';

  constructor(readonly tagName: string) {}

  get textContent(): string {
    if (this.children.length > 0) {
      return this.children
        .map((child) =>
          typeof child === 'string' ? child : child.textContent,
        )
        .join('');
    }
    return this.ownText;
  }

  set textContent(value: string) {
    this.ownText = value;
    this.children.length = 0;
  }

  append(...nodes: Array<FakeNode | string>): void {
    for (const node of nodes) {
      if (node instanceof FakeNode && node.tagName === '#fragment') {
        this.children.push(...node.children);
      } else {
        this.children.push(node);
      }
    }
  }

  replaceChildren(...nodes: Array<FakeNode | string>): void {
    this.ownText = '';
    this.children.length = 0;
    this.append(...nodes);
  }
}

function createFakeDocument(): Document {
  return {
    createElement: (tagName: string) => new FakeNode(tagName),
    createTextNode: (text: string) => text,
    createDocumentFragment: () => new FakeNode('#fragment'),
  } as unknown as Document;
}

function elementChildren(node: FakeNode): FakeNode[] {
  return node.children.filter(
    (child): child is FakeNode => child instanceof FakeNode,
  );
}

describe('parseUpdateNotes', () => {
  it('groups bullets, splits short Chinese-colon labels and recognizes headings', () => {
    const paragraph = '这一段是普通说明文字，用于验证不会被识别为小节标题。'.repeat(3);
    const blocks = parseUpdateNotes(
      [
        '【v1.0.1】',
        '任务栏歌词底层重构',
        '',
        '• 告别失焦闪烁：使用 GWLP_HWNDPARENT = Shell_TrayWnd 绑定任务栏',
        '• 普通说明',
        '',
        paragraph,
      ].join('\n'),
    );

    expect(blocks).toEqual([
      { kind: 'heading', text: '【v1.0.1】' },
      { kind: 'heading', text: '任务栏歌词底层重构' },
      {
        kind: 'list',
        items: [
          {
            label: '告别失焦闪烁',
            text: '使用 GWLP_HWNDPARENT = Shell_TrayWnd 绑定任务栏',
          },
          { label: null, text: '普通说明' },
        ],
      },
      { kind: 'paragraph', text: paragraph },
    ]);
  });

  it('does not split prefixes longer than 24 characters and ignores blank input', () => {
    const longLabel = '超'.repeat(25);
    expect(parseUpdateNotes(`• ${longLabel}：正文内容`)).toEqual([
      {
        kind: 'list',
        items: [{ label: null, text: `${longLabel}：正文内容` }],
      },
    ]);
    expect(parseUpdateNotes('')).toEqual([]);
  });
});

describe('renderUpdateNotesInto', () => {
  it('builds headings, paragraphs, lists and bold prefixes with textContent', () => {
    const container = new FakeNode('div');
    const doc = createFakeDocument();
    const paragraph = '这是一段普通说明文字，用于验证段落渲染不会被误判为标题。'.repeat(3);

    renderUpdateNotesInto(
      container as unknown as HTMLElement,
      [
        '【v1.0.1】',
        '',
        '任务栏歌词底层重构',
        '',
        '• 告别失焦闪烁：使用 Shell_TrayWnd 绑定任务栏',
        '• 普通说明',
        '',
        paragraph,
      ].join('\n'),
      doc,
    );

    const nodes = elementChildren(container);
    expect(
      nodes.map((node) => [node.tagName, node.className, node.textContent]),
    ).toEqual([
      ['div', 'update-notes-heading', '【v1.0.1】'],
      ['div', 'update-notes-heading', '任务栏歌词底层重构'],
      ['ul', '', '告别失焦闪烁：使用 Shell_TrayWnd 绑定任务栏普通说明'],
      ['p', 'update-notes-paragraph', paragraph],
    ]);

    const list = nodes[2]!;
    const items = elementChildren(list);
    expect(items).toHaveLength(2);
    expect(items[0]!.children).toHaveLength(2);
    const strong = items[0]!.children[0] as FakeNode;
    expect(strong.tagName).toBe('strong');
    expect(strong.className).toBe('');
    expect(strong.textContent).toBe('告别失焦闪烁：');
    expect(items[0]!.children[1]).toBe('使用 Shell_TrayWnd 绑定任务栏');
    expect(items[1]!.textContent).toBe('普通说明');
  });

  it('clears previous content and keeps text as text', () => {
    const container = new FakeNode('div');
    container.append(new FakeNode('span'));
    const text = `<script>alert(1)</script>${'说明'.repeat(40)}`;
    renderUpdateNotesInto(
      container as unknown as HTMLElement,
      text,
      createFakeDocument(),
    );

    const nodes = elementChildren(container);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.tagName).toBe('p');
    expect(nodes[0]!.textContent).toBe(text);
    expect(container.textContent).toBe(text);
  });
});
