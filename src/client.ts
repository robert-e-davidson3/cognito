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

// Global state
const openFolderPaths = new Set<string>();
let selectedFilePath: string | null = null;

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

async function loadFileContent(path: string): Promise<string> {
  const response = await fetch(`/api/file/${encodeURIComponent(path)}`);
  if (!response.ok) throw new Error("Failed to load file");
  return response.text();
}

// Tree view functions
function createFileTreeItem(
  node: FileNode,
  style: Style,
  docView: HTMLElement,
): HTMLElement {
  const item = createElement(
    "div",
    style,
    node.type === "directory" ? "treeFolder" : "treeFile",
  );

  // Create label with icon
  const label = createElement("div", style, "treeLabel");
  if (node.type === "directory") {
    const isOpen = openFolderPaths.has(node.path);
    label.innerHTML = (isOpen ? "📂 " : "📁 ") + node.name;

    const childContainer = createElement("div", style, "treeFolderChildren");
    childContainer.style.display = isOpen ? "block" : "none";

    // Add click handler for folders
    label.addEventListener("click", () => {
      const isHidden = childContainer.style.display === "none";
      childContainer.style.display = isHidden ? "block" : "none";
      label.innerHTML = (isHidden ? "📂 " : "📁 ") + node.name;
      if (isHidden) {
        openFolderPaths.add(node.path);
      } else {
        openFolderPaths.delete(node.path);
      }
    });

    if (node.children) {
      node.children.forEach((child) => {
        childContainer.appendChild(createFileTreeItem(child, style, docView));
      });
    }

    item.appendChild(label);
    item.appendChild(childContainer);
  } else {
    label.innerHTML = "📄 " + node.name;
    label.dataset.path = node.path;

    // Add click handler for files
    label.addEventListener("click", async () => {
      // Update selection visual state
      document.querySelectorAll(".treeLabel").forEach((el) => {
        (el as HTMLElement).style.backgroundColor = "";
      });
      label.style.backgroundColor = "#e0e0e0";

      selectedFilePath = node.path;

      try {
        const content = await loadFileContent(node.path);
        displayFileContent(content, node.name, docView, style);
      } catch (err) {
        console.error("Failed to load file:", err);
        docView.textContent = "Failed to load file";
      }
    });

    item.appendChild(label);
  }

  return item;
}

function displayFileContent(
  content: string,
  filename: string,
  docView: HTMLElement,
  style: Style,
) {
  docView.innerHTML = "";

  if (
    filename.endsWith(".ts") ||
    filename.endsWith(".js") ||
    filename.endsWith(".json")
  ) {
    const textArea = createElement(
      "textarea",
      style,
      "textBuffer",
    ) as HTMLTextAreaElement;
    textArea.value = content;
    textArea.spellcheck = false;
    docView.appendChild(textArea);
  } else {
    // For now, treat all other files as plain text
    const textArea = createElement(
      "textarea",
      style,
      "textBuffer",
    ) as HTMLTextAreaElement;
    textArea.value = content;
    docView.appendChild(textArea);
  }
}

function setupFileTreeUpdates(
  treeContainer: HTMLElement,
  docView: HTMLElement,
  style: Style,
) {
  const eventSource = new EventSource("/api/changes");

  eventSource.onmessage = async (event) => {
    const fileTree = JSON.parse(event.data) as FileNode[];

    // Clear and rebuild tree
    treeContainer.innerHTML = "";
    fileTree.forEach((node) => {
      treeContainer.appendChild(createFileTreeItem(node, style, docView));
    });

    // Restore file selection if it exists
    if (selectedFilePath) {
      const selectedLabel = treeContainer.querySelector(
        `[data-path="${selectedFilePath}"]`,
      ) as HTMLElement;
      if (selectedLabel) {
        selectedLabel.style.backgroundColor = "#e0e0e0";
        // Reload the file content
        try {
          const content = await loadFileContent(selectedFilePath);
          displayFileContent(
            content,
            selectedFilePath.split("/").pop() || "",
            docView,
            style,
          );
        } catch (err) {
          console.error("Failed to reload file:", err);
        }
      }
    }
  };

  eventSource.onerror = (error) => {
    console.error("SSE error:", error);
    eventSource.close();
  };

  return eventSource;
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
    userSelect: "none",
    borderRadius: "4px",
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
    display: "flex",
  },
  textBuffer: {
    width: "100%",
    height: "100%",
    border: "none",
    padding: "8px",
    fontFamily: "monospace",
    resize: "none",
    backgroundColor: "transparent",
    outline: "none",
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

  // Set up live updates
  const eventSource = setupFileTreeUpdates(tree, docView, style);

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
