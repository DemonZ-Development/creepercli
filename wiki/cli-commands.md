# CLI commands, complete reference

Install the CLI with `npm install -g creepercli`.

```
creepercli <command> [args...] [--host HOST] [--port PORT]   # one-shot mode
creepercli [repl]                                            # interactive shell (default)
```

One-shot mode runs a single command and exits. Running `creepercli` or `creepercli login` enters the interactive REPL.

## Global flags

Available on every invocation, anywhere in the argument list:

| Flag | Meaning | Default |
|---|---|---|
| `--host <ip>` | Server address | saved server IP |
| `--port <port>` | Server port | `45678` (or saved port) |
| `--editor <cmd>` | Editor program for `edit`, args allowed | `$EDITOR` or `vi` |
| `--refresh <ms>` | Refresh interval for `top` | 2000 |
| `--theme <name>` | Color theme: `creeper`, `nether`, `end`, `mono` | saved theme or `creeper` |
| `--no-color` / `--color` | Disable / force ANSI colors (also `NO_COLOR`, `FORCE_COLOR`) | auto-detect |
| `--ascii` | ASCII-only glyphs (also `CREEPERCLI_ASCII=1`) | off |
| `--no-banner` | Hide the startup banner | off |
| `--yes`, `-y` | Auto-confirm `csync` prompts | off |
| `--version`, `-v` | Print version and protocol and exit | — |
| `--help`, `-h` | Show usage and exit | — |

A successful `login` saves `--host` and `--port` to `~/.creepercli/config.json`, so you type them once. `theme <name>` saves the chosen palette there too. Set `CREEPERCLI_THEME` to a theme name to override the saved theme, and `CREEPERCLI_NO_UPDATE_CHECK=1` to skip the DemonZ update check.

## Authentication

### `login [--host H] [--port P]`
Authenticates, stores the session token in `~/.creepercli/creds`, and enters the REPL. Prompts for username and hidden password; prompts for the 6-digit code when the account has 2FA.

```text
Authenticated as admin. Session valid for 15 minutes.
Entering interactive REPL shell (type "help" for commands, "exit" or "q" to quit)...

admin@89.106.64.70:/ ❯
```

### `logout`
Invalidates the token on the server and deletes local credentials.

### `whoami`
Shows the session: username, IP, cwd, expiry, 2FA status.

### `passwd`
Changes your password (current + new, prompted). Other sessions for this user are invalidated.

### `totp setup` / `totp disable`
Turns 2FA on or off. `setup` prints a secret and `otpauth://` URL valid for 10 minutes; `disable` asks for your password and a valid code.

### `ping`
Connectivity check: prints `pong` with server time and plugin version.

## Filesystem (sandboxed)

All paths are relative to the sandbox root, the server root directory by default. Absolute paths start at the jail root; `~` expands to it. `..` and symlinks that escape are rejected (`E_PATH_ESCAPE`). Your cwd persists per session token on the server.

| Command | Flags | Description |
|---|---|---|
| `pwd` | — | Print working directory |
| `ls [path]` | `-l`, `-a` | List a directory |
| `cd <path>` | — | Change directory (`cd ~` / `cd /` go to the jail root) |
| `tree [path]` | `--depth N` / `-d N` | Directory tree, default depth 3 |
| `cat <path>` | — | Print a file |
| `head <path>` / `tail <path>` | `-n N` | First / last N lines, default 10 |
| `wc <path>` | — | Lines / words / chars / bytes |
| `touch <path>` | — | Create an empty file |
| `mkdir <path>` | `-p` | Create a directory, parents with `-p` |
| `rm <path>` | `-r` | Remove a file or tree |
| `cp <src> <dst>` | `-r` | Copy a file or directory |
| `mv <src> <dst>` | — | Move or rename |
| `info <path>` | — | Type, permissions, size, mtime |
| `sha256 <path>` / `hash <path>` | — | SHA-256 checksum and size of a file |
| `du [path]` | — | Total bytes, file count, and directory count for a tree (single files allowed) |
| `diff <a> <b>` | — | Unified diff of two files with added/removed counts and binary detection |
| `edit <path>` | — | Pull, edit in `$EDITOR`, push back under an exclusive lock |

