// Kontrakt för förhandsvisningens sida (media/harness.html med preview.js och preview.css).
// VS Code döljer webviewen (display: none) när panelen ligger bakom en annan flik, men
// fortsätter skicka nya diagram när man döljer och visar saker i trädet.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launch } = require('./support/mermaid-browser');

const HARNESS = pathToFileURL(path.join(__dirname, '..', 'media', 'harness.html')).href;

let browser, page;
test.before(async () => {
  browser = await launch();
  page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.goto(HARNESS);
});
test.after(async () => { await browser?.close(); });

const STATE = `stateDiagram-v2
  direction LR
  [*] --> Inaktiv
  Inaktiv --> Ansluter : starta
  state "Ansluter till server" as Ansluter
  Ansluter --> Ansluten : ok
  Ansluter --> Fel : timeout
  state Ansluten {
    [*] --> Väntar
    Väntar --> [*] : stäng
  }
  Fel --> Ansluter : retry`;

const renderedCount = () => page.evaluate(() => window.__out.filter(m => m.type === 'rendered').length);

/** Skickar ett diagram som VS Code gör, medan sidan är synlig eller dold. */
async function send(text, hidden) {
  await page.evaluate(h => { document.documentElement.style.display = h ? 'none' : ''; }, hidden);
  await page.evaluate(text => window.postMessage({ type: 'render', text }, '*'), text);
  // Låt Mermaid hinna rita om den gör det direkt.
  await page.waitForTimeout(800);
}

/** Text som inte ryms i sin ruta (foreignObject) i förhandsvisningen. */
const overflowing = () => page.evaluate(() => [...document.querySelectorAll('#stage svg foreignObject')]
  .filter(fo => fo.textContent.trim())
  .filter(fo => (fo.firstElementChild?.scrollWidth ?? 0) > fo.width.baseVal.value + 1)
  .map(fo => fo.textContent.trim()));

test('förhandsvisning: ett diagram som kommer medan panelen är dold ritas rätt när den visas', async () => {
  await send(STATE, false);
  assert.deepEqual(await overflowing(), []);
  const before = await renderedCount();
  // Som att dölja Inaktiv i trädet medan förhandsvisningen ligger bakom en annan flik.
  await send(STATE.replace('  [*] --> Inaktiv\n  Inaktiv --> Ansluter : starta\n', ''), true);
  await page.evaluate(() => { document.documentElement.style.display = ''; });
  await page.waitForFunction(n => window.__out.filter(m => m.type === 'rendered').length > n, before, { timeout: 10000 });
  assert.deepEqual(await overflowing(), []);
  const text = await page.evaluate(() => document.querySelector('#stage svg').textContent);
  assert.ok(!text.includes('starta'), 'det nya diagrammet ska visas');
  // Zoomen ska passa diagrammet, inte ha fastnat på max.
  const zoom = await page.evaluate(() => window.__preview.view.s);
  assert.ok(zoom < 5, `zoom ${zoom}`);
});

