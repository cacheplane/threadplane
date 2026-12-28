import {
  Annotation,
  StateGraph,
  MemorySaver,
  START,
  END,
} from '@langchain/langgraph/web';
import catalog from '../content/docs-catalog.json';

type Result = { title: string; path: string };
const Search = Annotation.Root({
  query: Annotation<string>(),
  framework: Annotation<'angular' | 'react'>(),
  review: Annotation<boolean>(),
  results: Annotation<Result[]>(),
  selected: Annotation<Result | null>(),
});
export type SearchState = typeof Search.State;
const libraries: Record<string, string> = {
  'ag-ui': 'AG-UI',
  langgraph: 'LangGraph',
  'deep-agents': 'Deep Agents',
  a2ui: 'A2UI',
  render: 'json-render',
  chat: 'Chat',
};

function words(text: string) {
  return new Set(
    text
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.filter((w) => w.length > 2)
      .map((w) => w.replace(/s$/, ''))
  );
}
function rank({ framework, query }: SearchState) {
  const terms = words(query);
  const results = catalog
    .flatMap((doc) => {
      const variant = doc.variants[framework];
      if (!variant) return [];
      const heading = words(doc.title + ' ' + doc.id),
        body = words(variant.description ?? '');
      const score = [...terms].reduce(
        (sum, w) => sum + (heading.has(w) ? 4 : 0) + (body.has(w) ? 1 : 0),
        0
      );
      return score
        ? [
            {
              title:
                doc.title +
                (doc.library
                  ? ' · ' + (libraries[doc.library] ?? doc.library)
                  : ''),
              path: '/docs/' + framework + '/' + doc.id,
              score,
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.path.includes('/langgraph/')) -
          Number(a.path.includes('/langgraph/'))
    )
    .slice(0, 3);
  return { results, selected: null };
}
function choose({ selected, results }: SearchState) {
  return { selected: selected ?? results[0] ?? null };
}
export function docsGraph() {
  return new StateGraph(Search)
    .addNode('rank', rank)
    .addNode('choose', choose)
    .addEdge(START, 'rank')
    .addNode('approve', choose)
    .addConditionalEdges(
      'rank',
      ({ review, results }) =>
        review && results.length ? 'approve' : 'choose',
      ['choose', 'approve']
    )
    .addEdge('approve', END)
    .addEdge('choose', END)
    .compile({ checkpointer: new MemorySaver(), interruptBefore: ['approve'] });
}
