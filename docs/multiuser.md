# Edit together in the Desmos panel

Open the TMC++ panel on a disposable Desmos calculator in each browser. Use **Share** next to the graph information. Everyone needs a build of the extension that supports the same collaboration protocol.

## Connect

1. **Host** opens the source to share and clicks **Host**. Wait for **Copy offer**. Send the entire code privately to one member.
2. **Member** pastes the offer in **Share** and clicks **Join**. Confirm replacing any existing editor text. To keep a separate copy, use **⋯ → Save as .tmcpp** before joining.
3. **Member** clicks **Copy answer** and sends that code back to the host.
4. **Host** pastes the answer and clicks **Accept**. When the member sees **Connected**, their editor contains the host’s current source.
5. For each additional member, the host clicks **Invite another** and repeats the exchange with a new offer. Cancelling an invitation leaves existing connections alone.

Waiting for the network details can take a while. Keep both tabs open. You can close **Share** and continue editing once connected.

## What changes together

Yjs merges edits to the source, including simultaneous edits on one line. Each panel runs **Live** locally while connected and restores its previous Live setting afterwards. Fixing a compile error in the shared text updates each graph on the next successful compile.

Sliders, clicks, tickers and the viewport belong to each calculator. The host relays source edits only. Imported library files stay local, so everyone needs the same libraries. Opening a file or using **From graph** replaces the shared editor text for everyone.

Click **Leave** to disconnect. A member leaving has no effect on the other editors. If the host leaves or your connection to the host drops, the panel shows **Session ended**. Your editor keeps the last text received. Joining again requires a fresh exchange. Switching graphs leaves the session before loading another graph’s saved source.

## Connection limits

Each pair of codes sets up one direct WebRTC data channel to the host. Codes contain network details and temporary connection credentials. Share them only with the intended person. The browser uses Google’s STUN service to gather network addresses. There is no signalling server or TURN relay. Some networks prevent a direct connection.

The initial Yjs document and each individual update must each fit in 64 KiB. A large paste or a document with a long edit history can exceed this limit. Save the source locally and start a fresh session with a smaller document if needed.