test('förhandsvisning: klick på en pils text skickar alla piltexter och vilken som klickades', async () => {
  await send(STATE, false);
  const box = await page.evaluate(() => {
    const g = [...document.querySelectorAll('#stage svg g.edgeLabel')].find(e => e.textContent.trim() === 'timeout');
    const r = g.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.evaluate(() => { window.__out.length = 0; });
  await page.mouse.click(box.x, box.y);
  const msg = await page.evaluate(() => window.__out.find(m => m.type === 'edgeClicked'));
  assert.ok(msg, 'inget edgeClicked skickades');
  assert.equal(msg.texts[msg.index], 'timeout');
  assert.deepEqual(msg.texts, ['starta', 'ok', 'timeout', 'stäng', 'retry']);
  // Texten markeras som vald.
  assert.equal(await page.evaluate(() => document.querySelector('#stage svg .mm-selected')?.textContent.trim()), 'timeout');
});

/** Fyllnadsfärgen på första nodens ruta efter att diagrammet ritats med ett tema. */
async function nodeFill(theme) {
  const before = await renderedCount();
  await page.evaluate(theme => window.postMessage({ type: 'render', text: 'flowchart LR\n  A --> B', ...theme }, '*'), theme);
  await page.waitForFunction(n => window.__out.filter(m => m.type === 'rendered').length > n, before, { timeout: 10000 });
  return page.evaluate(() => getComputedStyle(document.querySelector('#stage svg g.node rect, #stage svg g.node path')).fill);
}

test('förhandsvisning: tema och temafärger från inställningarna används, auto följer VS Code', async () => {
  const auto = await nodeFill({});
  assert.equal(await nodeFill({ theme: 'auto' }), auto);
  const forest = await nodeFill({ theme: 'forest' });
  assert.notEqual(forest, auto);
  assert.equal(await nodeFill({ theme: 'base', themeVariables: { primaryColor: '#ff0000' } }), 'rgb(255, 0, 0)');
  // Utan inställningar igen: tillbaka till VS Codes tema.
  assert.equal(await nodeFill({}), auto);
});

test('förhandsvisning: temamenyn visar inställningen, och ett val i menyn gäller tills inställningen ändras', async () => {
  const usedTheme = () => page.evaluate(() => mermaid.mermaidAPI.getConfig().theme);
  const menu = () => page.$eval('#theme', s => s.value);
  const sendTheme = async theme => {
    const before = await renderedCount();
    await page.evaluate(theme => window.postMessage({ type: 'render', text: 'flowchart LR\n  A --> B', theme }, '*'), theme);
    await page.waitForFunction(n => window.__out.filter(m => m.type === 'rendered').length > n, before, { timeout: 10000 });
  };
  await sendTheme('neo');
  assert.equal(await menu(), 'neo');
  assert.equal(await usedTheme(), 'neo');
  // Ett val i menyn ritar om med det temat.
  const before = await renderedCount();
  await page.selectOption('#theme', 'redux');
  await page.waitForFunction(n => window.__out.filter(m => m.type === 'rendered').length > n, before, { timeout: 10000 });
  assert.equal(await usedTheme(), 'redux');
  // Nästa ändring i filen har samma inställning: menyvalet står kvar.
  await sendTheme('neo');
  assert.equal(await menu(), 'redux');
  assert.equal(await usedTheme(), 'redux');
  // Inställningen ändras: menyn följer med.
  await sendTheme('forest');
  assert.equal(await menu(), 'forest');
  assert.equal(await usedTheme(), 'forest');
  await sendTheme(undefined);
  assert.equal(await menu(), 'auto');
});

/** Skickar ett diagram och väntar tills det ritats. */
async function draw(msg) {
  const before = await renderedCount();
  await page.evaluate(msg => window.postMessage({ type: 'render', ...msg }, '*'), msg);
  await page.waitForFunction(n => window.__out.filter(m => m.type === 'rendered').length > n, before, { timeout: 10000 });
}

test('förhandsvisning: en ny fil anpassas till fönstret (Fit), samma fil behåller zoomen', async () => {
  const first = 'flowchart LR\n  A --> B --> C';
  const other = 'stateDiagram-v2\n  [*] --> X\n  X --> Y : go\n  Y --> [*]';
  await draw({ text: first, fit: true });
  const fitted = await page.evaluate(() => window.__preview.view.s);
  // Zooma in, som användaren gör.
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  await page.waitForTimeout(400);
  const zoomed = await page.evaluate(() => window.__preview.view.s);
  assert.ok(zoomed > fitted * 1.3, `zoom ${fitted} -> ${zoomed}`);
  // Samma fil ändras (till exempel något döljs): zoomen ligger kvar.
  await draw({ text: first + '\n  C --> D' });
  assert.ok(Math.abs(await page.evaluate(() => window.__preview.view.s) - zoomed) < 1e-6, 'zoomen ska ligga kvar');
  // Byte till en annan fil: hela diagrammet syns.
  await draw({ text: other, fit: true });
  const s = await page.evaluate(() => window.__preview.view.s);
  await page.keyboard.press('0');
  await page.waitForTimeout(400);
  assert.ok(Math.abs(await page.evaluate(() => window.__preview.view.s) - s) < 1e-3, 'ska vara som Fit');
});

// ---- markeringen: bara det som faktiskt är valt ska lysa, aldrig något annat efter att något döljs

const highlighted = () => page.evaluate(() => [...document.querySelectorAll('#stage svg .mm-selected')].map(e => e.textContent.trim()));

async function clickEdgeText(text) {
  const box = await page.evaluate(text => {
    const g = [...document.querySelectorAll('#stage svg g.edgeLabel')].find(e => e.textContent.trim() === text);
    const r = g.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, text);
  await page.mouse.click(box.x, box.y);
}

const FLOW = 'flowchart LR\n  A -->|ett| B\n  B -->|två| C\n  C -->|tre| D';

test('markering: en vald piltext som döljs lämnar ingen markering på nästa pil', async () => {
  await draw({ text: FLOW, fit: true });
  await clickEdgeText('två');
  assert.deepEqual(await highlighted(), ['två']);
  await draw({ text: 'flowchart LR\n  A -->|ett| B\n  C -->|tre| D\n  B\n  C' });
  assert.deepEqual(await highlighted(), []);
});

test('markering: när något före den valda piltexten döljs lyser ingen annan pil', async () => {
  await draw({ text: FLOW, fit: true });
  await clickEdgeText('två');
  await draw({ text: 'flowchart LR\n  B -->|två| C\n  C -->|tre| D' });
  assert.ok(!(await highlighted()).includes('tre'));
});

test('markering: piltexten är kvar när diagrammet ritas om med samma piltexter', async () => {
  await draw({ text: FLOW, fit: true });
  await clickEdgeText('två');
  await draw({ text: `${FLOW}\n  D --> E` });
  assert.deepEqual(await highlighted(), ['två']);
});

test('markering: en vald nod som döljs lämnar ingen markering', async () => {
  await draw({ text: 'flowchart LR\n  A --> B\n  B --> C', fit: true });
  await page.evaluate(() => window.postMessage({ type: 'focus', kind: 'node', id: 'B' }, '*'));
  await page.waitForFunction(() => document.querySelector('#stage svg .mm-selected'));
  await draw({ text: 'flowchart LR\n  A\n  C' });
  assert.deepEqual(await highlighted(), []);
});

test('markering: en dold grupp förväxlas inte med en grupp vars id slutar likadant', async () => {
  await draw({ text: 'flowchart LR\n  subgraph Bar-Foo\n    A\n  end\n  subgraph Foo\n    B\n  end', fit: true });
  await draw({ text: 'flowchart LR\n  subgraph Bar-Foo\n    A\n  end\n  B' });
  await page.evaluate(() => window.postMessage({ type: 'focus', kind: 'subgraph', id: 'Foo' }, '*'));
  await page.waitForTimeout(200);
  assert.deepEqual(await highlighted(), []);
});

test('markering: att välja något dolt i trädet tar bort den gamla markeringen', async () => {
  await draw({ text: 'flowchart LR\n  A --> B', fit: true });
  await page.evaluate(() => window.postMessage({ type: 'focus', kind: 'node', id: 'A' }, '*'));
  await page.waitForFunction(() => document.querySelector('#stage svg .mm-selected'));
  await page.evaluate(() => window.postMessage({ type: 'focus', kind: 'node', id: 'Finnsinte' }, '*'));
  await page.waitForFunction(() => !document.querySelector('#stage svg .mm-selected'));
  // En pil i trädet har ingen egen markering i bilden.
  await page.evaluate(() => window.postMessage({ type: 'focus', kind: 'node', id: 'A' }, '*'));
  await page.waitForFunction(() => document.querySelector('#stage svg .mm-selected'));
  await page.evaluate(() => window.postMessage({ type: 'clearSelection' }, '*'));
  await page.waitForFunction(() => !document.querySelector('#stage svg .mm-selected'), null, { timeout: 2000 });
});

test('markering: varje grupp i exemplen hittas med sitt id', async () => {
  const fs = require('node:fs');
  for (const file of ['class.mmd', 'demo.mmd', 'state.mmd']) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'samples', file), 'utf8');
    await draw({ text, fit: true });
    const { parseDiagram } = require('../out/diagram');
    for (const id of parseDiagram(text).subgraphs.keys()) {
      assert.ok(await page.evaluate(id => !!window.__preview.findElement('subgraph', id), id), `${file}: ${id}`);
    }
  }
});

