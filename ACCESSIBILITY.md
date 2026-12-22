# Accessibility Statement

DemonZDevelopment aims to keep CreeperCLI's terminal interface and documentation usable across different terminals, screen readers, and visual preferences.

## Supported Accessibility Features

- **Color opt-out**: Pass `--no-color` or set `NO_COLOR=1` to disable ANSI color escapes completely.
- **Plain piped output**: When stdout is not a TTY, the CLI strips colors, skips interactive prompts, and prints single-frame snapshots for `top`.
- **ASCII fallback**: Pass `--ascii` to replace box-drawing and Unicode glyphs in the banner with plain ASCII characters.
- **Keyboard-only workflow**: All one-shot commands, `repl`, tab completion, history navigation, and `top` run strictly from the keyboard.
- **Theme options**: Switch between `creeper`, `nether`, `end`, and `mono` themes with `creepercli theme <name>`.

## Known Limitations

- `top` uses continuous screen refreshes in interactive TTY sessions; pass piped output or use `stats`, `tps`, `disk`, and `players` for static screen-reader-friendly reads.
- `totp setup` renders an ASCII QR code; use the printed base32 secret key when entering 2FA into an authenticator app manually.

## Reporting Accessibility Barriers

If you encounter a barrier in the CLI, plugin messages, or documentation, email [demonzdevelopment@gmail.com](mailto:demonzdevelopment@gmail.com) or open an issue on [GitHub Issues](https://github.com/DemonZ-Development/creepercli/issues) with your OS, terminal emulator, Node.js version, and command output.
