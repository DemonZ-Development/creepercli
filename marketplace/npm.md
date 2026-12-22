# npm Listing

- Package: `creepercli`
- Status: `v1.1.1` live on npm; repo ready for `v1.3.0` (manual publish pending)
- Requires: Node.js 18+, CreeperCLI plugin on the Minecraft server or proxy
- Runtime dependencies: `qrcode-terminal` (`^0.12.0`)
- License: Apache-2.0

## Package Readme

`cli/README.md` ships inside the npm tarball and serves as the package overview page. Keep it aligned with the current CLI command set, `127.0.0.1:45678` SSH-tunnel security note, `demonz.org` jar update link, and plugin compatibility matrix.

## Release Checklist

1. Confirm `cli/package.json` and `cli/package-lock.json` both match the release version (`1.3.0`).
2. Confirm `cli/README.md` reflects the shipped flags (`--resume [id]`, `--ascii`, `--theme`, `--no-color`, `--no-banner`).
3. Run `npm ci`, `npm test`, and `npm pack --dry-run` inside `cli/`; verify the tarball contains `bin/creepercli.js`, `src/`, `README.md`, and `LICENSE`.
4. Tag `v1.3.0` (the publish workflow runs `npm publish`) or publish manually after checking registry auth.

## Security & Scope Note

CreeperCLI connects over unencrypted TCP bound to `127.0.0.1:45678` by default. Recommend SSH tunneling or VPN access, optional TOTP 2FA (`creepercli totp setup`), and non-root server accounts. Use it only on servers you own or administer.
