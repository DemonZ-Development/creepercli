[CENTER][URL=https://demonz.org][IMG]https://raw.githubusercontent.com/DemonZ-Development/creepercli/main/assets/banner.webp[/IMG][/URL]

[SIZE=6][B]CreeperCLI[/B][/SIZE]
Remote administration plugin and Node.js CLI for Minecraft servers and proxies over TCP.[/CENTER]

Manage files, configs, console commands, transfers, and metrics over TCP without a web panel.

[B]It is:[/B]
[LIST]
[*][B]fast[/B] - lightweight NDJSON RPC over TCP with no web dashboard or database.
[*][B]sandboxed[/B] - jails file paths to the server root and blocks traversal or symlink escapes.
[*][B]resumable[/B] - SHA-256 verified uploads and downloads recover after dropped connections.
[*][B]multi-platform[/B] - one jar for Paper/Purpur/Spigot 26.x (Java 25+), Velocity 4.4.1 (Java 25+) and 3.5.1 (Java 21+), and BungeeCord/Waterfall (Java 21+).
[*][B]scriptable[/B] - one-shot commands, piped plain text, or an interactive REPL with themes and completion.
[*][B]open source[/B] - Apache License 2.0 on GitHub.
[/LIST]

[B]Also Included[/B]
[LIST]
[*][B]Files & monitoring[/B] - [ICODE]ls[/ICODE], [ICODE]edit[/ICODE] (5-min lock), [ICODE]sha256[/ICODE], [ICODE]diff[/ICODE], [ICODE]du[/ICODE], [ICODE]stats[/ICODE], [ICODE]disk[/ICODE], [ICODE]tps[/ICODE], [ICODE]players[/ICODE], [ICODE]top[/ICODE], [ICODE]doctor[/ICODE], and [ICODE]log --grep[/ICODE].
[*][B]Allowlisted console[/B] - [ICODE]exec[/ICODE] permits only [ICODE]list[/ICODE], [ICODE]whitelist *[/ICODE], [ICODE]say *[/ICODE], and [ICODE]restart[/ICODE] by default, stripping duplicate log lines and color codes.
[*][B]Security & defaults[/B] - binds [ICODE]127.0.0.1:45678[/ICODE] (no TLS yet; use SSH/VPN), bcrypt cost 12, 15-min IP-bound sessions, fail2ban, and audit logging. TOTP 2FA stays off until enabled. Update checks query DemonZ and Modrinth. bStats (33129) can be disabled in [ICODE]plugins/bStats/config.yml[/ICODE].
[/LIST]

[B]Quick Start[/B]
[LIST=1]
[*]Put [ICODE]CreeperCLI-1.3.0.jar[/ICODE] in [ICODE]plugins/[/ICODE] and restart.
[*]Create a login: [ICODE]/creepercli user add <name> <password>[/ICODE].
[*]Install the CLI (Node.js 18+): [ICODE]npm install -g creepercli[/ICODE].
[*]Tunnel port [ICODE]45678[/ICODE] over SSH/VPN, then run [ICODE]creepercli login --host 127.0.0.1 --port 45678[/ICODE].
[/LIST]

[B]Useful Links[/B]
For the latest jars and quick updates, head to [URL=https://demonz.org]demonz.org[/URL].
Docs, commands, config, and Waterfall notes: [URL=https://demonz-development.github.io/creepercli/]Wiki[/URL]
Support: [URL=https://discord.com/invite/zCkE44hsBR]Discord[/URL] | Bugs: [URL=https://github.com/DemonZ-Development/creepercli/issues]GitHub Issues[/URL]

Use CreeperCLI only on servers you own or administer.

[HR][/HR]
[B]Sponsored By[/B]
[URL=https://nexeu.zip][IMG]https://whodoesntloveavatars.s3.fra.databucket.eu/assets/promo.png[/IMG][/URL]
Server hosting for this project is sponsored by [URL=https://nexeu.zip]Nexeu Hosting[/URL].
