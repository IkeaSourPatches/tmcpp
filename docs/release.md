# Releasing TMC++

A release ships four things from one tag: the npm package, the browser extension (Chrome Web Store), and the VS Code extension (VS Code Marketplace and Open VSX).

## Every release

1. Raise `version` in `package.json`, `extension/manifest.json` and `vscode/package.json` (the same number in all three), and turn "Unreleased" in `CHANGELOG.md` into that version.
2. `npm test`, then `npm run pack` (writes `release/tmcpp-extension-<version>.zip`) and `npm run build:vscode`.
3. Commit, push, then create the GitHub release, which makes the tag:

   ```sh
   gh release create v<version> release/tmcpp-extension-<version>.zip vscode/tmcpp-<version>.vsix --title "<version>" --notes-file <notes>
   ```

   The notes are that version's section of `CHANGELOG.md`. With the workflow below in place, publishing the release publishes everywhere else; npm waits until you approve the staged version on npmjs.com, and the Chrome Web Store step only works once its secrets are set (until then it fails on its own, the other stores still publish, and you upload the release's zip in the dashboard by hand). Without it, publish by hand: `npm publish` (after `npm login`), the VS Code extension from `vscode/` as below, and the zip in the Chrome Web Store dashboard.

   Never type a token on the command line: it stays in your shell history. Both tools read it from an environment variable, which you can fill from the clipboard (PowerShell shown; in bash, `VSCE_PAT=$(pbpaste) npx @vscode/vsce publish` on a Mac):

   ```powershell
   cd vscode
   $env:VSCE_PAT = Get-Clipboard; npx @vscode/vsce publish; Remove-Item Env:VSCE_PAT
   $env:OVSX_PAT = Get-Clipboard; npx ovsx publish; Remove-Item Env:OVSX_PAT
   ```

The docs site isn't part of a release: it redeploys from `main` on every push (`.github/workflows/pages.yml`).

Store images and icons: `node tools/store-assets.js` (after `npm run build:ext`). The listing text is in `store/listing.md`.

## The first Chrome Web Store upload (once, by hand)

The store API can only update an item that already exists, so the first version goes through the dashboard:

1. Register as a Chrome Web Store developer at https://chrome.google.com/webstore/devconsole (a one-time fee).
2. **New item**, upload `release/tmcpp-extension-<version>.zip`.
3. Fill in the Store listing and Privacy practices tabs from `store/listing.md`, and submit for review.
4. Note the item's ID (the 32 letters in its URL): that is `CWS_EXTENSION_ID` below.

## Publishing from CI

npm, the VS Code Marketplace and Open VSX need no secrets: all three use **Trusted Publishing**, so each trusts this repository's `release.yml` directly. Set each up once:

- **VS Code Marketplace:** marketplace.visualstudio.com/manage → publisher `IkeaSourPatches` → **Trusted Publishing** → **Create**: repository owner `IkeaSourPatches`, repository `tmcpp`, workflow `release.yml`, environment empty.
- **Open VSX:** open-vsx.org → your `IkeaSourPatches` namespace's settings → **Trusted Publishing**, with the same repository and workflow.
- **npm:** below.

For npm, once, on npmjs.com, open the package's **Settings > Trusted Publisher**, choose **GitHub Actions**, and enter owner `IkeaSourPatches`, repository `tmcpp` and workflow `release.yml`. Leave **Allow npm publish** and **Allow npm dist-tag** unticked: the workflow then *stages* each version as itself, with no token to store or renew, and the version goes live only when you approve it on npmjs.com with your two-factor code. So a release ends with that approval; until then npm users still get the previous version.

Copy the workflow into `.github/workflows/`. Only the Chrome Web Store, which has no Trusted Publishing, needs secrets: add them with `gh secret set NAME` (it asks for the value and hides it) or in the repository's **Settings > Secrets and variables > Actions**:

| Secret | Where it comes from |
| --- | --- |
| `CWS_EXTENSION_ID` | `nhnlifghhhlmngmkmcgmhedacocnfhkn`, the item's ID (public, from its store link) |
| `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` | a Google Cloud OAuth client with the Chrome Web Store API enabled; follow https://developer.chrome.com/docs/webstore/using-api |
| `CWS_PUBLISHER_ID` | your publisher ID from the dashboard's Account page (newer versions of the upload tool ask for it) |

The workflow is [`docs/release-workflow.yml`](release-workflow.yml). Copy it into place:

```powershell
Copy-Item docs\release-workflow.yml .github\workflows\release.yml
```

Each store rejects a version it already has, so a failed run is rerun after fixing, not by publishing the same version twice. A Chrome Web Store update still goes through review; the new version reaches users once it's approved.
