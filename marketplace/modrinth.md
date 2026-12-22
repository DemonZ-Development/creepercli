[![CreeperCLI](https://raw.githubusercontent.com/DemonZ-Development/creepercli/main/assets/banner.webp)](https://demonz.org)
# CreeperCLI

CreeperCLI is a remote administration plugin and Node.js CLI for Minecraft servers and proxies. Run the plugin on your server, install the CLI on your computer, and manage files, console commands, transfers, and live metrics over TCP without a web panel.

It is:

* **fast** - runs lightweight NDJSON RPC over TCP with no web dashboard or database required.
* **sandboxed** - jails every file path inside the server root and blocks `..` and symlink escapes (`E_PATH_ESCAPE`).
* **built for recovery** - verifies uploads and downloads with SHA-256 and resumes dropped transfers automatically.
* **multi-platform** - ships one shaded jar for Paper, Purpur, and Spigot 26.x (Java 25+), Velocity 4.4.1 (Java 25+) and 3.5.1 (Java 21+), and BungeeCord or Waterfall (Java 21+).
* **scriptable** - works as one-shot shell commands, piped plain text, or an interactive REPL with themes and tab completion.
* **free and open source** - released under the Apache License 2.0 with full source on GitHub.

### Also Included

* **File tools and editor lock** - browse, search, hash, measure, diff, and open remote files in your local `$EDITOR` under a 5-minute lock.
* **Monitoring and players** - inspect `stats`, `disk`, `tps`, `players` (ping, world or server, game mode), `top` sparklines, `doctor`, and filtered `log --grep` streams.
* **Allowlisted console** - `exec` runs only patterns in `exec.allowlist` (`list`, `whitelist *`, `say *`, `restart` by default) and strips duplicate log lines and `§` color codes.
* **Security defaults** - binds `127.0.0.1:45678` (no built-in TLS yet; tunnel over SSH or VPN), hashes passwords with bcrypt cost 12, enforces IP-bound 15-minute sessions, throttles logins with fail2ban, and writes an append-only audit log.
* **Optional toggles and metrics** - TOTP 2FA stays off per account until you run `creepercli totp setup`. Plugin update checks query DemonZ and Modrinth (`update.source: auto`, `update.channel: stable`). Anonymous bStats metrics (ID `33129`) ship enabled; disable them in `plugins/bStats/config.yml`.
* **Auto-migrating config** - `plugins/CreeperCLI/config.yml` (`config-version: 3`) adds new defaults on upgrade without wiping your settings.

For full command tables, error codes, and configuration keys, see the [CLI Commands Wiki](https://demonz-development.github.io/creepercli/cli-commands/), [Console Commands Wiki](https://demonz-development.github.io/creepercli/console-commands/), and [Configuration Wiki](https://demonz-development.github.io/creepercli/configuration/).

### Quick Start
1. Drop `CreeperCLI-1.3.0.jar` into `plugins/` (Java 25+ for Paper 26.x and Velocity 4.4.1; Java 21+ for BungeeCord, Waterfall, and Velocity 3.5.1) and restart.
2. Create an account from the server console: `/creepercli user add <name> <password>`.
3. Install the CLI on your computer (Node.js 18+, one runtime dependency: `qrcode-terminal`): `npm install -g creepercli`.
4. Tunnel port `45678` over SSH or a VPN, run `creepercli login --host 127.0.0.1 --port 45678`, and edit `plugins/CreeperCLI/config.yml` before running `/creepercli reload`.

### Useful Links
For the latest jars and quick updates, head to [demonz.org](https://demonz.org).

Full setup guides, security notes, protocol specs, and troubleshooting steps live on the [wiki](https://demonz-development.github.io/creepercli/). Check [Troubleshooting](https://demonz-development.github.io/creepercli/troubleshooting/) for Waterfall `cmd_list` module setup.

Support is available on [Discord](https://discord.com/invite/zCkE44hsBR). If a setting is unclear or you need setup help, ask there first.

If you find a bug, [open an issue on GitHub](https://github.com/DemonZ-Development/creepercli/issues).

CreeperCLI grants privileged remote access to your Minecraft server; use it only on servers you own or administer.

---

## Sponsored By

[![Nexeu Hosting](https://whodoesntloveavatars.s3.fra.databucket.eu/assets/promo.png)](https://nexeu.zip)

Server hosting for this project is sponsored by [Nexeu Hosting](https://nexeu.zip).
