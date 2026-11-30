// Mermaid i Markdown: kodblocken med mermaid (``` eller ~~~). Ett block läses som ett eget diagram,
// där allt utanför blocket blir tomma rader, så att radnumren är Markdown-filens.

export interface MermaidBlock {
  /** Första raden med diagramkod (raden efter ```mermaid). */
  start: number;
  /** Raden med den stängande fence, eller antalet rader om blocket aldrig stängs. */
  end: number;
  /** Närmaste Markdown-rubrik ovanför blocket, om det finns en. */
  heading?: string;
}

const OPEN = /^ {0,3}(`{3,}|~{3,})\s*\{?\s*mermaid\b[^`]*$/i;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/;

export function mermaidBlocks(text: string): MermaidBlock[] {
  const lines = text.split(/\r?\n/);
  const out: MermaidBlock[] = [];
  let heading: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const h = HEADING.exec(lines[i]);
    if (h) { heading = h[1]; continue; }
    const fence = FENCE.exec(lines[i]);
    if (!fence) continue;
    // Ett kodblock (mermaid eller inte) stängs av samma tecken, minst lika många, utan något efter.
    const mark = fence[1];
    let end = i + 1;
    while (end < lines.length) {
      const close = FENCE.exec(lines[end]);
      if (close && close[1][0] === mark[0] && close[1].length >= mark.length && close[2].trim() === '') break;
      end++;
    }
    if (OPEN.test(lines[i])) out.push({ start: i + 1, end, heading });
    i = end;
  }
  return out;
}

/** Hela filen med bara blockets rader kvar; resten är tomma rader. */
export function blockText(text: string, block: MermaidBlock): string {
  return text.split(/\r?\n/).map((l, i) => (i >= block.start && i < block.end ? l : '')).join('\n');
}

/**
 * Blocket som ska visas: det som raden ligger i (raden med ```mermaid räknas till blocket), annars det
 * som visades senast, om det finns kvar, annars det första. -1 om filen inte har några mermaid-block.
 */
export function blockAt(blocks: MermaidBlock[], line: number, previous: number): number {
  const hit = blocks.findIndex(b => line >= b.start - 1 && line <= b.end);
  if (hit >= 0) return hit;
  if (previous >= 0 && previous < blocks.length) return previous;
  return blocks.length ? 0 : -1;
}

/** Namnet i listan: rubriken, diagramtypen och raden där koden börjar. */
export function blockLabel(blocks: MermaidBlock[], index: number, text: string): string {
  const b = blocks[index];
  const lines = text.split(/\r?\n/);
  let type = '';
  for (let i = b.start; i < b.end && !type; i++) {
    const t = lines[i].trim();
    if (t && !t.startsWith('%%') && t !== '---') type = t.split(/\s+/)[0];
  }
  const where = `${type || 'empty'} (line ${b.start + 1})`;
  return b.heading ? `${b.heading} – ${where}` : where;
}

/** Texten utan tomma rader först (frontmatter måste stå på första raden), och hur många rader som togs bort. */
export function trimLeading(text: string): { text: string; offset: number } {
  const lines = text.split(/\r?\n/);
  let offset = 0;
  while (offset < lines.length - 1 && lines[offset].trim() === '') offset++;
  return { text: lines.slice(offset).join('\n'), offset };
}
