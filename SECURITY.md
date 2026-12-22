# Security Policy

## Supported Versions

Security fixes target the current release line:

| Version | Supported |
| --- | --- |
| `1.3.x` | Yes |
| `<= 1.1.x` | No |

## Reporting a Vulnerability

Do not open a public GitHub issue for security vulnerabilities.

Send a private report to [demonzdevelopment@gmail.com](mailto:demonzdevelopment@gmail.com) or open a private advisory on the [GitHub Security tab](https://github.com/DemonZ-Development/creepercli/security/advisories).

Include:

- Affected component (Java plugin on Paper/Purpur/Spigot, Velocity, BungeeCord/Waterfall, or Node.js CLI)
- CreeperCLI version, server or proxy version, and Java or Node.js version
- Minimal reproduction steps or proof of concept
- Impact assessment and any suggested mitigation

## Response Process

- Maintainers acknowledge reports within 72 hours.
- Once confirmed, we work on a fix and coordinate a release and disclosure timeline with the reporter.
- Credit is given in the advisory unless you prefer to stay anonymous.

## Scope Notes

Key security areas include:

- `PathSanitizer` traversal, symlink, and chroot bypasses
- Authentication, bcrypt hashing, session IP binding, TOTP 2FA, login limiter, and fail2ban logic
- `exec.allowlist` validation and command dispatch isolation
- Transfer chunk ownership, idle expiry, and SHA-256 verification
- Safe handling of YAML, JSON, and user-supplied paths or regexes

The wire protocol currently has no built-in TLS. Operators should keep the default `127.0.0.1:45678` bind, connect over an SSH tunnel or VPN, enable TOTP 2FA, and run the server as a non-root user.
