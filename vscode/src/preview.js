// M27: a read-only view of the linked Desmos tab. The tab already renders the graph,
// so the webview only needs a PNG, never the source, a remote script or local files.
const { randomBytes } = require("node:crypto");

function page(content) {
  const nonce = randomBytes(16).toString("base64");
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'">
<style nonce="${nonce}">
  body { margin: 0; padding: 0; height: 100vh; display: grid; place-items: center; }
  img { width: 100vw; height: 100vh; object-fit: contain; }
  p { margin: 1rem; text-align: center; }
</style>
</head><body>${content}</body></html>`;
}

function createPreview(vscode, getLink) {
  let panel, latest = 0;

  async function refresh(manual = false) {
    const link = getLink();
    if (!panel || (!manual && !panel.visible) || !link?.connected) return;
    const client = link.client, id = ++latest;
    const current = () => id === latest && link === getLink() && link.connected && client === link.client;
    try {
      const { png } = await link.request("screenshot", { width: 1200 });
      if (!current()) return;
      // Only interpolate a base64 PNG, even if the tab returned unexpected data.
      if (typeof png !== "string" || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png)) {
        throw new Error("The Desmos tab returned an invalid PNG.");
      }
      panel.webview.html = page(`<img alt="Graph in the linked Desmos tab" src="${png}">`);
    } catch (e) {
      if (!current()) return;
      panel.webview.html = page("<p>Couldn’t load the graph. Check the Desmos tab and refresh the preview.</p>");
      if (manual) vscode.window.showWarningMessage(`TMC++ preview: ${e.message}`);
    }
  }

  function show() {
    if (!getLink()?.connected) {
      vscode.window.showWarningMessage("TMC++: Link to Desmos (live) and pair your Desmos tab before opening a preview.");
      return;
    }
    if (panel) panel.reveal(undefined, true);
    else {
      panel = vscode.window.createWebviewPanel("tmcpp.previewDesmos", "Desmos · Linked tab",
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: false, localResourceRoots: [] });
      panel.onDidDispose(() => { latest++; panel = undefined; });
      panel.webview.html = page("<p>Loading the linked graph…</p>");
    }
    return refresh(true);
  }

  return { show, refresh, close: () => panel?.dispose() };
}

module.exports = { createPreview };