// ---- Show in Diagram: VS Code säger vilken piltext som ska visas

test('Show in Diagram: varje pil med text i exemplen hittar sin egen text i bilden', async () => {
  const fs = require('node:fs');
  const { parseDiagram } = require('../out/diagram');
  const { resolveTarget } = require('../out/showInDiagram');
  const { edgeAtClick } = require('../out/edgeClick');
  for (const file of ['Test.mmd', 'class.mmd', 'demo.mmd', 'manufacturing.mmd', 'sequence.mmd', 'state.mmd']) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'samples', file), 'utf8');
    const model = parseDiagram(text);
    await draw({ text, fit: true });
    const none = new Set();
    let shown = 0;
    for (const edge of model.edges) {
      const target = resolveTarget(model, none, { kind: 'edge', edge });
      if (target.kind !== 'edgeText') continue;
      const hit = await page.evaluate(msg => new Promise(done => {
        window.postMessage({ type: 'focusEdge', ...msg }, '*');
        setTimeout(() => {
          const texts = Labels.edgeTexts(window.__preview.svg);
          done({ texts: texts.map(t => t.text), index: texts.findIndex(t => t.el.classList.contains('mm-selected')) });
        }, 30);
      }), target);
      assert.ok(hit.index >= 0, `${file}: ${edge.key} markerades inte`);
      assert.equal(edgeAtClick(model, none, hit.texts, hit.index)?.key, edge.key, file);
      shown++;
    }
    assert.ok(shown > 0, `${file}: inga pilar med text`);
  }
});

test('Show in Diagram: en piltext zoomas som en nod, inte till hela fönstret', async () => {
  await draw({ text: FLOW, fit: true });
  await page.evaluate(() => window.postMessage({ type: 'focusEdge', text: 'två', nth: 0 }, '*'));
  await page.waitForTimeout(600);
  assert.deepEqual(await highlighted(), ['två']);
  assert.ok(await page.evaluate(() => window.__preview.view.s <= Math.max(Zoom.NODE_FOCUS_MAX, 1) + 1e-6));
});

// ------------------------------------------------------------ knapp för att fälla ihop och ut i bilden

/** Skickar ett render-meddelande som VS Code gör och väntar tills det är ritat. */
async function sendRender(msg) {
  const before = await renderedCount();
  await page.evaluate(m => window.postMessage({ type: 'render', ...m }, '*'), msg);
  await page.waitForFunction(n => window.__out.filter(m => m.type === 'rendered').length > n, before, { timeout: 10000 });
}

