## Summary

Describe what changed and why.

## Component

- [ ] Java plugin (Paper / Purpur / Spigot 26.x, Velocity, BungeeCord / Waterfall)
- [ ] Node.js CLI
- [ ] Protocol / API
- [ ] Docs / wiki / marketplace / assets / community files

## Verification

- [ ] `mvn -B -f plugin/pom.xml clean verify` on JDK 25 (if plugin code changed)
- [ ] `npm ci && npm test && npm pack --dry-run` in `cli/` (if CLI code changed)
- [ ] Updated `wiki/` or `CHANGELOG.md` when user-facing behavior changed

## Checklist

- [ ] No passwords, tokens, TOTP secrets, or private server details included
- [ ] Changes stay focused on a single concern
