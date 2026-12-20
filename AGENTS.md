# Agent instructions

## README

Make sure to maintain the README.

With every change, check `README.md` and update it if the change affects documented setup, usage, configuration, architecture, or behavior.

## Testing in isolation

Several agents may work in separate Git worktrees at the same time. These things are shared unless you separate them:

| Shared thing | Why it collides | How to isolate it |
| --- | --- | --- |
| `~/.knowledge-graph/` | It holds the user's real maps and learner state, and the app writes to it | Set `KG_DATA_DIR` to a new temporary folder |
| Port 5173 (`dev`) and 4173 (`preview`) | Vite moves to another port when one is taken, so you could end up testing another agent's server | Pick your own port and pass `--strictPort` |
| `node_modules/` | Vite keeps its dependency cache in `node_modules/.vite` | Run `npm ci` in your worktree; don't link to another checkout's folder |
| Browser profile | Local storage and open tabs carry over between sessions | Use a separate browser session or profile |

Start an isolated server from your worktree, replacing `5191` with a port of your own:

```bash
npm ci
export KG_DATA_DIR="$(mktemp -d)"
npm run dev -- --port 5191 --strictPort
```

```powershell
npm ci
$env:KG_DATA_DIR = Join-Path $env:TEMP "kg-$([guid]::NewGuid())"
npm run dev -- --port 5191 --strictPort
```

- The built-in demo loads from your worktree's `demo/`. Edits made in the app are saved to `KG_DATA_DIR`, never to `demo/`.
- To test against a local map, copy its folder from `~/.knowledge-graph/graphs/<slug>/` into `$KG_DATA_DIR/graphs/`. Never point a test at the original.
- When you finish, stop only the server you started and delete your temporary folder.
- To benchmark zoom, open the isolated server's demo in a fresh Playwright CLI session, skip the app tour if visible, and run `playwright-cli -s=<session> run-code --filename=scripts/benchmark-camera.js` before interacting with the map.

Isolation is only needed when a change could collide. These checks don't start a server or write to the user's data, so they are safe to run directly:

```bash
npm run typecheck
npm run build
npm run validate -- ml-llm          # the demo only; without a slug it also reads the user's local maps
npx tsx scripts/<name>.test.ts      # one test file; see scripts/ for the full list
```

Keep this section current: whenever a change alters how the project is built, configured, run, or tested in isolation, update these instructions in the same change.
