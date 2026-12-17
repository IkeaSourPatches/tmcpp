// M24: one invitation, one ordered, reliable data channel. The two pasted
// descriptions include every ICE candidate, so there is no signalling service.
const VERSION = "1";
const LABEL = `tmcpp:${VERSION}`;
const MAX_CODE = 16 * 1024, MAX_SDP = 64 * 1024;
const invalid = () => new Error("Invalid TMC++ collaboration code. Paste the whole code.");

// Leave SDP parsing to WebRTC, but refuse audio/video and anything other than a data connection.
function checkDescription(type, sdp) {
  if (type !== "offer" && type !== "answer") throw invalid();
  if (typeof sdp !== "string" || !/^v=0\r?\n/.test(sdp) || !/^m=application .*webrtc-datachannel/m.test(sdp)
      || /^m=(?!application )/m.test(sdp)) throw invalid();
}

export async function encodeCode({ type, sdp }) {
  checkDescription(type, sdp);
  const raw = new Blob([sdp]);
  if (raw.size > MAX_SDP) throw invalid();
  const zipped = raw.stream().pipeThrough(new CompressionStream("gzip"));
  const data = new Uint8Array(await new Response(zipped).arrayBuffer());
  if (data.length > MAX_CODE) throw invalid();
  const code = `${LABEL}:${type}:${btoa(String.fromCharCode(...data))}`;
  if (code.length > MAX_CODE) throw invalid();
  return code;
}

export async function decodeCode(text, expectedType) {
  if (typeof text !== "string" || text.length > MAX_CODE) throw invalid();
  const match = /^tmcpp:(\d+):(offer|answer):([A-Za-z0-9+/]+={0,2})$/.exec(text.replace(/\s/g, ""));
  if (!match) throw invalid();
  const [, version, type, payload] = match;
  if (version !== VERSION) throw new Error("Different TMC++ collaboration versions. Update both extensions and start again.");
  if (expectedType && type !== expectedType) throw new Error(`That is an ${type} code. Paste the ${expectedType} code.`);

  let sdp;
  try {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    // Bound inflated bytes as they arrive, before assembling the whole string.
    let size = 0;
    sdp = await new Response(stream.pipeThrough(new TransformStream({
      transform(chunk, out) {
        if ((size += chunk.byteLength) > MAX_SDP) throw invalid();
        out.enqueue(chunk);
      },
    }))).text();
  } catch { throw invalid(); }
  checkDescription(type, sdp);
  return { type, sdp };
}

/** Host: offer(), then accept(answerCode). Guest: answer(offerCode). close() cancels either side. */
export function createPeer({ onOpen, onClose }) {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
  let channel, opened = false, closed = false, phase = "new", rejectWait;
  const cancelled = () => new DOMException("Pairing cancelled", "AbortError");

  function close() {
    if (closed) return;
    closed = true;
    rejectWait?.(cancelled());
    pc.onicegatheringstatechange = null;
    channel?.close();
    pc.close();
  }
  function dropped() {
    if (closed) return;
    close();
    onClose();
  }
  pc.onconnectionstatechange = () => {
    if (["disconnected", "failed", "closed"].includes(pc.connectionState)) dropped();
  };

  function attach(ch) {
    if (closed || channel) { ch.close(); return; }
    if (ch.label !== LABEL || !ch.ordered || ch.maxRetransmits != null || ch.maxPacketLifeTime != null) {
      ch.close();
      dropped();
      return;
    }
    channel = ch;
    ch.binaryType = "arraybuffer";
    const open = () => {
      if (closed || opened || ch.readyState !== "open") return;
      opened = true;
      onOpen(ch);
    };
    ch.addEventListener("open", open);
    ch.addEventListener("error", dropped);
    ch.addEventListener("close", dropped);
    open(); // a guest's channel can already be open when datachannel fires
  }
  pc.ondatachannel = ({ channel }) => attach(channel);

  // Browsers can leave WebRTC promises pending after close(). Race each step
  // against cancellation so a late completion can't start the next step.
  async function wait(start) {
    if (closed) throw cancelled();
    const interrupted = new Promise((_, reject) => { rejectWait = reject; });
    try { return await Promise.race([start(), interrupted]); }
    finally { rejectWait = null; }
  }
  async function exchange(action, code) {
    if (closed) throw cancelled();
    const required = action === "accept" ? "offered" : "new";
    if (phase !== required) throw new Error("This invitation is already in use.");
    phase = "busy";
    if (action !== "offer") {
      try {
        const remote = await wait(() => decodeCode(code, action === "answer" ? "offer" : "answer"));
        await wait(() => pc.setRemoteDescription(remote));
      } catch (error) {
        phase = required; // allow a corrected paste
        throw error;
      }
      if (action === "accept") { phase = "done"; return; }
    }
    try {
      if (action === "offer") attach(pc.createDataChannel(LABEL, { ordered: true }));
      await wait(() => pc.setLocalDescription()); // offer, or answer to the remote offer
      if (pc.iceGatheringState !== "complete") {
        await wait(() => new Promise((resolve) => {
          pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") resolve(); };
        }));
        pc.onicegatheringstatechange = null;
      }
      const local = await wait(() => encodeCode(pc.localDescription));
      phase = action === "offer" ? "offered" : "done";
      return local;
    } catch (error) { close(); throw error; }
  }
  return { offer: () => exchange("offer"), answer: (code) => exchange("answer", code),
    accept: (code) => exchange("accept", code), close };
}
