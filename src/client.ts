// Types
type StyleProperties = {
  [key: string]: string | number;
};

type Style = {
  [className: string]: StyleProperties;
};

// Core element generation
function applyStyle(
  element: HTMLElement,
  style: Style,
  className: string,
): void {
  const properties = style[className];
  if (properties) {
    Object.assign(element.style, properties);
  }
}

function createElement(
  tag: string,
  style: Style,
  className: string,
): HTMLElement {
  const element = document.createElement(tag);
  applyStyle(element, style, className);
  return element;
}

// Layout elements
function createMainLayout(style: Style): HTMLElement {
  const container = createElement("div", style, "mainLayout");
  return container;
}

// Left panel - Document Tree
function createTreeContainer(style: Style): HTMLElement {
  return createElement("div", style, "treeContainer");
}

function createTreeFolder(style: Style, name: string): HTMLElement {
  const folder = createElement("div", style, "treeFolder");
  folder.textContent = name;
  return folder;
}

function createTreeFile(style: Style, name: string): HTMLElement {
  const file = createElement("div", style, "treeFile");
  file.textContent = name;
  return file;
}

// Middle panel - Document View
function createDocumentView(style: Style): HTMLElement {
  return createElement("div", style, "documentView");
}

function createTextBuffer(style: Style): HTMLTextAreaElement {
  const buffer = createElement(
    "textarea",
    style,
    "textBuffer",
  ) as HTMLTextAreaElement;
  buffer.spellcheck = false;
  return buffer;
}

// Right panel - Metadata
function createMetadataPanel(style: Style): HTMLElement {
  return createElement("div", style, "metadataPanel");
}

function createMetadataSection(style: Style, title: string): HTMLElement {
  const section = createElement("div", style, "metadataSection");
  const titleElem = createElement("div", style, "metadataTitle");
  titleElem.textContent = title;
  section.appendChild(titleElem);
  return section;
}

function createKeywordList(style: Style, keywords: string[]): HTMLElement {
  const list = createElement("div", style, "keywordList");
  keywords.forEach((keyword) => {
    const item = createElement("div", style, "keyword");
    item.textContent = keyword;
    list.appendChild(item);
  });
  return list;
}

function createSimilarDocsList(style: Style, docs: string[]): HTMLElement {
  const list = createElement("div", style, "similarDocs");
  docs.forEach((doc) => {
    const item = createElement("div", style, "similarDoc");
    item.textContent = doc;
    list.appendChild(item);
  });
  return list;
}

function createSummary(style: Style, text: string): HTMLElement {
  const summary = createElement("div", style, "summary");
  summary.textContent = text;
  return summary;
}

// Default styles
const defaultStyle: Style = {
  mainLayout: {
    display: "flex",
    width: "100%",
    height: "100vh",
    gap: "1px",
    backgroundColor: "#f0f0f0",
  },
  treeContainer: {
    width: "250px",
    backgroundColor: "white",
    padding: "8px",
    overflowY: "auto",
  },
  treeFolder: {
    padding: "4px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  treeFile: {
    padding: "4px",
    paddingLeft: "20px",
    cursor: "pointer",
  },
  documentView: {
    flex: "1",
    backgroundColor: "white",
    padding: "8px",
  },
  textBuffer: {
    width: "100%",
    height: "100%",
    border: "none",
    padding: "8px",
    resize: "none",
    fontFamily: "monospace",
  },
  metadataPanel: {
    width: "300px",
    backgroundColor: "white",
    padding: "8px",
    overflowY: "auto",
  },
  metadataSection: {
    marginBottom: "16px",
  },
  metadataTitle: {
    fontWeight: "bold",
    marginBottom: "8px",
  },
  keywordList: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px",
  },
  keyword: {
    padding: "2px 6px",
    backgroundColor: "#eee",
    borderRadius: "4px",
    fontSize: "0.9em",
  },
  similarDocs: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  similarDoc: {
    padding: "4px",
    cursor: "pointer",
  },
  summary: {
    lineHeight: "1.5",
  },
};

// Initialize UI
export function initializeUI(style: Style = defaultStyle): void {
  const main = createMainLayout(style);

  const tree = createTreeContainer(style);
  const docView = createDocumentView(style);
  const metadata = createMetadataPanel(style);

  main.appendChild(tree);
  main.appendChild(docView);
  main.appendChild(metadata);

  document.body.appendChild(main);
}
