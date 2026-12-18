export interface UpdateNoteListItem {
  /** Short prefix before a Chinese full-width colon, if present. */
  label: string | null;
  text: string;
}

export type UpdateNoteBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: UpdateNoteListItem[] };

const VERSION_HEADING_PATTERN = /^【[^】]+】$/;
const LABELED_ITEM_PATTERN = /^([^：\n]{1,24})：\s*(.+)$/;

function isBulletLine(line: string): boolean {
  return line.startsWith('• ');
}

function parseListItem(line: string): UpdateNoteListItem {
  const content = line.slice(2).trim();
  const match = LABELED_ITEM_PATTERN.exec(content);
  if (!match) {
    return { label: null, text: content };
  }
  const label = match[1]!.trim();
  const text = match[2]!.trim();
  if (!label || !text || label.length > 24) {
    return { label: null, text: content };
  }
  return { label, text };
}

/**
 * Parse already-sanitized plain-text release notes into safe structured blocks.
 * Headings are recognized from version markers (【vX.Y.Z】) or short isolated
 * lines / lines directly preceding a bullet list.
 */
export function parseUpdateNotes(notes: string): UpdateNoteBlock[] {
  const lines = notes
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim());
  const blocks: UpdateNoteBlock[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (!line) continue;

    if (isBulletLine(line)) {
      const item = parseListItem(line);
      const last = blocks.at(-1);
      if (last?.kind === 'list') {
        last.items.push(item);
      } else {
        blocks.push({ kind: 'list', items: [item] });
      }
      continue;
    }

    let nextIndex = index + 1;
    while (nextIndex < lines.length && !lines[nextIndex]) {
      nextIndex += 1;
    }
    const nextLine = nextIndex < lines.length ? lines[nextIndex]! : null;
    const previousIsBlank = index === 0 || !lines[index - 1];
    const nextIsSeparated = nextIndex === lines.length || nextIndex > index + 1;
    const isIsolatedShortLine =
      line.length <= 60 && previousIsBlank && nextIsSeparated;
    const isHeading =
      VERSION_HEADING_PATTERN.test(line) ||
      (line.length <= 60 &&
        (nextLine?.startsWith('• ') === true || isIsolatedShortLine));

    blocks.push({
      kind: isHeading ? 'heading' : 'paragraph',
      text: line,
    });
  }

  return blocks;
}

/**
 * Render structured release notes using only createElement/textContent, so
 * release note content can never inject markup or scripts.
 */
export function renderUpdateNotesInto(
  container: HTMLElement,
  notes: string,
  doc: Document = document,
): void {
  container.replaceChildren();
  const blocks = parseUpdateNotes(notes);
  if (blocks.length === 0) return;

  const fragment = doc.createDocumentFragment();
  for (const block of blocks) {
    if (block.kind === 'heading') {
      const heading = doc.createElement('div');
      heading.className = 'update-notes-heading';
      heading.textContent = block.text;
      fragment.append(heading);
      continue;
    }
    if (block.kind === 'paragraph') {
      const paragraph = doc.createElement('p');
      paragraph.className = 'update-notes-paragraph';
      paragraph.textContent = block.text;
      fragment.append(paragraph);
      continue;
    }
    const list = doc.createElement('ul');
    for (const item of block.items) {
      const listItem = doc.createElement('li');
      if (item.label) {
        const strong = doc.createElement('strong');
        strong.textContent = `${item.label}：`;
        listItem.append(strong, doc.createTextNode(item.text));
      } else {
        listItem.textContent = item.text;
      }
      list.append(listItem);
    }
    fragment.append(list);
  }
  container.append(fragment);
}