/** Knappen för gruppen: om den finns, vad den visar och om den ligger i gruppens övre högra hörn. */
const toggleInfo = id => page.evaluate(id => {
  const btn = [...document.querySelectorAll('#stage svg .mm-toggle')].find(b => b.dataset.id === id);
  if (!btn) return null;
  const owner = window.__preview.findElement('subgraph', id);
  const b = btn.getBoundingClientRect();
  const o = owner.getBoundingClientRect();
  return {
    inside: owner.contains(btn),
    collapsed: btn.dataset.collapsed,
    symbol: btn.querySelector('.mm-toggle-collapse') ? 'collapse' : btn.querySelector('.mm-toggle-expand') ? 'expand' : null,
    title: btn.querySelector('title')?.textContent,
    // Avstånd från gruppens högra och övre kant, i skärmpixlar.
    right: o.right - b.right, top: b.top - o.top, size: b.width,
  };
}, id);

test('knapp i bilden: en sammansatt state har en minimeringsknapp i sitt övre högra hörn', async () => {
  await sendRender({ text: STATE, toggles: [{ id: 'Ansluten', collapsed: false }], collapsible: 1, fit: true });
  const info = await toggleInfo('Ansluten');
  assert.ok(info, 'ingen knapp');
  assert.equal(info.inside, true);
  assert.equal(info.collapsed, 'false');
  assert.equal(info.symbol, 'collapse');
  assert.equal(info.title, 'Collapse');
  assert.ok(info.right >= 0 && info.right < 20 && info.top >= 0 && info.top < 20, JSON.stringify(info));
});

test('knapp i bilden: en hopfälld grupp ritas som en ruta med maximeringsknapp', async () => {
  const { parseDiagram, filterDiagram } = require('../out/diagram');
  const text = filterDiagram(parseDiagram(STATE), new Set(['c:Ansluten']));
  await sendRender({ text, toggles: [{ id: 'Ansluten', collapsed: true }], collapsible: 1, fit: true });
  const info = await toggleInfo('Ansluten');
  assert.ok(info, 'ingen knapp');
  assert.equal(info.collapsed, 'true');
  assert.equal(info.symbol, 'expand');
  assert.equal(info.title, 'Expand');
});

test('knapp i bilden: subgrafer i flowchart och namespaces i class diagram får knappen', async () => {
  const flow = 'flowchart LR\n  subgraph S [Grupp]\n    a --> b\n  end\n  b --> c';
  await sendRender({ text: flow, toggles: [{ id: 'S', collapsed: false }], collapsible: 1, fit: true });
  assert.equal((await toggleInfo('S'))?.symbol, 'collapse', 'flowchart');
  const cls = 'classDiagram\n  namespace Shop {\n    class Order\n    class Rad\n  }\n  Order --> Kund';
  await sendRender({ text: cls, toggles: [{ id: 'Shop', collapsed: false }], collapsible: 1, fit: true });
  assert.equal((await toggleInfo('Shop'))?.symbol, 'collapse', 'class diagram');
});

