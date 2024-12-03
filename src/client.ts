// Types
type StyleProperties = {
  [key: string]: string | number;
};

type Style = {
  [className: string]: StyleProperties;
};

type FileNode = {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileNode[];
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

// Tree view functions
function createFileTreeItem(node: FileNode, style: Style): HTMLElement {
  const item = createElement(
    "div",
    style,
    node.type === "directory" ? "treeFolder" : "treeFile",
  );

  // Just use the name property
  item.textContent =
    node.type === "directory" ? "📁 " + node.name : "📄 " + node.name;

  if (node.type === "directory" && node.children) {
    const childContainer = createElement("div", style, "treeFolderChildren");
    node.children.forEach((child) => {
      childContainer.appendChild(createFileTreeItem(child, style));
    });
    item.appendChild(childContainer);
  }

  return item;
}

async function loadFileTree(): Promise<FileNode[]> {
  const response = await fetch("/api/tree");
  if (!response.ok) throw new Error("Failed to load file tree");
  return response.json();
}

// Default styles
const defaultStyle: Style = {
  mainLayout: {
    display: "flex",
    width: "100%",
    height: "100vh",
    backgroundColor: "#f5f5f5",
    gap: "1px",
  },
  treeContainer: {
    width: "250px",
    backgroundColor: "white",
    padding: "16px",
    overflowY: "auto",
    borderRight: "1px solid #e0e0e0",
    minHeight: "100%",
  },
  treeFolder: {
    padding: "4px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  treeFolderChildren: {
    paddingLeft: "20px",
  },
  treeFile: {
    padding: "4px",
    cursor: "pointer",
  },
  documentView: {
    flex: "1",
    backgroundColor: "white",
    padding: "16px",
    minHeight: "100%",
  },
  metadataPanel: {
    width: "300px",
    backgroundColor: "white",
    padding: "16px",
    overflowY: "auto",
    borderLeft: "1px solid #e0e0e0",
    minHeight: "100%",
  },
};

// Initialize UI
export async function initializeUI(style: Style = defaultStyle): Promise<void> {
  // CSS reset
  const styleElement = document.createElement("style");
  styleElement.textContent = `
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { margin: 0; }
    `;
  document.head.appendChild(styleElement);

  // Create main layout
  const main = createElement("div", style, "mainLayout");

  // Create panels
  const tree = createElement("div", style, "treeContainer");
  const docView = createElement("div", style, "documentView");
  const metadata = createElement("div", style, "metadataPanel");

  try {
    const fileTree = await loadFileTree();
    fileTree.forEach((node) => {
      tree.appendChild(createFileTreeItem(node, style));
    });
  } catch (err) {
    console.error("Failed to load file tree:", err);
    tree.textContent = "Failed to load file tree";
  }

  // Assemble layout
  main.appendChild(tree);
  main.appendChild(docView);
  main.appendChild(metadata);

  // Add to page
  document.body.appendChild(main);
}
