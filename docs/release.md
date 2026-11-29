# Releasing TMC++

A release ships four things from one tag: the npm package, the browser extension (Chrome Web Store), and the VS Code extension (VS Code Marketplace and Open VSX).

## Every release

1. Raise `version` in `package.json`, `extension/manifest.json` and `vscode/package.json` (the same number in all three), and turn "Unreleased" in `CHANGELOG.md` into that version.
2. `npm test`, then `npm run pack` (writes `release/tmcpp-extension-<version>.zip`) and `npm run build:vscode`.
3. Commit, push, then create the GitHub release, which makes the tag:

   ```sh
   gh release create v0.3.0 release/tmcpp-extension-0.3.0.zip vscode/tmcpp-0.3.0.vsix --title "v3 (0.3.0)" --notes-file <notes>
   ```

   With the workflow below in place, publishing the release publishes everywhere else. Without it, publish by hand: `npm publish` (after `npm login`), the VS Code extension from `vscode/` as below, and the zip in the Chrome Web Store dashboard.

   Never type a token on the command line: it stays in your shell history. Both tools read it from an environment variable, which you can fill from the clipboard (PowerShell shown; in bash, `VSCE_PAT=$(pbpaste) npx @vscode/vsce publish` on a Mac):

   ```powershell
   cd vscode
   $env:VSCE_PAT = Get-Clipboard; npx @vscode/vsce publish; Remove-Item Env:VSCE_PAT
   $env:OVSX_PAT = Get-Clipboard; npx ovsx publish; Remove-Item Env:OVSX_PAT
   ```

Store images and icons: `node tools/store-assets.js` (after `npm run build:ext`). The listing text is in `store/listing.md`.

## The first Chrome Web Store upload (once, by hand)

The store API can only update an item that already exists, so the first version goes through the dashboard:

1. Register as a Chrome Web Store developer at https://chrome.google.com/webstore/devconsole (a one-time fee).
2. **New item**, upload `release/tmcpp-extension-0.3.0.zip`.
3. Fill in the Store listing and Privacy practices tabs from `store/listing.md`, and submit for review.
4. Note the item's ID (the 32 letters in its URL): that is `CWS_EXTENSION_ID` below.

## Publishing from CI

Copy the workflow into `.github/workflows/`, then add the secrets in the repository's **Settings > Secrets and variables > Actions**:

| Secret | Where it comes from |
| --- | --- |
| `NPM_TOKEN` | npmjs.com > Access Tokens, a granular token that can publish `@ikeasourpatches/tmcpp`, with **Bypass two-factor authentication** ticked so CI can publish without a code |
| `VSCE_PAT` | an Azure DevOps personal access token with Marketplace > Manage, for publisher `IkeaSourPatches` |
| `OVSX_PAT` | open-vsx.org > Settings > Access Tokens |
| `CWS_EXTENSION_ID` | `nhnlifghhhlmngmkmcgmhedacocnfhkn`, the item's ID (public, from its store link) |
| `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` | a Google Cloud OAuth client with the Chrome Web Store API enabled; follow https://developer.chrome.com/docs/webstore/using-api |
| `CWS_PUBLISHER_ID` | your publisher ID from the dashboard's Account page (newer versions of the upload tool ask for it) |

The workflow is [`docs/release-workflow.yml`](release-workflow.yml). Copy it into place:

```powershell
Copy-Item docs\release-workflow.yml .github\workflows\release.yml
```

Each store rejects a version it already has, so a failed run is rerun after fixing, not by publishing the same version twice. A Chrome Web Store update still goes through review; the new version reaches users once it's approved.
