# Changelog

## 0.8.1

- Clicking a note (`Note over …`) in a sequence diagram's preview goes to its line in the code.
- Participants are suggested as soon as you start typing a line. VS Code turns quick suggestions off when an
  extension such as Copilot suggests text inline, so the list only opened after an arrow. Mermaid files now turn
  them on (not in comments or strings); change `editor.quickSuggestions` for `[mermaid]` to turn them off again.

## 0.8.0

- **Mermaid in Markdown**: diagrams in ` ```mermaid ` code blocks in a Markdown file get the tree and the
  preview. They show the diagram the cursor is in, and with more than one diagram in the file the **Diagram**
  list in the preview's toolbar chooses between them, named by the heading above each. Hiding and collapsing
  are kept per diagram, and clicks, checks and syntax errors go to the right line in the Markdown file. Right-click
  in the file for **Preview Diagram** and **Show Mermaid Tree**.
- **Focus in sequence diagrams**: Focus on a participant shows only its own messages and the participants they
  go to or come from. Messages between the others, and `loop`, `alt` and other blocks without any of the
  participant's messages, are hidden. Before, the messages linked almost every participant, so nothing was
  hidden. Other diagram types are unchanged.

## 0.7.2

- **Long group titles**: a group with a long title no longer covers its neighbours. It first grows into free space
  beside it, so with dagre the whole title usually shows. Where there is no room the group keeps to its space and
  the title is shortened with …; hover to see all of it. Turn this off with
  `mermaidTree.preview.shortenLongGroupTitles` to draw groups exactly as Mermaid does.
- An outer group holds an inner group that grew for its title, and the collapse button no longer covers titles.
- **Letter case quick fix**: names that differ only in letter case get a quick fix (Ctrl+.) that uses one spelling
  everywhere; the one that follows `mermaidTree.namingStyle` comes first.
- **Ctrl+K V** (Cmd+K V on macOS) opens the preview beside a Mermaid file, as for Markdown.
- **Show All** in the tree's title bar has a double check mark instead of an eye, which looked like the preview.
- Fix: titles were shortened too much when the preview was zoomed out.

## 0.7.1

- **Shared states**: a warning when the same state is used inside two composite states. Mermaid draws it as one
  state, in the last composite state that uses it, so it is missing from the other. Every use gets a warning that
  links to the other composite states, and the quick fix gives the state its own name in the one you are in. Turn
  it off with `mermaidTree.checks.sharedStates`.
- Fix: Focus, Show Closest Objects and Custom Focus… also hide composite states outside the chain, so an arrow
  between two of them no longer stays in the preview.
- The license names SortaGameDev.

## 0.7.0

- **Focus** (the target button on a tree row) shows the whole chain through a node or group: what leads there and
  what comes after, each followed in its own direction. Arrows to and from a composite state or subgraph count for
  what is inside it. In class diagrams a diamond points from the whole to the part and inheritance to the parent;
  relations without an arrow are followed both ways.
- **Show Closest Objects** (right-click a row) shows only what is directly linked. **Custom Focus…** chooses out
  only, in only or in and out, for 1, 2, 3 or all steps; the last choice is preselected per diagram type.
- Focus fits the preview to what is left and highlights the item.
- **Collapse buttons in the preview**: each group has a small button in its top right corner, and a collapsed group
  a button that expands it. Right-click the preview for **Collapse All in Diagram** and **Expand All in Diagram**.
  The buttons are not part of exports. In the tree, Focus is now the button on a group's row and collapsing is in
  its context menu.
- Fix: a state that is shown only because of an arrow outside its composite state is drawn inside the composite
  state, not outside it next to an empty group.

## 0.6.0

- **Show in Diagram**: right-click a line in the code or an item in the tree to open the preview and zoom to the
  element. On a line, the name under the cursor comes first, otherwise what the line is about. If the element is
  hidden you are told so and nothing is highlighted; inside a collapsed group the group is shown.
- **Similar names**: a warning on names that differ only in word separation, such as `orderplanned` and
  `order_planned`, with a quick fix that uses one of them everywhere.
- The name checks can be turned off one by one with `mermaidTree.checks.letterCase`, `similarNames` and
  `lookalikeLetters`.
- Fix: hiding something no longer moves the highlight in the preview to another element. A selected arrow text is
  cleared when the arrow texts change, and a hidden group is no longer mixed up with a group whose id ends the same.

## 0.5.0

- **Combine Class Diagrams…**: choose two or more class diagrams and see them drawn as one, in a read-only
  view that follows the files. Classes with the same name become one, so relations connect across the files.
  Members and relations found in several files are shown once, and different labels, namespaces or directions
  get a warning. Clicking something opens the right file and line.
- **Look-alike letters**: a warning, with the quick fix *Use Latin letters*, on names with Cyrillic, Greek or
  full-width letters that look like Latin ones.
- **Theme menu** in the preview, and Mermaid 12's new themes (`neo`, `neo-dark`, `redux`, `redux-dark`,
  `redux-color`, `redux-dark-color`) in `mermaidTree.preview.theme`.

## 0.4.0

- **Participant suggestions** in sequence diagrams: at the start of a message, after the arrow, in notes and
  after `activate`, `deactivate` and `destroy`.
- **Colors**: names get their own color in the editor through semantic highlighting (`type`, `class` and
  `namespace`, with `declaration` where a name is defined), which can be recolored with
  `editor.semanticTokenColorCustomizations`. The preview's Mermaid theme and theme variables
  are settings (`mermaidTree.preview.theme`, `mermaidTree.preview.themeVariables`).
- The preview fits the whole diagram when you switch to another file, and keeps the zoom while you edit
  the same file.
- Fix: `Note` with a capital N (and `create`, `destroy`) is highlighted like the other keywords.

## 0.3.0

- **Change Participant…** in the editor's context menu for sequence diagrams: swap one occurrence of a
  participant for another existing one.
- **Click the text on an arrow** in the preview (transition, message, relation) to select it in the tree
  and go to its line in the code.
- Everything is shown when a file is opened. What is hidden or collapsed is kept while the file is open; the
  new setting `mermaidTree.rememberHiddenState` keeps it after the file is closed, as before.
- **Naming rules**: the setting `mermaidTree.namingStyle` (camelCase, PascalCase or snake_case) warns about
  names that do not follow it, with quick fixes that rename one name or all names in the file, the command
  **Fix All Naming Issues**, and `source.fixAll.mermaidTree` for fixing on save.
- **Settings** button (gear) in the tree's title bar opens the extension's settings.
- Fix: a state used in a transition outside its composite state is shown once, inside the composite state
  (as Mermaid draws it), instead of also at the top of the tree.

## 0.2.0

- **Search Tree**: filter the structure tree by name, id, label, message or block title. Matching groups open
  and the match is highlighted.
- **Export** the diagram from the preview as SVG or PNG.
- **Rename** (F2 in the editor, Rename… in the tree) for nodes, states, participants, classes, subgraphs and
  namespaces.
- Fix: composite states and subgraphs grow to fit wide edge labels, which Mermaid lets stick out of the box.
- Fix: a diagram that changes while the preview is hidden behind another tab is drawn when the preview is
  shown, instead of with zero-size labels.

## 0.1.0

- Structure tree with hide, show and collapse for flowcharts, state, sequence and class diagrams.
- Live preview with zoom, pan, layout and look, and clicking in the preview to select in the tree and code.
- Mermaid syntax errors and letter-case conflicts in the editor.
