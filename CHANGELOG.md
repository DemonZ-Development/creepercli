# Changelog

All notable changes. Follows [Semantic Versioning](https://semver.org/).

## [1.3.0] - 2026-12-22

Codename "Respawn". Targets Minecraft 26.x (including 26.4.1), adds file
utility and player commands, dual-source plugin updates, and self-healing
resumable transfers.

### Added

- Minecraft/Paper 26.x support (`api-version: '26.1'`, compiled against
  `26.4.1.build.76-alpha`), Velocity 4.4.1, and BungeeCord `1.21-R0.4`
  descriptors. CI builds with JDK 25 and emits Java 21 bytecode; Paper 26.x
  and Velocity 4.4.1 require Java 25 at runtime.
- `sha256` / `hash`, `du`, and `diff` file commands (`fs.hash`, `fs.du`,
  `fs.diff`) with unified diff output and binary detection.
- `disk [path]` (`monitor.disk`) filesystem usage bar.
- `players` (`server.players`) lists online players with ping, world or
  server, and game mode on Paper/Spigot, BungeeCord/Waterfall, and Velocity.
- `transfers` (`xfer.active`) lists in-flight resumable transfers.
- Resumable uploads and downloads. Transfer state survives disconnects and
  session rotation for 60 idle minutes (`limits.transfer-idle-timeout-minutes`);
  `xfer.push.start` accepts a `transferId` to resume at the server-reported
  byte offset, and repeated `xfer.push.finish` calls return the recorded
  result. The CLI persists partial upload ids in
  `~/.creepercli/transfers.json` and supports `cpush --resume [id]`.
- The CLI reconnects, re-authenticates with `auth.resume` (or prompts for a
  fresh login in a terminal), and resumes the transfer after socket loss,
  session expiry, or a timed-out chunk.
- Dual-source plugin update checker querying both DemonZ and Modrinth with
  SemVer 2.0.0 comparison, loader detection, MC version filtering, and
  configurable `update.source` (`auto`, `demonz`, `modrinth`) and
  `update.channel`.

### Changed

- Transfer chunk actions skip the per-session command rate limit and audit
  log only for active transfers owned by the session so large files move at
  full speed without opening a bypass for bogus transfer ids.
- Recoverable upload errors preserve partial uploads on the server instead of
  aborting them so the next `cpush` can resume cleanly.
- `cpush` resume handshakes and `cpull` chunks retry up to the recovery limit
  across transient blips; `diff` normalizes CRLF line endings server-side;
  `disk` reports filesystem type; `theme` list aligns active rows with ANSI
  colors; diff body lines starting with `+++`/`---` keep add/remove colors.
- Bukkit `onlinePlayers()` and `maxPlayers()` marshal onto the main thread.
- CLI update checks use SemVer 2.0.0 comparison, ignore stale `has_update`
  flags, and stay silent on non-TTY stderr.
- Disconnecting a client no longer aborts its transfers; explicit logout
  and account revocation still abort them.
- Plugin metadata and descriptors report version 1.3.0 across Paper,
  Spigot, BungeeCord, Waterfall, and Velocity (`config-version: 3`).

## [1.2.0] - 2026-12-20

### Added

- Themed terminal interface with `creeper`, `nether`, `end`, and `mono`
  palettes, automatic color detection, and `--theme`, `--no-color`,
  `--color`, `--ascii`, and `--no-banner` flags.
- Branded banner and interactive welcome card with server, plugin,
  protocol, account, 2FA, sandbox, and session details.
- Context-aware tab completion for commands, flags, subcommands, and
  themes, plus "Did you mean?" suggestions for typos.
- Categorized `help` output and detailed `help <command>` usage, options,
  and examples.
- `doctor` health checks, `theme`, `banner`, `clear` / `cls`, `version`,
  and `--version` / `-v`.
- Colored `ls`, `tree`, `grep` matches, log levels, `stats` bars, and a
  framed `top` dashboard with TPS and process CPU sparklines.
- Interactive transfer progress bars with byte counts, speed, and ETA.
- CLI update checks now query the DemonZ release API with platform,
  architecture, and channel, cached for 24 hours; set
  `CREEPERCLI_NO_UPDATE_CHECK=1` to opt out.

### Changed

- `top` prints a single framed snapshot when output is not a terminal.
- Non-interactive output stays plain text with no ANSI escapes.
- Plugin metadata and descriptors report version 1.2.0 across Paper,
  Spigot, BungeeCord, Waterfall, and Velocity.

## [1.1.1] - 2026-10-05

### Fixed

- Restored the CLI launcher's Node shebang so npm-installed commands
  invoke Node correctly on Windows, macOS, and Linux.
- CI and npm release checks now install the packed CLI and run its
  generated command before publication.

## [1.1.0] - 2026-10-05

### Added

- BungeeCord/Waterfall and Velocity support.
- Authentication deadlines and bounded outbound queues.
- Expanded regression coverage for authentication, transfers,
  sync paths, plugin loading, monitoring, and filesystem operations.

### Changed

- Plugin now requires Java 21 and targets Paper/Spigot 1.21+.
- New configurations bind to `127.0.0.1` by default.
- Removing or replacing accounts revokes their live sessions.
  Password changes revoke other sessions.
- Release workflows verify builds, package versions, tests,
  and CLI package contents before publishing.

### Fixed

- Incorrect Paper/Spigot plugin entry point.
- `csync` handling of `.`, `..`, `~`, and relative paths after `cd`.
- Missing local parent directories during downloads.
- Slow partial requests bypassing the authentication deadline.
- `exit`, `quit`, and `q` leaving the REPL running.
- CLI updater querying the wrong npm package.
- Upload temporary-file collisions, checksum validation,
  unauthorized transfer aborts, and abandoned transfers.
- Authentication limiter cleanup and successful-login throttling.
- Tick-time calculations and trailing-newline handling in `tail`.
- Invalid configuration recovery now backs up the original file.

## [1.0.0] - 2026-08-01

Initial release.

### Plugin (Java)

- NDJSON TCP protocol v1 with unique request IDs and typed error codes
- bcrypt (cost 12) auth with `creepercli-users.yml`, RFC 6238 TOTP 2FA with QR setup, 15-minute IP-bound session tokens
- Per-IP login limiter (3 attempts / 5 min) and fail2ban (3 failures, 10-minute ban)
- `PathSanitizer` jail: real-path symlink defeat, traversal blocking, chroot-style absolute paths, JUnit suite
- Filesystem commands: `pwd`, `ls -la`, `cd`, `tree`, `cat`, `head`, `tail`, `wc`, `touch`, `mkdir`, `rm -r`, `cp -r`, `mv`, `info`
- Edit locking with 5-minute TTL and atomic pushes
- `grep` / `find` with depth, size, and result limits
- Chunked transfers (64 KB base64) with SHA-256 verification: `cpush` / `cpull` / `csync`
- `exec` with default-deny allowlist, main-thread scheduling, output capture, 30-second timeout
- Live console streaming via a `java.util.logging.Handler` on `Bukkit.getLogger()` with `--grep` filtering
- `stats` / `tps` / `top` monitoring
- Token-bucket command limiter (30/s per session)
- Append-only audit log with 10 MB rotation
- In-game admin commands: `/creepercli user add|remove|list`, `status`, `reload`, `update`
- Third-party plugin API: `ActionRegistry` / `ActionHandler`
- Anonymous usage metrics via [bStats](https://bstats.org/plugin/bukkit/CreeperCLI/33129) (shaded and relocated; disable in `plugins/bStats/config.yml`)

### CLI (Node.js)

- Interactive REPL with persistent history and automatic prefix stripping
- One-shot mode: `creepercli ls /plugins`
- Local `$EDITOR` workflow with temp-file hygiene and change detection
- `top` live dashboard, log follow with `--grep`
- Progress indicators and SHA-256 verification for transfers
- Session persistence in `~/.creepercli/creds` (mode 0600)
- `say` / `restart` shortcuts mapped through the allowlist

### Docs and distribution

- Published to npm as `creepercli` 1.0.0
- Wiki: getting started, CLI and console references, configuration, security, protocol, plugin API, architecture, troubleshooting
- Marketplace copy for Modrinth, SpigotMC, Hangar, CurseForge, npm, and GitHub Releases
- GitHub Actions: plugin build on release tags, npm publish on release tags
- Apache License 2.0
