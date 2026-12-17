// M24 shares one plain-text document. An open channel is an ordered, reliable
// stream of binary Yjs V1 updates. The host sends its snapshot first.
import * as Y from "yjs";

export const MAX_UPDATE = 64 * 1024;
const ROOT = "source";

// Reject non-text structs before decoding their payloads. In Yjs V1 the two
// high bits encode left/right origins. Keep the map-key bit in the check.
function isSourceUpdate(doc, bytes) {
  let reader;
  class SourceDecoder extends Y.UpdateDecoderV1 {
    constructor(input) { super(input); reader = input; }
    readInfo() {
      const info = super.readInfo();
      const kind = info & 0x3f;
      if (kind !== 4 && kind !== 1) throw new Error("Expected text or deleted text");
      return info;
    }
  }
  const { structs, ds } = Y.decodeUpdateV2(bytes, SourceDecoder);
  if (reader.pos !== bytes.length) return false;

  // Ordered channels deliver dependencies first (or in the same snapshot).
  // Reject gaps and unknown references before Yjs can queue them indefinitely.
  const clocks = new Map();
  const clock = (client) => clocks.get(client) ?? Y.getState(doc.store, client);
  for (const item of structs) {
    if (item.parent !== null && item.parent !== ROOT) return false;
    if (item.content instanceof Y.ContentString && item.content.str.includes("\r")) return false;
    const id = item.id, end = id.clock + item.length;
    if (!item.length || !Number.isSafeInteger(end) || id.clock !== clock(id.client)) return false;
    clocks.set(id.client, end);
  }
  for (const item of structs) {
    for (const ref of [item.origin, item.rightOrigin]) {
      if (ref && ref.clock >= (ref.client === item.id.client ? item.id.clock : clock(ref.client))) return false;
    }
  }
  for (const [client, ranges] of ds.clients) {
    if (ranges.some(({ clock: start, len }) => !len || start + len > clock(client))) return false;
  }
  return true;
}

// Undo retains deleted characters locally. Collect those tombstones in a
// temporary copy for late joiners, preserving IDs for subsequent edits.
function initialUpdate(doc) {
  const copy = new Y.Doc();
  try {
    copy.getText(ROOT);
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    return Y.encodeStateAsUpdate(copy);
  } finally { copy.destroy(); }
}

export function createSession({ role, source = "", onReady, onEnd }) {
  const host = role === "host";
  const doc = new Y.Doc(), text = doc.getText(ROOT);
  if (host && source) text.insert(0, source);
  const peers = new Map();
  let ready = host, ended = false;

  function send(channel, update) {
    if (update.length <= MAX_UPDATE) {
      try { channel.send(update); return; } catch { /* The channel closed or its buffer filled. */ }
    }
    // A skipped local update would make every subsequent edit depend on
    // missing text. Close that link after CodeMirror finishes dispatching.
    const reason = update.length > MAX_UPDATE ? "Source update exceeds 64 KiB." : "Connection lost.";
    queueMicrotask(() => peers.get(channel)?.(reason));
  }
  doc.on("update", (update, origin) => {
    for (const channel of peers.keys()) if (channel !== origin) send(channel, update);
  });

  // Attach only when open. The returned function also handles a peer
  // connection failing before the data channel reports its own close.
  function connect(channel, onDisconnect) {
    if (ended || (!host && peers.size)) throw new Error("Session cannot accept another connection.");
    function receive({ data }) {
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
      if (!(bytes instanceof Uint8Array) || bytes.length > MAX_UPDATE) return;
      try {
        if (!isSourceUpdate(doc, bytes)) return;
        Y.applyUpdate(doc, bytes, channel);
      } catch { return; } // ignore malformed messages
      if (!ready) {
        ready = true;
        onReady?.(text); // also for an empty host document
      }
    }
    const closed = () => disconnect();
    function disconnect(reason) {
      if (!peers.delete(channel)) return;
      channel.removeEventListener("message", receive);
      channel.removeEventListener("close", closed);
      channel.close();
      onDisconnect?.(reason);
      if (!host) end(reason);
    }
    peers.set(channel, disconnect);
    channel.addEventListener("message", receive);
    channel.addEventListener("close", closed);
    if (host) send(channel, initialUpdate(doc));
    return disconnect;
  }

  function end(reason) {
    if (ended) return;
    ended = true;
    for (const disconnect of peers.values()) disconnect();
    onEnd?.(reason);
    doc.destroy();
  }

  return { role, text, connect, end, get size() { return peers.size; } };
}
