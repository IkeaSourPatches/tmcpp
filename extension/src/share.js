// The invitation is local UI state. Only an open data channel ever reaches the document.
import { createPeer } from "../../src/collab/rtc.js";
import { createSession } from "../../src/collab/session.js";

export const shareCss = `
#tmcpp-context { display: flex; align-items: center; gap: 8px; padding-right: 10px; border-bottom: 1px solid #eee; }
#tmcpp-context #tmcpp-info { flex: 1; border-bottom: none; }
#tmcpp-share, #tmcpp-sharing button { color: #2d70b3; border: 1px solid #2d70b3; background: white; border-radius: 6px;
  padding: 4px 9px; cursor: pointer; font: 600 12px system-ui, sans-serif; white-space: nowrap; }
#tmcpp-share[aria-expanded=true] { background: #e7f1fb; }
#tmcpp-share.connected { color: #2d6e38; border-color: #388c46; background: #e5f4e4; }
#tmcpp-sharing { border-bottom: 1px solid #ddd; background: #f7faff; padding: 9px 10px; color: #444; font-size: 12px; }
#tmcpp-sharing [hidden] { display: none; }
#tmcpp-sharing .row:not([hidden]) { display: flex; align-items: center; gap: 7px; }
#tmcpp-session-status { flex: 1; color: #222; font-weight: 600; }
#tmcpp-sharing p { margin: 5px 0 0; }
#tmcpp-sharing .codes { margin-top: 7px; }
#tmcpp-sharing textarea { flex: 1; min-width: 0; font: 12px/16px ui-monospace, Consolas, monospace; padding: 5px 6px;
  border: 1px solid #b3c5d8; border-radius: 5px; resize: none; overflow: hidden; white-space: pre; }
#tmcpp-sharing .primary { background: #2d70b3; color: white; }
#tmcpp-share-error { color: #a92f2b; overflow-wrap: anywhere; }
#tmcpp-share-error:empty { display: none; }
`;

