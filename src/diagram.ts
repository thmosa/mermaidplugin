// Väljer parser och filter efter diagramtyp, så att tillägget inte behöver veta vilken typ det är.

import { FlowModel, parseFlowchart, filterFlowchart } from './parser';
import { StateModel, parseState, filterState } from './stateParser';
import { SequenceModel, SequenceRender, parseSequence, filterSequence, filterSequenceDetailed } from './sequenceParser';
import { ClassModel, parseClass, filterClass } from './classParser';
import { trimLeading } from './markdown';

export type AnyModel = FlowModel | StateModel | SequenceModel | ClassModel;

export function parseDiagram(text: string): AnyModel {
  const flow = parseFlowchart(text);
  if (flow.supported) return flow;
  for (const parse of [parseState, parseSequence, parseClass]) {
    const m = parse(text);
    if (m.supported) return m;
  }
  return flow;
}

export function filterDiagram(model: AnyModel, hidden: ReadonlySet<string>): string {
  if (/^stateDiagram/.test(model.diagramType)) return filterState(model as StateModel, hidden);
  if (model.diagramType === 'sequenceDiagram') return filterSequence(model as SequenceModel, hidden);
  if (/^classDiagram/.test(model.diagramType)) return filterClass(model as ClassModel, hidden);
  return filterFlowchart(model as FlowModel, hidden);
}

/**
 * Det förhandsvisningen behöver: texten och, för sequence, vilka block som ritas i SVG-ordning. Tomma rader
 * först tas bort (ett diagram ur Markdown börjar med dem), eftersom frontmatter måste stå på första raden.
 */
export function renderInfo(model: AnyModel, hidden: ReadonlySet<string>): SequenceRender {
  const info = model.diagramType === 'sequenceDiagram'
    ? filterSequenceDetailed(model as SequenceModel, hidden)
    : { text: filterDiagram(model, hidden), blocks: [], rects: [], sections: {}, notes: [] };
  return { ...info, text: trimLeading(info.text).text };
}
