# Monaco editor

`monaco/vs` is a self-hosted copy of **Monaco Editor 0.52.2** (MIT).

`monaco-editor.js` is the small wrapper the app loads lazily. It:

- loads the AMD build from `monaco/vs`
- configures JS/TS IntelliSense (ES2020 + DOM lib, so `console`, `document`, etc. complete)
- defines the paper theme and JetBrains Mono font
- registers HTML snippets (`!` → HTML5 boilerplate, `html:5`, `link:css`, etc.)
- exposes `createEditor(...)` with the same API used by the Create File and Update editors

## Updating Monaco

```sh
cd /tmp
npm pack monaco-editor@0.52.2
tar -xzf monaco-editor-0.52.2.tgz
rm -rf <repo>/client/vendor/monaco/vs
cp -R package/min/vs <repo>/client/vendor/monaco/vs
cp package/LICENSE <repo>/client/vendor/monaco/LICENSE
```

Keep the version in this file and `version.txt` in sync.