export function mountSharing(panel, src, setShared) {
  const get = (id) => panel.querySelector("#tmcpp-" + id);
  const toggle = get("share"), box = get("sharing");
  box.innerHTML = `
    <div class="row">
      <span id="tmcpp-session-status" role="status"></span>
      <button id="tmcpp-host" class="primary">Host</button>
      <button id="tmcpp-cancel">Cancel</button>
      <button id="tmcpp-leave">Leave</button>
    </div>
    <p id="tmcpp-share-help"></p>
    <div class="row codes">
      <textarea id="tmcpp-code-out" rows="1" spellcheck="false" readonly aria-label="Code to send"></textarea>
      <button id="tmcpp-copy-code">Copy</button>
    </div>
    <div class="row codes">
      <textarea id="tmcpp-code-in" rows="1" spellcheck="false" autocomplete="off" maxlength="16384"></textarea>
      <button id="tmcpp-join">Join</button>
      <button id="tmcpp-accept" class="primary">Accept</button>
    </div>
    <p id="tmcpp-share-error" role="alert"></p>`;
  const input = get("code-in"), output = get("code-out"), copy = get("copy-code");
  const status = get("session-status"), help = get("share-help"), error = get("share-error");
  let session = null, pending = null, sharing = false;
  function open(show) {
    box.hidden = !show;
    toggle.setAttribute("aria-expanded", String(show));
  }
  toggle.onclick = () => open(box.hidden);
  box.addEventListener("keydown", (e) => e.stopPropagation());
  output.onclick = () => output.select();
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(output.value); copy.textContent = "Copied"; }
    catch { output.select(); error.textContent = "Copy the selected code manually."; }
  };

  function show(message = "") {
    const hosting = session?.role === "host", offer = pending?.step === "offer";
    const idle = !pending && !session;
    const connected = hosting ? `Hosting · ${session.size} member${session.size === 1 ? "" : "s"}` : "Connected";
    toggle.textContent = sharing ? connected : "Share";
    toggle.classList.toggle("connected", sharing);
    status.textContent = message || (sharing ? connected : "Edit together");
    get("host").hidden = !!pending || (!idle && !hosting);
    get("host").textContent = hosting ? "Invite another" : "Host";
    get("join").hidden = !idle;
    get("accept").hidden = !offer;
    get("cancel").hidden = !pending;
    get("leave").hidden = !session;
    output.parentElement.hidden = !output.value;
    copy.textContent = pending?.role === "host" ? "Copy offer" : "Copy answer";
    input.parentElement.hidden = !(idle || offer);
    input.placeholder = offer ? "Paste the member’s answer" : "Paste an offer to join";
    input.setAttribute("aria-label", input.placeholder);
    help.textContent = offer ? "Send this offer privately to one person. Paste their answer below."
      : pending?.step === "answer" ? "Send this answer back to the host. Keep this tab open."
      : pending ? "Keep this tab open while the connection is prepared."
      : sharing ? "Edits compile live. Each person controls their own graph."
      : "Host with your current source, or paste an offer below. Share codes only with people you trust.";
  }
  function reset() {
    pending = null;
    input.value = output.value = error.textContent = "";
  }
  function cancel() {
    pending?.peer.close();
    reset();
    show();
  }
  function leave() {
    cancel();
    session?.end();
  }
  get("cancel").onclick = cancel;
  get("leave").onclick = leave;

  function bind(text) {
    sharing = true;
    setShared(text);
    show();
  }
  function ended(reason) {
    session = null;
    if (sharing) setShared(null);
    sharing = false;
    open(true);
    show("Session ended");
    error.textContent = reason ?? "";
  }
  const replace = () => !src.value || confirm("Replace your editor text with the host’s source and compile it live in this tab?");
  function connected(invite, channel) {
    if (pending !== invite) { invite.peer.close(); return; }
    reset();
    const { role, peer, previous } = invite;
    if (!session) {
      session = createSession({
        role, source: role === "host" ? src.value : "", onEnd: ended,
        onReady(text) {
          // The member could have edited again while the host was pasting the answer.
          if (src.value !== previous && !replace()) { session.end(); return; }
          bind(text);
        },
      });
      if (role === "host") bind(session.text);
    }
    invite.disconnect = session.connect(channel, (reason) => {
      peer.close();
      if (role === "host") {
        if (!pending) show();
        if (reason) error.textContent = reason;
      }
    });
    show(role === "member" ? "Receiving source…" : "");
  }

  async function start(role) {
    if (role === "member" && !replace()) return;
    error.textContent = "";
    const invite = { role, previous: src.value };
    try {
      const peer = createPeer({
        onOpen: (channel) => connected(invite, channel),
        onClose: () => {
          if (invite.disconnect) invite.disconnect();
          else if (pending === invite) { cancel(); error.textContent = "Connection failed. Try a fresh offer."; }
        },
      });
      pending = invite;
      invite.peer = peer;
      show("Gathering connection details…");
      const code = await (role === "host" ? peer.offer() : peer.answer(input.value.trim()));
      if (pending !== invite) return;
      invite.step = role === "host" ? "offer" : "answer";
      output.value = code;
      input.value = "";
      show(role === "host" ? "Offer ready" : "Waiting for host");
    } catch (e) {
      if (pending === invite) cancel();
      if (e.name !== "AbortError") error.textContent = e.message;
    }
  }
  get("host").onclick = () => start("host");
  get("join").onclick = () => start("member");
  get("accept").onclick = async () => {
    const invite = pending;
    error.textContent = "";
    invite.step = "connecting";
    show("Connecting…");
    try { await invite.peer.accept(input.value.trim()); }
    catch (e) {
      if (pending !== invite) return;
      invite.step = "offer";
      show("Offer ready");
      error.textContent = e.message;
    }
  };
  show();
  return leave;
}
