import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { createSession, MAX_UPDATE } from "../src/collab/session.js";

// Deliver in order, but only on flush(), so local edits really are concurrent.
function network() {
  const queue = [];
  function pair() {
    const a = new EventTarget(), b = new EventTarget();
    let closed = false;
    for (const [from, to] of [[a, b], [b, a]]) {
      from.send = (bytes) => {
        const data = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes;
        queue.push(() => to.dispatchEvent(new MessageEvent("message", { data })));
      };
      from.close = () => {
        if (closed) return;
        closed = true;
        queue.push(() => to.dispatchEvent(new Event("close")));
      };
    }
    return [a, b];
  }
  function add(host, member) {
    const [a, b] = pair();
    member.connect(b);
    host.connect(a);
    return b;
  }
  function flush() {
    let n = 0;
    while (queue.length) {
      assert.ok(++n < 100, "updates must not echo forever");
      queue.shift()();
    }
    return n;
  }
  return { add, flush };
}

test("members start with only the host source, even when it is empty", () => {
  for (const source of ["", "a = 1\ny = x"]) {
    const { add, flush } = network();
    const host = createSession({ role: "host", source });
    const seen = [];
    const member = createSession({ role: "member", source: "private", onReady: (text) => seen.push(text.toString()) });
    add(host, member);
    assert.deepEqual(seen, []);
    assert.equal(flush(), 1);
    assert.deepEqual(seen, [source]);
    assert.equal(host.text.toString(), source);
    host.end();
    flush();
  }
});

test("host relays concurrent same-line edits to both members without echoing to the sender", () => {
  const { add, flush } = network();
  const host = createSession({ role: "host", source: "y = x" });
  const a = createSession({ role: "member" }), b = createSession({ role: "member" });
  add(host, a);
  add(host, b);
  flush();
  host.text.insert(4, "2");
  a.text.insert(5, "+1");
  b.text.insert(5, "-3");
  assert.equal(flush(), 6);
  const expected = host.text.toString();
  assert.match(expected, /^y = 2x(\+1-3|-3\+1)$/);
  assert.equal(a.text.toString(), expected);
  assert.equal(b.text.toString(), expected);
  a.text.delete(4, 1);
  b.text.insert(0, "a = 3\n");
  flush();
  for (const peer of [host, a, b]) assert.equal(peer.text.toString(), "a = 3\n" + expected.replace("2", ""));
  host.end();
  flush();
});

test("late join after deletions keeps text positions for further edits", () => {
  const { add, flush } = network();
  const host = createSession({ role: "host", source: "y = 2x" });
  const undo = new Y.UndoManager(host.text);
  host.text.delete(4, 1);
  const member = createSession({ role: "member" });
  add(host, member);
  flush();
  assert.equal(member.text.toString(), "y = x");
  undo.undo();
  flush();
  assert.equal(member.text.toString(), "y = 2x");
  host.end();
  flush();
});

test("one member can leave and the others keep editing until the host leaves", () => {
  const { add, flush } = network();
  const ended = [];
  const host = createSession({ role: "host", source: "a" });
  const a = createSession({ role: "member", onEnd: () => ended.push("a") });
  const b = createSession({ role: "member", onEnd: () => ended.push("b") });
  add(host, a);
  add(host, b);
  flush();
  a.end();
  flush();
  assert.deepEqual(ended, ["a"]);
  assert.equal(host.size, 1);
  b.text.insert(1, " = 1");
  flush();
  assert.equal(host.text.toString(), "a = 1");
  host.end();
  flush();
  assert.deepEqual(ended, ["a", "b"]);
  assert.equal(b.text.toString(), "a = 1");
});

test("ignore oversized, malformed and non-source data without relaying it or poisoning the next edit", () => {
  const { add, flush } = network();
  const host = createSession({ role: "host", source: "y = x" });
  const member = createSession({ role: "member" });
  const channel = add(host, member);
  add(host, createSession({ role: "member" }));
  flush();
  const update = (write) => {
    const doc = new Y.Doc();
    write(doc);
    return Y.encodeStateAsUpdate(doc);
  };
  const valid = update((d) => d.getText("source").insert(0, "extra"));
  // A deletion of text we never received must not be queued for a later update.
  const missing = new Y.Doc();
  const other = missing.getText("source");
  other.insert(0, "absent");
  const known = Y.encodeStateVector(missing);
  other.delete(0, 1);
  const bad = [
    Y.encodeStateAsUpdate(missing, known),
    "plain text", { op: "push" }, new Uint8Array([1, 255]), valid.slice(0, -1),
    new Uint8Array([...valid, 42]),
    update((d) => d.getText("source").insert(0, "a".repeat(MAX_UPDATE))),
    update((d) => d.getText("other").insert(0, "no")),
    update((d) => d.getMap("source").set("graph", { slider: 1 })),
    update((d) => d.getText("source").insertEmbed(0, { value: 1 })),
    update((d) => d.getText("source").insert(0, "a", { bold: true })),
  ];
  for (const data of bad) channel.send(data);
  assert.equal(flush(), bad.length);
  assert.deepEqual([...host.text.doc.share.keys()], ["source"]);
  assert.equal(host.text.toString(), "y = x");
  assert.equal(host.text.doc.store.pendingDs, null);
  member.text.insert(5, "+1");
  assert.equal(flush(), 2);
  assert.equal(host.text.toString(), "y = x+1");
  host.end();
  flush();
});

test("an oversized snapshot ends just the new connection and keeps the member's previous editor unbound", async () => {
  const { add, flush } = network();
  const host = createSession({ role: "host", source: "a".repeat(MAX_UPDATE / 2) });
  const first = createSession({ role: "member" });
  add(host, first);
  flush();
  host.text.insert(0, "b".repeat(MAX_UPDATE / 2));
  flush();
  let ended = false;
  const late = createSession({ role: "member", onReady: () => assert.fail("no initial document"), onEnd: () => { ended = true; } });
  add(host, late);
  await Promise.resolve();
  flush();
  assert.ok(ended);
  assert.equal(host.size, 1);
  first.text.insert(0, "c");
  flush();
  assert.equal(host.text.toString(), first.text.toString());
  host.end();
  flush();
});