test('knapp i bilden: klick på knappen fäller ihop gruppen, inte markerar den', async () => {
  await sendRender({ text: STATE, toggles: [{ id: 'Ansluten', collapsed: false }], collapsible: 1, fit: true });
  const at = await page.evaluate(() => {
    const r = document.querySelector('#stage svg .mm-toggle').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.evaluate(() => { window.__out.length = 0; });
  await page.mouse.click(at.x, at.y);
  const out = await page.evaluate(() => window.__out.filter(m => m.type !== 'rendered'));
  assert.deepEqual(out, [{ type: 'toggleGroup', id: 'Ansluten' }]);
});

test('knapp i bilden: knappen följer inte med i exporten', async () => {
  await sendRender({ text: STATE, toggles: [{ id: 'Ansluten', collapsed: false }], collapsible: 1, fit: true });
  await page.evaluate(() => { window.__out.length = 0; });
  await page.click('button[data-action="svg"]');
  await page.waitForFunction(() => window.__out.some(m => m.type === 'export'), null, { timeout: 10000 });
  const data = await page.evaluate(() => window.__out.find(m => m.type === 'export').data);
  assert.ok(data.includes('Ansluten'), 'exporten saknar diagrammet');
  assert.ok(!data.includes('mm-toggle'), 'knappen följde med i exporten');
});

test('högerklick i bilden: menyn vet om diagrammet har grupper, och VS Codes Kopiera/Klistra in visas inte', async () => {
  await sendRender({ text: STATE, toggles: [{ id: 'Ansluten', collapsed: false }], collapsible: 1, fit: true });
  let ctx = await page.evaluate(() => JSON.parse(document.getElementById('stage').dataset.vscodeContext));
  assert.deepEqual(ctx, { preventDefaultContextMenuItems: true, mermaidTreeGroups: true });
  await sendRender({ text: 'flowchart LR\n  a --> b', toggles: [], collapsible: 0, fit: true });
  ctx = await page.evaluate(() => JSON.parse(document.getElementById('stage').dataset.vscodeContext));
  assert.deepEqual(ctx, { preventDefaultContextMenuItems: true, mermaidTreeGroups: false });
});

test('knapp i bilden: Mermaids färger för noder och kluster tar inte över knappens symboler', async () => {
  const { parseDiagram, filterDiagram } = require('../out/diagram');
  const { groupToggles } = require('../out/tree');
  const model = parseDiagram('flowchart LR\n  subgraph S [S]\n    a\n  end\n  subgraph T [T]\n    c\n  end\n  a --> c');
  const hidden = new Set(['c:T']);
  await sendRender({ text: filterDiagram(model, hidden), toggles: groupToggles(model, hidden), collapsible: 2, fit: true });
  const strokes = await page.evaluate(() => ['.mm-toggle-collapse', '.mm-toggle-expand']
    .map(sel => getComputedStyle(document.querySelector(`#stage svg ${sel}`)).stroke));
  assert.equal(strokes[1], strokes[0], `minimera ${strokes[0]}, maximera ${strokes[1]}`);
});

test('fokus på grupp: varje synlig state ritas inuti sin grupp (LargeState, state.mmd)', async () => {
  const fs = require('node:fs');
  const { parseDiagram, filterDiagram } = require('../out/diagram');
  const { groupNeighborhood, nodeKey, visibility } = require('../out/parser');
  const { focusHidden } = require('../out/chain');
  const wrong = [];
  for (const file of ['LargeState.mmd', 'state.mmd']) {
    const model = parseDiagram(fs.readFileSync(path.join(__dirname, '..', 'samples', file), 'utf8'));
    for (const sg of model.subgraphs.keys()) {
      const keep = groupNeighborhood(model, sg);
      const hidden = new Set(focusHidden(model, keep));
      await sendRender({ text: filterDiagram(model, hidden), fit: true });
      const vis = visibility(model, hidden);
      const pairs = [...model.nodes.values()].filter(n => n.subgraph && !n.pseudo && !vis.isNodeHidden(n.id)).map(n => [n.id, n.subgraph]);
      const outside = await page.evaluate(pairs => pairs.filter(([id, sg]) => {
        const n = window.__preview.findElement('node', id)?.getBoundingClientRect();
        const c = window.__preview.findElement('subgraph', sg)?.getBoundingClientRect();
        return !n || !c || n.left < c.left || n.right > c.right || n.top < c.top || n.bottom > c.bottom;
      }).map(([id, sg]) => `${id} utanför ${sg}`), pairs);
      wrong.push(...outside.map(s => `${file} fokus ${sg}: ${s}`));
    }
  }
  assert.deepEqual(wrong, []);
});

test('Focus: varje synlig state ritas inuti sin grupp när fokus börjar i en grupp (LargeState)', async () => {
  const fs = require('node:fs');
  const { parseDiagram, filterDiagram } = require('../out/diagram');
  const { nodeKey, visibility } = require('../out/parser');
  const { chain, focusHidden } = require('../out/chain');
  const model = parseDiagram(fs.readFileSync(path.join(__dirname, '..', 'samples', 'LargeState.mmd'), 'utf8'));
  const wrong = [];
  for (const sg of model.subgraphs.keys()) {
    const keep = chain(model, { kind: 'subgraph', id: sg }, 'both', Infinity);
    const hidden = new Set(focusHidden(model, keep));
    await sendRender({ text: filterDiagram(model, hidden), fit: true });
    const vis = visibility(model, hidden);
    const pairs = [...model.nodes.values()].filter(n => n.subgraph && !n.pseudo && !vis.isNodeHidden(n.id)).map(n => [n.id, n.subgraph]);
    const outside = await page.evaluate(pairs => pairs.filter(([id, g]) => {
      const n = window.__preview.findElement('node', id)?.getBoundingClientRect();
      const c = window.__preview.findElement('subgraph', g)?.getBoundingClientRect();
      return !n || !c || n.left < c.left || n.right > c.right || n.top < c.top || n.bottom > c.bottom;
    }).map(([id, g]) => `${id} utanför ${g}`), pairs);
    wrong.push(...outside.map(s => `kedja från ${sg}: ${s}`));
  }
  assert.deepEqual(wrong, []);
});

// ------------------------------------------------------------ fokus flyttar vyn till det som syns kvar

test('fokus: vyn visar det som är kvar och markerar elementet, även när fokus kommer medan bilden ritas om', async () => {
  const fs = require('node:fs');
  const { parseDiagram, filterDiagram } = require('../out/diagram');
  const { nodeKey } = require('../out/parser');
  const { chain, focusHidden } = require('../out/chain');
  const model = parseDiagram(fs.readFileSync(path.join(__dirname, '..', 'samples', 'LargeState.mmd'), 'utf8'));
  await sendRender({ text: filterDiagram(model, new Set()), fit: true });
  // Zooma in långt bort från W10, som man gör innan man fokuserar.
  await page.evaluate(() => window.__preview.focusElement('node', 'W1_F1'));
  await page.waitForTimeout(500);
  const keep = chain(model, { kind: 'node', id: 'W10_F3' }, 'both', 1);
  const text = filterDiagram(model, new Set(focusHidden(model, keep)));
  // Som VS Code: nytt diagram och fokus direkt efter, utan att vänta på att bilden är klar.
  const before = await renderedCount();
  await page.evaluate(text => {
    window.postMessage({ type: 'render', text }, '*');
    window.postMessage({ type: 'focus', kind: 'node', id: 'W10_F3', fit: true }, '*');
  }, text);
  await page.waitForFunction(n => window.__out.filter(m => m.type === 'rendered').length > n, before, { timeout: 10000 });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    const stage = document.getElementById('stage').getBoundingClientRect();
    const inside = b => b.left >= stage.left - 1 && b.right <= stage.right + 1 && b.top >= stage.top - 1 && b.bottom <= stage.bottom + 1;
    const sel = document.querySelector('#stage svg .mm-selected');
    return {
      selected: sel ? window.__preview.findElement('node', 'W10_F3') === sel : false,
      allVisible: [...document.querySelectorAll('#stage svg g.node')].every(g => inside(g.getBoundingClientRect())),
    };
  });
  assert.deepEqual(r, { selected: true, allVisible: true });
});

