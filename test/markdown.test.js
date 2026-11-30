// Mermaid i Markdown: kodblocken med mermaid, och diagrammet i ett av dem med Markdown-filens radnummer.
const test = require('node:test');
const assert = require('node:assert/strict');
const { mermaidBlocks, blockText, blockAt, blockLabel } = require('../out/markdown');
const { parseDiagram, renderInfo } = require('../out/diagram');

const MD = [
  '# Dokumentation',            // 0
  '',                           // 1
  'Text om systemet.',          // 2
  '',                           // 3
  '## Orderflöde',              // 4
  '',                           // 5
  '```mermaid',                 // 6
  'stateDiagram-v2',            // 7
  '  Idle --> Busy',            // 8
  '  Busy --> Idle',            // 9
  '```',                        // 10
  '',                           // 11
  '```js',                      // 12
  'const x = 1;',               // 13
  '```',                        // 14
  '',                           // 15
  '~~~ Mermaid',                // 16
  'sequenceDiagram',            // 17
  '  A->>B: hej',               // 18
  '~~~',                        // 19
].join('\n');

test('markdown: hittar mermaid-blocken, med ``` eller ~~~, och hoppar över andra språk', () => {
  const blocks = mermaidBlocks(MD);
  assert.deepEqual(blocks.map(b => [b.start, b.end]), [[7, 10], [17, 19]]);
});

test('markdown: rubriken närmast ovanför blir blockets namn', () => {
  const blocks = mermaidBlocks(MD);
  assert.equal(blocks[0].heading, 'Orderflöde');
  assert.equal(blocks[1].heading, 'Orderflöde');
  assert.equal(blockLabel(blocks, 0, MD), 'Orderflöde – stateDiagram-v2 (line 8)');
  assert.equal(blockLabel(blocks, 1, MD), 'Orderflöde – sequenceDiagram (line 18)');
});

test('markdown: ett block utan slut går till filens slut, och en längre fence stängs bara av en lika lång', () => {
  const md = ['````mermaid', 'flowchart TD', '```', '  a --> b', '````', '```mermaid', 'flowchart LR', '  c --> d'].join('\n');
  assert.deepEqual(mermaidBlocks(md).map(b => [b.start, b.end]), [[1, 4], [6, 8]]);
});

test('markdown: diagrammet får Markdown-filens radnummer', () => {
  const blocks = mermaidBlocks(MD);
  const state = parseDiagram(blockText(MD, blocks[0]));
  assert.equal(state.diagramType, 'stateDiagram-v2');
  assert.equal(state.nodes.get('Idle').line, 8);
  assert.equal(state.edges[1].line, 9);
  const seq = parseDiagram(blockText(MD, blocks[1]));
  assert.equal(seq.diagramType, 'sequenceDiagram');
  assert.equal(seq.edges[0].line, 18);
  // Texten som ritas börjar med diagrammet, inte med tomma rader.
  assert.match(renderInfo(seq, new Set()).text, /^sequenceDiagram/);
});

test('markdown: blocket där markören står, annars det som visades senast', () => {
  const blocks = mermaidBlocks(MD);
  assert.equal(blockAt(blocks, 8, 1), 0);
  assert.equal(blockAt(blocks, 6, 1), 0, 'raden med ```mermaid hör till blocket');
  assert.equal(blockAt(blocks, 18, 0), 1);
  assert.equal(blockAt(blocks, 2, 1), 1, 'i vanlig text: samma som förut');
  assert.equal(blockAt(blocks, 2, 5), 0, 'ett block som inte finns längre: det första');
  assert.equal(blockAt([], 2, 0), -1);
});

const { trimLeading } = require('../out/markdown');
const { checkSyntax } = require('../out/mermaidCheck');
const { syntaxDiagnostic } = require('../out/syntax');

test('markdown: syntaxfel i ett block hamnar på rätt rad i Markdown-filen', async () => {
  const md = ['# Titel', '', '```mermaid', 'flowchart TD', '  a --> b', '  b --> --> c', '```'].join('\n');
  const { text, offset } = trimLeading(blockText(md, mermaidBlocks(md)[0]));
  assert.equal(offset, 3);
  const err = await checkSyntax(text);
  assert.ok(err, 'Mermaid ska hitta felet');
  assert.equal(syntaxDiagnostic(err, text).line + offset, 5);
});

const fs = require('node:fs');
const path = require('node:path');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

test('markdown: tillägget startar för Markdown, och menyerna visas bara i filer med mermaid-block', () => {
  assert.ok(pkg.activationEvents.includes('onLanguage:markdown'));
  const when = (menu, command) => pkg.contributes.menus[menu].filter(i => i.command === command).map(i => i.when);
  for (const command of ['mermaidTree.openPreview', 'mermaidTree.showTree', 'mermaidTree.showInDiagram']) {
    assert.ok(when('editor/context', command).some(w => /resourceLangId == markdown && mermaidTree\.markdownDiagram/.test(w)), command);
  }
  assert.ok(when('commandPalette', 'mermaidTree.showInDiagram').some(w => /editorLangId == markdown && mermaidTree\.markdownDiagram/.test(w)));
  // Markdowns egen förhandsvisning har redan Ctrl+K V och knappen i titelraden.
  assert.ok(pkg.contributes.keybindings.every(k => !/markdown/.test(k.when)));
  assert.ok(when('editor/title', 'mermaidTree.openPreview').every(w => !/markdown/.test(w)));
});