## Search

```
creepercli grep [options] <pattern> [path]
```

Case-sensitive recursive search. Flags: `-i`, `-r`, `-n`, `--max-depth N`, `--max-results N`.

```
creepercli find [path] [--glob <pattern>] [--max-depth N]
```

## Console commands (allowlisted)

| Command | Description |
|---|---|
| `exec <minecraft command...>` | Run an allowlisted console command |
| `say <message...>` | Shorthand for `exec say <message...>` |
| `restart [reason...]` | Shorthand for `exec restart` |

Only commands matching `exec.allowlist` in `config.yml` run; everything else gets `E_ALLOWLIST_DENIED`.

### `players`

Lists online players with ping, current world (Paper/Spigot) or backend server (BungeeCord/Waterfall, Velocity), and game mode where the platform exposes it. The header shows the online count and configured slot limit.

## Monitoring

| Command | Description |
|---|---|
| `stats` | CPU load, process CPU, memory heap, disk, Java version, with usage bars |
| `tps` | 1m / 5m / 15m TPS with health bar, tick time, and grade |
| `disk [path]` | Filesystem total, used, usable space with a usage bar for the store holding `path` |
| `log [--grep <regex>]` | Stream the server console live, Ctrl+C to stop; levels and matches are colorized |
| `top [--refresh <ms>]` | Framed dashboard with TPS and CPU sparklines, `q` to quit; single snapshot when piped |
| `doctor` | Connectivity, protocol, plugin version, session, stats, and TPS checks |

## File transfers

| Command | Description |
|---|---|
| `cpush [--force] [--resume [id]] <local-file> <remote-path>` | Upload with SHA-256 verification; `--force` overwrites; saves partial upload ids and resumes after disconnect |
| `cpull <remote-path> <local-file>` | Download with SHA-256 verification; retries timed-out chunks |
| `csync <remote-dir> <local-dir>` | Two-way sync by size and mtime; `-y` / `--yes` skips prompts |
| `transfers` | List in-flight transfers held by the server, with byte progress and transfer id |

Interactive terminals show a progress bar with byte counts, speed, and ETA. Piped output stays plain.

Transfers survive session expiry, token rotation, and socket loss. If a chunk request drops or times out, the CLI reconnects, calls `auth.resume` with the stored session token (or asks you to log in again inside a terminal), and continues from the byte offset the server reports. Logging out or revoking the account aborts that user's transfers.

## Interface

| Command | Description |
|---|---|
| `help [command]` | Categorized command list, or detailed usage, options, and examples |
| `theme [name]` | List themes or switch between `creeper`, `nether`, `end`, and `mono` |
| `banner` | Print the CreeperCLI banner |
| `clear` / `cls` | Clear the terminal screen |
| `version` | Print CLI and protocol version |
| `exit` / `quit` / `q` | Leave the REPL |

## REPL

```text
admin@89.106.64.70:/ ❯ ls /
plugins/  logs/  ...
admin@89.106.64.70:/ ❯ q
```

- Prompts show `user@host:cwd ❯`; the glyph turns red when the previous command failed.
- Themes color prompts, menus, output, and errors. Unknown commands and themes get a "Did you mean?" suggestion.
- Tab completion covers commands, flags, subcommands (`totp`, `help`), and theme names.
- The banner and welcome card (account, 2FA, server, plugin version, sandbox, session expiry) appear only on interactive terminals.
- Full line editing and history persist in `~/.creepercli/history`.
- Accidental `creepercli` prefixes inside the REPL are stripped (`creepercli top` runs `top`).
- Colors and box-drawing glyphs fall back to plain ASCII when `--ascii` is used; piped output never contains ANSI escapes.
- `q`, `quit`, or `exit` leaves cleanly.