// ------------------------------------------------------------ samma state i två sammansatta states

test('delad state: Mermaid ritar den i gruppen varningen säger, och inte i den andra', async () => {
  const fs = require('node:fs');
  const { parseDiagram } = require('../out/diagram');
  const { sharedStates } = require('../out/sharedStates');
  const texts = fs.readdirSync(path.join(__dirname, '..', 'samples')).filter(f => f.endsWith('.mmd'))
    .map(f => fs.readFileSync(path.join(__dirname, '..', 'samples', f), 'utf8'))
    .concat(['stateDiagram-v2\n  state A {\n    s --> t\n  }\n  state B {\n    s\n  }\n  state C {\n    u --> s\n  }']);
  let checked = 0;
  const wrong = [];
  for (const text of texts) {
    const issues = sharedStates(text, parseDiagram(text));
    if (!issues.length) continue;
    await sendRender({ text, fit: true });
    for (const i of issues) {
      checked++;
      const r = await page.evaluate(({ id, group, drawnIn }) => {
        const box = el => el?.getBoundingClientRect();
        const n = box(window.__preview.findElement('node', id));
        const within = sg => { const c = box(window.__preview.findElement('subgraph', sg)); return !!(n && c && n.left >= c.left && n.right <= c.right && n.top >= c.top && n.bottom <= c.bottom); };
        return { drawn: within(drawnIn), other: group !== drawnIn && within(group) };
      }, i);
      if (!r.drawn || r.other) wrong.push(`${i.id}: i ${i.drawnIn} ${r.drawn}, i ${i.group} ${r.other}`);
    }
  }
  assert.ok(checked >= 3, `bara ${checked} varningar kontrollerade`);
  assert.deepEqual(wrong, []);
});

test('delad state: efter snabbfixen (eget namn i gruppen) ritar Mermaid en state i varje grupp', async () => {
  const fs = require('node:fs');
  const { parseDiagram } = require('../out/diagram');
  const { sharedStates, ownNameSuggestion } = require('../out/sharedStates');
  let text = fs.readFileSync(path.join(__dirname, '..', 'samples', 'LargeState-old.mmd'), 'utf8');
  const before = sharedStates(text, parseDiagram(text));
  assert.ok(before.length >= 2, `${before.length} varningar`);
  const fixes = [];
  // Som snabbfixen, en varning i taget: byt namn på användningarna i gruppen, bakifrån på varje rad.
  for (let issues = before; issues.length; issues = sharedStates(text, parseDiagram(text))) {
    const [issue] = issues;
    const name = ownNameSuggestion(parseDiagram(text), issue);
    const lines = text.split('\n');
    for (const r of [...issue.ranges].sort((a, b) => b.start - a.start)) lines[r.line] = lines[r.line].slice(0, r.start) + name + lines[r.line].slice(r.end);
    text = lines.join('\n');
    fixes.push({ name, group: issue.group, id: issue.id, drawnIn: issue.drawnIn });
    assert.ok(fixes.length < 10, 'varningarna tar inte slut');
  }
  await sendRender({ text, fit: true });
  const wrong = await page.evaluate(fixes => fixes.flatMap(f => {
    const box = el => el?.getBoundingClientRect();
    const within = (id, sg) => { const n = box(window.__preview.findElement('node', id)); const c = box(window.__preview.findElement('subgraph', sg));
      return !!(n && c && n.left >= c.left && n.right <= c.right && n.top >= c.top && n.bottom <= c.bottom); };
    return [!within(f.name, f.group) && `${f.name} inte i ${f.group}`, !within(f.id, f.drawnIn) && `${f.id} inte i ${f.drawnIn}`].filter(Boolean);
  }), fixes);
  assert.deepEqual(wrong, []);
});

// ------------------------------------------------------------ lång titel på en inre grupp

test('grupper: en yttre grupp rymmer en inre grupp med lång titel, och knappen täcker inte titlarna', async () => {
  const text = `stateDiagram-v2
  x --> Outer
  state Outer {
    state "A very long title for the inner composite state here" as Inner {
      a --> b
    }
  }`;
  await sendRender({ text, toggles: [{ id: 'Outer', collapsed: false }, { id: 'Inner', collapsed: false }], collapsible: 2, fit: true });
  const r = await page.evaluate(() => {
    const box = id => window.__preview.findElement('subgraph', id).querySelector('rect').getBoundingClientRect();
    const [outer, inner] = [box('Outer'), box('Inner')];
    const overlaps = id => {
      const g = window.__preview.findElement('subgraph', id);
      const title = [...g.querySelectorAll(':scope > g.cluster-label, :scope > text, :scope > g > text')].map(t => t.getBoundingClientRect()).find(b => b.width > 0);
      const btn = g.querySelector(':scope > .mm-toggle')?.getBoundingClientRect();
      return !!(title && btn && title.right > btn.left - 1 && title.left < btn.right && title.bottom > btn.top && title.top < btn.bottom);
    };
    return {
      innerInsideOuter: inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5,
      buttonOverTitle: { Outer: overlaps('Outer'), Inner: overlaps('Inner') },
    };
  });
  assert.deepEqual(r, { innerInsideOuter: true, buttonOverTitle: { Outer: false, Inner: false } });
});

