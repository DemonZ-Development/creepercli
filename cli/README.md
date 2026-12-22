[![CreeperCLI](https://raw.githubusercontent.com/DemonZ-Development/creepercli/main/assets/banner.webp)](https://demonz.org)

# CreeperCLI

> Remote administration CLI for Paper/Spigot servers and BungeeCord/Waterfall or Velocity proxies.

[![npm version](https://img.shields.io/npm/v/creepercli.svg)](https://www.npmjs.com/package/creepercli)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Discord](https://img.shields.io/badge/chat-Discord-5865F2.svg)](https://discord.com/invite/zCkE44hsBR)

`creepercli` is the client half of CreeperCLI. It talks to the CreeperCLI server/proxy plugin over a TCP socket and gives you a remote shell: sandboxed filesystem access, console commands through an allowlist, live logs, verified transfers, and monitoring.

The plugin is required. Install it on the server, then create a user from the server console:

```
/creepercli user add steve <strong-password>
```

## Install

```bash
npm install -g creepercli
```

## Use

```bash
creepercli login --host <server-ip> --port 45678
```

Login verifies your password (and a TOTP code if the account has 2FA), stores the session in `~/.creepercli/creds`, and drops you into the interactive shell:

```text
Authenticated as admin. Session valid for 15 minutes.
Entering interactive REPL shell (type "help" for commands, "exit" or "q" to quit)...

admin@server:/ ❯ stats
Uptime        1d 4h 12m
CPU load      0.15   process 1.0%
Memory heap   494.1M / 680.0M (max 8.0G)  ███████░░░ 73%
Disk (root)   40.3G / 192.7G (usable 152.4G)  ██░░░░░░░░ 21%
Java          25.0.3 · 2 cores

admin@server:/ ❯ tps
TPS: 1m 20.0 | 5m 20.0 | 15m 20.0  [████████████████████] tick 50ms  • Smooth

admin@server:/ ❯ q
```

One-shot mode works for scripts: `creepercli ls /plugins`, `creepercli exec list`, `creepercli cpush ./config.yml /config.yml`.

## Commands

| Command | What it does |
|---|---|
| `login [--host H] [--port P]` | Authenticate and enter the REPL |
| `logout` / `whoami` | End the session / show session info |
| `passwd` | Change password, invalidate other sessions |
| `totp setup` / `totp disable` | Turn 2FA on / off |
| `stats` / `tps` / `disk` | CPU, RAM, disk, Java / ticks per second / filesystem usage bar |
| `players` | Online players with ping, world or backend server, game mode |
| `top` | Live dashboard (press `q` to quit) |
| `log [--grep regex]` | Stream the server console live |
| `doctor` | Check connectivity, session, and server health |
| `exec <command>` | Run an allowlisted console command |
| `say <message>` / `restart` | Shorthand for `exec say ...` / `exec restart` |
| `ls`, `cd`, `cat`, `edit`, `grep`, `find`, `tree`, `cp`, `mv`, `rm`, `head`, `tail`, `wc` | Sandboxed filesystem access |
| `sha256` / `hash`, `du`, `diff` | Checksums, disk usage, and unified diffs on the server |
| `cpush <local> <remote>` | Upload with SHA-256 verification, resumes after disconnects |
| `cpull <remote> <local>` | Download with SHA-256 verification, retries dropped chunks |
| `csync <remote> <local>` | Two-way directory sync |
| `transfers` | List in-flight resumable transfers |
| `theme [name]`, `banner`, `clear`, `version`, `help [command]` | Interface and help |

## Terminal experience

- Four color themes: `creeper` (default), `nether`, `end`, and `mono`. Switch with `theme <name>` or `--theme <name>`; the choice is saved.
- `--ascii` / `CREEPERCLI_ASCII=1` for ASCII-only glyphs, `--no-banner` to hide the banner, and `--no-color` or `NO_COLOR=1` to disable ANSI colors.
- Colors turn off automatically when output is piped or `TERM=dumb`; one-shot output stays script-friendly.
- Tab completion covers commands, flags, subcommands, and theme names; typos get a "Did you mean?" hint.
- Interactive progress bars show transfer percentage, speed, and ETA; `top` draws sparklines for TPS and process CPU. Dropped connections and expired sessions do not lose an upload: the CLI reconnects and resumes from the server's byte offset.
- `creepercli --version` prints the CLI and protocol version. Update checks ask the DemonZ release API (set `CREEPERCLI_NO_UPDATE_CHECK=1` to skip).

## Security

- The server-side sandbox blocks `..`, symlink, and absolute-path escapes.
- Passwords are bcrypt-hashed (cost 12). Sessions expire after 15 idle minutes and bind to your IP.
- Only allowlisted console commands run (`list`, `say *`, `whitelist *`, `restart` by default).
- The plugin binds `127.0.0.1` by default. Connect through an SSH tunnel, VPN, or private network; do not expose the plaintext port directly to the internet.

The full threat model lives in the docs: [demonz-development.github.io/creepercli](https://demonz-development.github.io/creepercli/).

## Links

- Latest jars and updates: [demonz.org](https://demonz.org)
- GitHub: [DemonZ-Development/creepercli](https://github.com/DemonZ-Development/creepercli)
- Modrinth: [modrinth.com/project/creepercli](https://modrinth.com/project/creepercli)
- Discord: [discord.com/invite/zCkE44hsBR](https://discord.com/invite/zCkE44hsBR)

## License

Apache License 2.0. See [LICENSE](LICENSE).

---

## Sponsored By

[![Nexeu Hosting](https://whodoesntloveavatars.s3.fra.databucket.eu/assets/promo.png)](https://nexeu.zip)

Server hosting for this project is sponsored by [Nexeu Hosting](https://nexeu.zip).
