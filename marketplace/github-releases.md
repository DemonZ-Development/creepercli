# GitHub Releases

- URL: https://github.com/DemonZ-Development/creepercli/releases
- Trigger: tag `v*` (builds the shaded plugin jar and publishes the CLI to npm)

## Release Notes Template (v1.3.0)

```markdown
[![CreeperCLI](https://raw.githubusercontent.com/DemonZ-Development/creepercli/main/assets/banner.webp)](https://demonz.org)

## CreeperCLI v1.3.0

Codename "Respawn". Targets Minecraft 26.x (including 26.4.1), adds file utility and player inspection commands, ships a dual-source update checker, resumes dropped transfers automatically, and deduplicates proxy `exec` output.

### Highlights

- Minecraft/Paper 26.x (`api-version: '26.1'`), Purpur 26.x, Velocity 4.4.1 and 3.5.1, and BungeeCord/Waterfall compatibility from one shaded jar.
- New commands: `sha256` (`hash`), `du`, `diff`, `disk`, `players`, and `transfers`.
- Resumable `cpush` and `cpull` transfers with persistent upload IDs (`~/.creepercli/transfers.json`, `cpush --resume [id]`, 60-minute idle TTL).
- Dual-source plugin update checker querying DemonZ and Modrinth with SemVer 2.0.0 comparison, loader detection, and channel filtering.
- Clean `exec` output across Paper, Velocity, and BungeeCord/Waterfall with UTF-8 log tail reads, duplicate line removal, and `§`/ANSI stripping.

### Assets & Compatibility

- `CreeperCLI-1.3.0.jar`: built with JDK 25, emits Java 21 bytecode (`maven.compiler.release=21`).
  - Paper / Purpur / Spigot 26.x: Java 25+
  - Velocity 4.4.1: Java 25+
  - Velocity 3.5.1, BungeeCord, Waterfall 1.21: Java 21+
- CLI tarball / npm package: `creepercli@1.3.0` (Node.js 18+, one runtime dependency: `qrcode-terminal`).

### Install

1. Replace `plugins/CreeperCLI-1.3.0.jar` and restart.
2. Update the CLI: `npm install -g creepercli@1.3.0`.
3. Waterfall users running `exec glist`: fetch `cmd_list` for your build from PaperMC Fill v3 if `modules/` is empty (see [Troubleshooting](https://demonz-development.github.io/creepercli/troubleshooting/)).

### Useful Links

- Latest jars and updates: [demonz.org](https://demonz.org)
- Documentation: [Wiki](https://demonz-development.github.io/creepercli/)
- Support: [Discord](https://discord.com/invite/zCkE44hsBR)
- Bug reports: [GitHub Issues](https://github.com/DemonZ-Development/creepercli/issues)

### Security Note

The plugin binds `127.0.0.1:45678` by default with no built-in TLS yet. Connect over an SSH tunnel or VPN, enable TOTP 2FA with `creepercli totp setup`, and run the server as a non-root user. See the [Security Wiki](https://demonz-development.github.io/creepercli/security/).

CreeperCLI grants privileged remote access to your Minecraft server; use it only on servers you own or administer.

---

## Sponsored By

[![Nexeu Hosting](https://whodoesntloveavatars.s3.fra.databucket.eu/assets/promo.png)](https://nexeu.zip)

Server hosting for this project is sponsored by [Nexeu Hosting](https://nexeu.zip).
```

## Release Checklist

- [ ] Verify `CHANGELOG.md`, `plugin/pom.xml`, `cli/package.json`, `plugin.yml`, `bungee.yml`, and `velocity-plugin.json` all report `1.3.0`.
- [ ] Run `mvn -B -f plugin/pom.xml clean verify` on JDK 25 and `npm test` + `npm pack --dry-run` in `cli/`.
- [ ] Push tag `v1.3.0` and confirm `CreeperCLI-1.3.0.jar` attaches to the GitHub Release and `creepercli@1.3.0` publishes to npm.
- [ ] Sync release metadata and copy on `demonz.org`, Modrinth, Hangar, CurseForge, and SpigotMC.
