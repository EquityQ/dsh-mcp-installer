# dsh-mcp-installer

Install and manage MCP servers from **Settings → dsh-mcp-installer** in DSH.
The plugin writes them into the current profile's `cordis.patch.yml`.

## Install

Check the current version on npm:

```bash
npm view dsh-mcp-installer version
```

Then add it to the profile you use. Replace `web` with your profile name:

```bash
dsh plugin --profile web add dsh-mcp-installer
```

You can also pin or track a version:

```bash
dsh plugin --profile web add dsh-mcp-installer@1.3.0
dsh plugin --profile web add dsh-mcp-installer@latest
```

Restart that profile, then open **Settings → dsh-mcp-installer**.

The `desktop` profile of DSH Desktop is managed by Desktop itself. Start Desktop
once, then run the command inside the shell Desktop provides:

```bash
dsh plugin --profile desktop add dsh-mcp-installer
```

Do not manage Desktop's profile with a separately installed `dsh` CLI.

## Installed tab

This lists the MCP servers that DSH has loaded. It includes servers from other
sources, not only the ones this plugin wrote. Each row shows its source layer,
transport, enabled state, connection state and tool count. You can filter by
name, command or URL, and click a row to see details. The top of the page shows
the target file, whether it is writable, the file fingerprint and the backup
count.

![Installed MCP servers](docs/images/mcp-installed.png)

Each row offers:

- **Test connection** — starts the server, runs a real MCP handshake, and
  reports the result: which step failed, how long it took, the server name and
  version, the tool list, and the stderr output. For installed rows, the Host
  supplies stored `env`/`headers` (including safe `!!js process.env.<VAR>`
  references) without returning secret values to the browser.
- **Enable / disable** — keeps the row and writes `disabled: true`, so you can
  turn a server off while debugging.
- **Edit / delete** — only for rows this plugin added to the profile patch.
  When editing `env` or `headers`, existing keys can be kept intact on the Host,
  promoted to `!!js process.env.<VAR>`, replaced, or removed alongside adding
  new entries. Servers from the home patch or a bundle layer must be changed
  where they are defined.

## Install new tab

![Import an MCP configuration](docs/images/mcp-import.png)

![Safety preview and quick fixes](docs/images/mcp-preview.png)

1. **Paste or load a config.** Paste text, choose a file (`.json`, `.yaml`,
   `.yml`, `.toml`, `.md`, `.markdown`, `.txt`), or enter a URL and use
   **Fetch and parse**.
2. **Review the result.** Each server is listed with its name, transport,
   command or URL, and risk level.
3. **Fix what you need.** You can rename a server, change `command`, `args` or
   `url`, and add or remove `env` and `headers` entries. Secrets are hidden by
   default. Risk is re-checked as you edit, and a blocked row cannot be selected.
4. **Remove secrets from the file.** If a value is a `${VAR}` placeholder or
   looks like a live key, use **Use an environment variable instead**. It becomes
   `!!js process.env.VAR`, so the secret never lands in the config file.
5. **Choose what happens to existing names:**
   - **Skip existing** (default) — install the rest.
   - **Overwrite profile rows** — replace rows this plugin wrote to the profile
     patch. Rows from other layers are skipped.
   - **Fail the whole batch** — write nothing if any name exists.
6. **Install.** The patch is backed up first, then written. The page then waits
   up to 15 seconds for the servers to become active, and tells you if they did
   not.

Supported input:

- `mcpServers` — Claude Desktop, Claude Code, Cursor
- `servers` — VS Code
- `context_servers` — Zed (including nested `command.path` entries)
- `[mcp_servers.<name>]` — Codex (including multiline arrays, inline tables, and triple-quoted strings)
- DSH `cordis.patch.yml` YAML arrays (preserving `!!js` expressions), plain YAML, and Markdown code blocks
- `claude mcp add` and `codex mcp add` commands

Supported transports are `stdio` and `streamable-http`. SSE is not supported.

Example:

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "."]
    }
  }
}
```

New MCP tools appear as `mcp__<serverName>__<toolName>`. Open a new session (or
restart DSH) to load them.

One batch can hold up to 50 servers. Pasted or fetched text is capped at 2 MB.

## Backups and rollback

- Every write first saves a copy next to the patch, named
  `cordis.patch.yml.bak-<timestamp>`. The very first write makes no copy,
  because there is nothing to overwrite yet.
- The newest 20 copies are kept. Older ones are deleted automatically.
- The **Backups** panel lists them and shows a semantic server diff
  (`added` / `removed` / `changed` / `unchanged`, never exposing secret values)
  before confirming a restore. A restore replaces the whole file and backs up
  the current file first, so a restore can be undone.

## Redacted export

**Export** produces a portable `mcpServers` block you can paste on another
machine. Any value that looks like a live secret is replaced with a `${VAR}`
placeholder.

## Concurrent edits

Several tools can write the same patch: Config Editor, Plugin Manager, this
plugin, or your own editor.

**Install**, **edit**, **delete**, **enable/disable**, and **restore** all
send the SHA-256 `expectHash` fingerprint of the file the page read. If the
file changed in the meantime, the write is refused and the page offers to
retry against the latest content so nothing is silently overwritten.

## Safety

- **Secrets are detected by value, not only by key name.** Values shaped like
  `sk-…`, `ghp_…`, `AKIA…`, a JWT or a bearer token are flagged. Random-looking
  high-entropy strings are flagged too. The page shows key names only, never the
  values.
- **High-risk rows need content-bound confirmation.** Each high-risk row is
  bound to its full spec SHA-256 fingerprint before install or update. Any edit
  to command, arguments, URL, env, or headers clears and invalidates prior
  confirmation.
- **Docker and podman are checked.** `--privileged`, bind-mounting the host root,
  mounting `docker.sock` or `podman.sock`, `--network host` and host PID/IPC
  namespaces are high risk. `--cap-add` is a warning.
- **Unpinned packages are reported with quick fixes.** `npx`, `uvx` and `bunx`
  without an exact version raise a supply-chain warning and offer an inline
  version pin action; plaintext non-loopback `http://` endpoints offer a
  one-click HTTPS upgrade.
- **URL import is restricted.** Loopback and private addresses are refused. The
  whole redirect chain shares a 20-second deadline. DNS is resolved again right
  before the request to reduce rebinding attacks.

## Development

```bash
npm install
npm run typecheck   # tsc --noEmit
npm test            # build, then run the test suite
npm run verify      # typecheck, secret scan, build, and test suite
```

Tests cover parsing, the safety rules, config writes and rollback, connection
probing, the Client bundle, and the 13 HTTP routes.

## License

MIT
