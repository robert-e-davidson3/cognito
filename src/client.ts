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
    cursor: "pointer",
  },
  treeLabel: {
    padding: "4px",
    cursor: "pointer",
    userSelect: "none", // Prevent text selection on click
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

function setupFileTreeUpdates(treeContainer: HTMLElement, style: Style) {
  const eventSource = new EventSource("/api/changes");

  eventSource.onmessage = (event) => {
    const fileTree = JSON.parse(event.data) as FileNode[];

    // Store current folder open states by full path
    const openFolders = new Set<string>();
    treeContainer.querySelectorAll("[data-path]").forEach((elem) => {
      if (
        elem instanceof HTMLElement &&
        elem.classList.contains("treeFolderChildren") &&
        elem.style.display !== "none"
      ) {
        openFolders.add(elem.dataset.path || "");
      }
    });

    // Clear and rebuild tree
    treeContainer.innerHTML = "";
    fileTree.forEach((node) => {
      treeContainer.appendChild(createFileTreeItem(node, style, openFolders));
    });
  };

  eventSource.onerror = (error) => {
    console.error("SSE error:", error);
    eventSource.close();
  };

  return eventSource;
}

function createFileTreeItem(
  node: FileNode,
  style: Style,
  openFolders: Set<string> = new Set(),
): HTMLElement {
  const item = createElement(
    "div",
    style,
    node.type === "directory" ? "treeFolder" : "treeFile",
  );

  // Create label with icon
  const label = createElement("div", style, "treeLabel");
  if (node.type === "directory") {
    const isOpen = openFolders.has(node.path);
    label.innerHTML = (isOpen ? "📂 " : "📁 ") + node.name;

    const childContainer = createElement("div", style, "treeFolderChildren");
    childContainer.dataset.path = node.path;
    childContainer.style.display = isOpen ? "block" : "none";

    // Add click handler for folders
    label.addEventListener("click", () => {
      const isHidden = childContainer.style.display === "none";
      childContainer.style.display = isHidden ? "block" : "none";
      label.innerHTML = (isHidden ? "📂 " : "📁 ") + node.name;
    });

    if (node.children) {
      node.children.forEach((child) => {
        childContainer.appendChild(
          createFileTreeItem(child, style, openFolders),
        );
      });
    }

    item.appendChild(label);
    item.appendChild(childContainer);
  } else {
    label.innerHTML = "📄 " + node.name;
    item.appendChild(label);
  }

  return item;
}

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

  // Set up live updates for the tree
  const eventSource = setupFileTreeUpdates(tree, style);

  // Clean up on page unload
  window.addEventListener("unload", () => {
    eventSource.close();
  });

  // Assemble layout
  main.appendChild(tree);
  main.appendChild(docView);
  main.appendChild(metadata);

  // Add to page
  document.body.appendChild(main);
}
