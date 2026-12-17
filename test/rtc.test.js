import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { setImmediate } from "node:timers/promises";
import { createPeer, encodeCode, decodeCode } from "../src/collab/rtc.js";

const sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
const candidate = "a=candidate:1 1 udp 1 192.0.2.1 1234 typ host\r\n";

test("rtc: pasted codes survive whitespace and reject version and role mismatches", async () => {
  const description = { type: "offer", sdp: sdp + candidate };
  const code = await encodeCode(description);
  assert.deepEqual(await decodeCode("  " + code.slice(0, 20) + "\n" + code.slice(20), "offer"), description);
  await assert.rejects(decodeCode(code.replace("tmcpp:1:", "tmcpp:2:"), "offer"), /versions/);
  await assert.rejects(decodeCode(code, "answer"), /Paste the answer/);
  await assert.rejects(encodeCode({ type: "rollback", sdp }), /Invalid/);
});

test("rtc: reject corrupt, oversized and non-data codes, including oversized compressed content", async () => {
  const packed = (data) => "tmcpp:1:offer:" + gzipSync(data).toString("base64");
  for (const code of [null, "", "not a code", "tmcpp:1:offer:AAAA", "x".repeat(20000), packed("junk"),
    packed(sdp + "m=audio 9 RTP/AVP 0\r\n"), packed(sdp + candidate.repeat(2000))]) {
    await assert.rejects(decodeCode(code, "offer"), /Invalid/);
  }
});

function channel(label, readyState = "connecting") {
  return Object.assign(new EventTarget(), {
    label, readyState, ordered: true, maxRetransmits: null, maxPacketLifeTime: null,
    close() { this.readyState = "closed"; this.dispatchEvent(new Event("close")); },
  });
}

// Deterministic events, with no ICE traffic in the unit tests.
function mockPeers(t) {
  const before = globalThis.RTCPeerConnection;
  t.after(() => {
    if (before) globalThis.RTCPeerConnection = before;
    else delete globalThis.RTCPeerConnection;
  });
  let pc;
  globalThis.RTCPeerConnection = class {
    constructor(config) { pc = this; this.config = config; }
    createDataChannel(label, opts) { return this.ch = Object.assign(channel(label), opts); }
    setRemoteDescription(description) { this.remote = description; }
    setLocalDescription() {
      this.localDescription = { type: this.remote ? "answer" : "offer", sdp };
      this.iceGatheringState = "gathering";
      if (this.remote) this.complete(); // guests finish before setLocalDescription resolves
    }
    complete() {
      this.localDescription.sdp += candidate;
      this.iceGatheringState = "complete";
      this.onicegatheringstatechange?.();
    }
    state(next) { this.connectionState = next; this.onconnectionstatechange?.(); }
    close() { this.state("closed"); }
  };
  return () => {
    const events = [];
    const peer = createPeer({ onOpen: (ch) => events.push(ch), onClose: () => events.push("closed") });
    return { peer, pc, events };
  };
}

test("rtc: one complete exchange, a corrected paste, and one open callback per side", async (t) => {
  const create = mockPeers(t);
  const host = create(), guest = create();
  assert.deepEqual(host.pc.config.iceServers, [{ urls: "stun:stun.l.google.com:19302" }]);
  const pending = host.peer.offer();
  await setImmediate();
  assert.equal(typeof host.pc.onicegatheringstatechange, "function");
  await assert.rejects(host.peer.offer(), /already in use/);
  host.pc.complete();
  const offer = await pending;
  await assert.rejects(guest.peer.answer("bad paste"), /Invalid/);
  const answer = await guest.peer.answer(offer);
  assert.deepEqual(guest.pc.remote, { type: "offer", sdp: sdp + candidate });
  await assert.rejects(host.peer.accept(offer), /Paste the answer/);
  await host.peer.accept(answer);
  assert.deepEqual(host.pc.remote, { type: "answer", sdp: sdp + candidate });
  await assert.rejects(host.peer.accept(answer), /already in use/);
  await assert.rejects(guest.peer.answer(offer), /already in use/);

  const sent = host.pc.ch, received = channel(sent.label, "open");
  assert.deepEqual(host.events, []);
  sent.readyState = "open";
  sent.dispatchEvent(new Event("open"));
  guest.pc.ondatachannel({ channel: received });
  for (const [side, ch] of [[host, sent], [guest, received]]) {
    ch.dispatchEvent(new Event("open"));
    assert.equal(ch.binaryType, "arraybuffer");
    assert.deepEqual(side.events, [ch]);
  }
  host.peer.close();
  host.peer.close();
  assert.deepEqual(host.events, [sent]);
  guest.pc.state("disconnected");
  received.close();
  assert.deepEqual(guest.events, [received, "closed"]);
});

test("rtc: deliberate close cancels ICE and a pending browser operation without callbacks", async (t) => {
  const create = mockPeers(t);
  for (const stalled of [false, true]) {
    const { pc, peer, events } = create();
    if (stalled) pc.setLocalDescription = () => new Promise(() => {});
    const pending = peer.offer();
    await setImmediate();
    peer.close();
    await assert.rejects(pending, { name: "AbortError" });
    await assert.rejects(peer.offer(), { name: "AbortError" });
    if (!stalled) pc.complete();
    pc.ch.dispatchEvent(new Event("open"));
    assert.deepEqual(events, []);
  }
});

test("rtc: a dropped or unreliable channel closes the peer once", async (t) => {
  const create = mockPeers(t);
  for (const overrides of [{ ordered: false }, { maxRetransmits: 1 }, { maxPacketLifeTime: 500 }, {}]) {
    const { pc, peer, events } = create();
    await peer.answer(await encodeCode({ type: "offer", sdp }));
    const ch = Object.assign(channel("tmcpp:1"), overrides);
    pc.ondatachannel({ channel: ch });
    if (!Object.keys(overrides).length) ch.close();
    assert.equal(pc.connectionState, "closed");
    pc.state("failed");
    assert.deepEqual(events, ["closed"]);
  }
});