const LONG_TITLE = 'Faskorinaasdfasdfasd sdafsdaf sadfsdaf df';

/**
 * Ritar sju grupper bredvid varandra där M har en lång titel, och beskriver M. Med `sample` ritas i
 * stället samples/LargeState-old.mmd med den långa titeln på FOM, tätt mellan Pelmora och Zandrik.
 */
async function longTitleGroup(settings = {}, layout = '', sample = false) {
  const title = LONG_TITLE;
  // Som i samples/LargeState-old.mmd: flera grupper bredvid varandra, med smala namn runt den långa.
  const group = (id, name) => `    state "${name}" as ${id} {\n      [*] --> ${id}1 : Go\n      ${id}1 --> ${id}2\n      ${id}2 --> ${id}3 : Next\n    }`;
  const others = ['Rasken', 'Pelmora', 'Zandrik', 'Kordexa', 'Yelvani', 'Bromvex'];
  let text = ['stateDiagram-v2', '  x --> Outer', '  state Outer {',
    ...others.slice(0, 3).map((n, i) => group(`G${i}`, n)),
    group('M', title),
    ...others.slice(3).map((n, i) => group(`G${i + 3}`, n)),
    '  }'].join('\n');
  let ids = ['Outer', 'M', ...others.map((_, i) => `G${i}`)];
  let target = 'M';
  let neighbours = others.map((_, i) => `G${i}`);
  if (sample) {
    const fs = require('node:fs');
    text = fs.readFileSync(path.join(__dirname, '..', 'samples', 'LargeState-old.mmd'), 'utf8')
      .replace(/state "[^"]*" as FOM/, `state "${title}" as FOM`);
    ids = [...text.matchAll(/ as (w+) {/g)].map(m => m[1]);
    target = 'FOM';
    // Grupperna i Veltrix utom FOM (Veltrix själv ligger runt den).
    neighbours = ['QOR', 'MUR', 'TAV', 'ROV', 'SUV', 'YEN', 'DRE'];
  }
  // Layoutmenyn utan change-händelse, så att bara sendRender ritar.
  await page.evaluate(v => { document.getElementById('layout').value = v; }, layout);
  await sendRender({ text, toggles: ids.map(id => ({ id, collapsed: false })), collapsible: ids.length, fit: true, ...settings });
  const r = await page.evaluate(({ target, neighbours }) => {
    const frame = id => {
      const rs = [...window.__preview.findElement('subgraph', id).querySelectorAll('rect')].map(r => r.getBoundingClientRect());
      return {
        left: Math.min(...rs.map(r => r.left)), right: Math.max(...rs.map(r => r.right)),
        top: Math.min(...rs.map(r => r.top)), bottom: Math.max(...rs.map(r => r.bottom)),
      };
    };
    const m = frame(target);
    // Grannarna får inte överlappa den inre gruppen, åt något håll.
    const hits = o => m.left < o.right - 0.5 && o.left < m.right - 0.5 && m.top < o.bottom - 0.5 && o.top < m.bottom - 0.5;
    const label = window.__preview.findElement('subgraph', target).querySelector(':scope > g.cluster-label');
    const shown = [...label.querySelectorAll('p, span, text, div')].map(e => e.getBoundingClientRect()).filter(b => b.width);
    const textBox = { left: Math.min(...shown.map(b => b.left)), right: Math.max(...shown.map(b => b.right)), top: Math.min(...shown.map(b => b.top)), bottom: Math.max(...shown.map(b => b.bottom)) };
    const btn = window.__preview.findElement('subgraph', target).querySelector(':scope > .mm-toggle')?.getBoundingClientRect();
    return {
      overlapsNeighbours: neighbours.map(frame).some(hits),
      titleInside: textBox.left >= m.left && textBox.right <= m.right,
      shortened: /…$/.test(label.textContent.trim()),
      tooltip: label.querySelector('title')?.textContent,
      buttonOverTitle: !!btn && textBox.right > btn.left - 1 && textBox.left < btn.right && textBox.bottom > btn.top && textBox.top < btn.bottom,
    };
  }, { target, neighbours });
  await page.evaluate(() => { document.getElementById('layout').value = ''; });
  return r;
}

test('grupper: en lång titel på en inre grupp kortas med … när gruppen ligger tätt mellan grannarna (ELK)', async () => {
  assert.deepEqual(await longTitleGroup({}, '', true), { overlapsNeighbours: false, titleInside: true, shortened: true, tooltip: LONG_TITLE, buttonOverTitle: false });
});

test('grupper: finns det luft bredvid gruppen växer den i stället, och titeln visas hel', async () => {
  // Här lägger ELK den långa gruppen i en egen rad med plats bredvid.
  assert.deepEqual(await longTitleGroup(), { overlapsNeighbours: false, titleInside: true, shortened: false, tooltip: undefined, buttonOverTitle: false });
});

test('grupper: med shortenLongGroupTitles av ritas titeln som Mermaid gör, hel och utan …', async () => {
  const r = await longTitleGroup({ shortenLongGroupTitles: false });
  assert.deepEqual({ shortened: r.shortened, tooltip: r.tooltip }, { shortened: false, tooltip: undefined });
  // Mermaid gör gruppen bredare än luckan, så den går in i grannarna.
  assert.equal(r.overlapsNeighbours, true);
});

test('grupper: med dagre finns plats bredvid gruppen, så titeln visas hel och utan att knappen täcker den', async () => {
  // dagre lägger luft mellan grupperna: gruppen får växa in i luften i stället för att titeln kortas.
  assert.deepEqual(await longTitleGroup({}, 'dagre'), { overlapsNeighbours: false, titleInside: true, shortened: false, tooltip: undefined, buttonOverTitle: false });
  // Också i LargeState-old, där ELK lägger gruppen tätt mellan grannarna.
  assert.deepEqual(await longTitleGroup({}, 'dagre', true), { overlapsNeighbours: false, titleInside: true, shortened: false, tooltip: undefined, buttonOverTitle: false });
});

// ------------------------------------------------------------ diagram i en Markdown-fil

/** Listan över diagrammen i verktygsraden: om den syns, namnen och vilket som är valt. */
const diagramList = () => page.evaluate(() => {
  const sel = document.getElementById('diagram');
  const box = sel?.closest('#diagrams');
  return sel && { shown: !!box && !box.hidden && box.getBoundingClientRect().width > 0, labels: [...sel.options].map(o => o.textContent), index: sel.selectedIndex };
});

test('markdown: listan över diagrammen syns bara för en Markdown-fil med flera diagram, och ett val skickas till VS Code', async () => {
  await sendRender({ text: 'flowchart LR\n  a --> b', fit: true, diagrams: { labels: ['Orderflöde – stateDiagram-v2 (line 8)', 'sequenceDiagram (line 18)'], index: 1 } });
  assert.deepEqual(await diagramList(), { shown: true, labels: ['Orderflöde – stateDiagram-v2 (line 8)', 'sequenceDiagram (line 18)'], index: 1 });

  await page.evaluate(() => { window.__out.length = 0; });
  await page.selectOption('#diagram', { index: 0 });
  assert.deepEqual(await page.evaluate(() => window.__out.find(m => m.type === 'chooseBlock')), { type: 'chooseBlock', index: 0 });

  // Ett enda diagram, eller en Mermaid-fil: ingen lista.
  await sendRender({ text: 'flowchart LR\n  a --> b', fit: true, diagrams: { labels: ['flowchart (line 2)'], index: 0 } });
  assert.equal((await diagramList()).shown, false);
  await sendRender({ text: 'flowchart LR\n  a --> b', fit: true });
  assert.equal((await diagramList()).shown, false);
});

test('markdown: listan finns i både förhandsvisningen och testsidan', () => {
  const fs = require('node:fs');
  const root = path.join(__dirname, '..');
  for (const file of ['src/extension.ts', 'media/harness.html']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(src, /<span id="diagrams" hidden>\s*<label for="diagram">Diagram<\/label>\s*<select id="diagram"/, file);
  }
});

// ------------------------------------------------------------ anteckningar i sekvensdiagram

const NOTES_SEQ = `sequenceDiagram
  participant A
  participant B
  participant C
  Note over A,B: start
  A->>B: hej
  loop L
    Note right of B: inne i loopen
    B->>C: poll
  end
  Note left of C: bara C
  Note over A: slut`;

/** Klickar mitt på anteckningen med texten och ger det som skickades till VS Code. */
async function clickNote(text) {
  const box = await page.evaluate(text => {
    const t = [...document.querySelectorAll('#stage svg .noteText')].find(e => e.textContent.trim() === text);
    const r = t.closest('g').querySelector('rect.note').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + 3 };
  }, text);
  await page.evaluate(() => { window.__out.length = 0; });
  await page.mouse.click(box.x, box.y);
  return page.evaluate(() => window.__out.find(m => m.type === 'clicked'));
}

test('anteckning: ritas i kodens ordning, och ett klick skickar vilken i ordningen den är', async () => {
  await sendRender({ text: NOTES_SEQ, fit: true });
  const texts = await page.evaluate(() => [...document.querySelectorAll('#stage svg rect.note')].map(r => r.closest('g').querySelector('.noteText')?.textContent.trim()));
  assert.deepEqual(texts, ['start', 'inne i loopen', 'bara C', 'slut']);
  for (const [i, text] of texts.entries()) {
    assert.deepEqual(await clickNote(text), { type: 'clicked', kind: 'note', id: i, toggle: false, branch: false }, text);
  }
});
