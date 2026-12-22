'use strict';

const { paint, dim, bar, icon } = require('./theme');
const { humanSize, formatSpeed, formatEta } = require('./formatters');

class Progress {
  constructor(options = {}) {
    this.label = options.label || 'transfer';
    this.total = Number.isFinite(options.total) ? options.total : 0;
    this.stream = options.stream || process.stdout;
    this.direction = options.direction === 'down' ? 'down' : 'up';
    this.startedAt = Date.now();
    this.startOffset = Number.isFinite(options.startOffset) && options.startOffset > 0 ? options.startOffset : 0;
    this.lastRenderAt = 0;
    this.rendered = false;
    this.active = Boolean(this.stream && this.stream.isTTY);
  }

  rebase(offset) {
    this.startedAt = Date.now();
    this.startOffset = Number.isFinite(offset) && offset > 0 ? offset : 0;
    this.lastRenderAt = 0;
  }

  update(transferred) {
    if (!this.active || !this.total) return;
    const now = Date.now();
    const done = transferred >= this.total;
    if (!done && now - this.lastRenderAt < 80) return;
    this.lastRenderAt = now;
    const ratio = Math.max(0, Math.min(1, transferred / this.total));
    const elapsed = Math.max(0.001, (now - this.startedAt) / 1000);
    const sessionBytes = Math.max(0, transferred - this.startOffset);
    const speed = sessionBytes / elapsed;
    const eta = speed > 0 ? Math.max(0, (this.total - transferred) / speed) : null;
    const arrow = paint('accent', icon(this.direction === 'down' ? 'down' : 'up'));
    const meter = bar(ratio, 20, { role: done ? 'success' : 'accent' });
    const percent = paint(done ? 'success' : 'primary', `${String(Math.round(ratio * 100)).padStart(3)}%`);
    const size = dim(`${humanSize(transferred)} / ${humanSize(this.total)}`);
    const line = `${arrow} ${paint('file', this.label)} [${meter}] ${percent} ${size} ${paint('accent', formatSpeed(speed))} ${dim(`ETA ${formatEta(eta)}`)}`;
    this.stream.write(`\r\x1b[2K${line}`);
    this.rendered = true;
  }

  finish() {
    if (this.rendered) {
      this.stream.write('\r\x1b[2K');
      this.rendered = false;
    }
  }
}

module.exports = { Progress };
