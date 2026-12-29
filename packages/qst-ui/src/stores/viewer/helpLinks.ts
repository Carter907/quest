export interface HelpLink {
  label: string;
  url: string;
}

/** Published viewers and exported websites link to these addresses, so renaming a page breaks graphs already online. */
const DOCS_URL = 'https://github.com/Carter907/quest/blob/main/docs';

export const QUEST_URL = 'https://qstweb.org';

export const VIEWER_HELP: HelpLink = {
  label: 'Using the viewer',
  url: `${DOCS_URL}/USING_THE_VIEWER.md`
};

export const KNOWLEDGE_GRAPH_HELP: HelpLink = {
  label: 'What is a knowledge graph?',
  url: `${DOCS_URL}/KNOWLEDGE_GRAPHS.md`
};
