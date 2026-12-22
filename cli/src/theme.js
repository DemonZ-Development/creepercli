'use strict';

const THEMES = {
  creeper: {
    label: 'Creeper',
    description: 'Classic creeper green with sky-blue accents',
    rgb: {
      primary: [74, 222, 128],
      accent: [56, 189, 248],
      highlight: [250, 204, 21],
      muted: [139, 148, 158],
      error: [248, 113, 113],
      warn: [251, 191, 36],
      success: [74, 222, 128],
      info: [56, 189, 248],
      path: [250, 204, 21],
      dir: [96, 165, 250],
      file: [226, 232, 240],
      match: [244, 114, 182],
    },
    basic: {
      primary: 92,
      accent: 96,
      highlight: 93,
      muted: 90,
      error: 91,
      warn: 93,
      success: 92,
      info: 96,
      path: 93,
      dir: 94,
      file: 37,
      match: 95,
    },
  },
  nether: {
    label: 'Nether',
    description: 'Blaze orange with crimson accents',
    rgb: {
      primary: [249, 115, 22],
      accent: [244, 63, 94],
      highlight: [253, 224, 71],
      muted: [168, 162, 158],
      error: [239, 68, 68],
      warn: [250, 204, 21],
      success: [74, 222, 128],
      info: [251, 146, 60],
      path: [253, 224, 71],
      dir: [251, 113, 133],
      file: [254, 243, 199],
      match: [244, 63, 94],
    },
    basic: {
      primary: 33,
      accent: 91,
      highlight: 93,
      muted: 90,
      error: 91,
      warn: 93,
      success: 92,
      info: 33,
      path: 93,
      dir: 91,
      file: 37,
      match: 91,
    },
  },
  end: {
    label: 'End',
    description: 'Void violet with cyan highlights',
    rgb: {
      primary: [167, 139, 250],
      accent: [34, 211, 238],
      highlight: [240, 171, 252],
      muted: [148, 163, 184],
      error: [251, 113, 133],
      warn: [251, 191, 36],
      success: [52, 211, 153],
      info: [34, 211, 238],
      path: [196, 181, 253],
      dir: [129, 140, 248],
      file: [237, 233, 254],
      match: [244, 114, 182],
    },
    basic: {
      primary: 95,
      accent: 96,
      highlight: 95,
      muted: 90,
      error: 91,
      warn: 93,
      success: 92,
      info: 96,
      path: 95,
      dir: 94,
      file: 37,
      match: 95,
    },
  },
  mono: {
    label: 'Mono',
    description: 'Plain text with no color',
    rgb: null,
    basic: null,
  },
};

const GLYPHS = {
  prompt: ['❯', '>'],
  check: ['✔', '+'],
  cross: ['✖', 'x'],
  warn: ['▲', '!'],
  info: ['ℹ', 'i'],
  dot: ['·', '-'],
  bullet: ['•', '*'],
  arrow: ['→', '->'],
  up: ['↑', '^'],
  down: ['↓', 'v'],
  barFull: ['█', '#'],
  barEmpty: ['░', '-'],
  rule: ['─', '-'],
  spark: ['▁▂▃▄▅▆▇█', '_.-=+*#@'],
};

const state = {
  theme: 'creeper',
  baseLevel: 0,
  level: 0,
  ascii: false,
};

function isTruthyEnv(value) {
  return value != null && /^(1|true|yes|on)$/i.test(String(value).trim());
}

function themeNames() {
  return Object.keys(THEMES);
}

function normalizeThemeName(name) {
  return String(name == null ? '' : name).trim().toLowerCase();
}

function hasTheme(name) {
  return Object.prototype.hasOwnProperty.call(THEMES, normalizeThemeName(name));
}

function themeInfo(name) {
  const key = normalizeThemeName(name);
  if (!hasTheme(key)) return null;
  return { name: key, ...THEMES[key] };
}

function detectColorLevel({ env = process.env, stream = process.stdout } = {}) {
  const forced = env.FORCE_COLOR;
  if (forced !== undefined) {
    if (forced === '0' || forced === 'false') return 0;
    if (forced === '1' || forced === 'true') return 1;
    return 3;
  }
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return 0;
  if (env.TERM === 'dumb') return 0;
  if (!stream || !stream.isTTY) return 0;
  const colorterm = String(env.COLORTERM || '').toLowerCase();
  const term = String(env.TERM || '').toLowerCase();
  if (colorterm === 'truecolor' || colorterm === '24bit') return 3;
  if (env.WT_SESSION) return 3;
  if (term.includes('truecolor') || term.includes('direct')) return 3;
  const program = String(env.TERM_PROGRAM || '').toLowerCase();
  if (program === 'iterm.app' || program === 'wezterm' || program === 'vscode' || program === 'ghostty') return 3;
  if (term.includes('256color') || colorterm !== '') return 2;
  return 1;
}

function rgbTo256(rgb) {
  const [r, g, b] = rgb;
  const levels = [0, 95, 135, 175, 215, 255];
  const toCube = (value) => (value < 48 ? 0 : value < 115 ? 1 : Math.round((value - 35) / 40));
  const cr = toCube(r);
  const cg = toCube(g);
  const cb = toCube(b);
  const cube = [levels[cr], levels[cg], levels[cb]];
  const avg = (r + g + b) / 3;
  const grayIndex = Math.max(0, Math.min(23, Math.round((avg - 8) / 10)));
  const gray = 8 + grayIndex * 10;
  const distance = (a, c) => (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2 + (a[2] - c[2]) ** 2;
  if (distance([r, g, b], [gray, gray, gray]) < distance([r, g, b], cube)) {
    return 232 + grayIndex;
  }
  return 16 + 36 * cr + 6 * cg + cb;
}

function configure(options = {}) {
  const env = options.env || process.env;
  const requested = normalizeThemeName(options.theme || env.CREEPERCLI_THEME || 'creeper');
  const themeName = hasTheme(requested) ? requested : 'creeper';
  let level;
  if (options.color === true) level = 3;
  else if (options.color === false) level = 0;
  else level = detectColorLevel({ env, stream: options.stream === undefined ? process.stdout : options.stream });
  const ascii = options.ascii === undefined ? isTruthyEnv(env.CREEPERCLI_ASCII) : Boolean(options.ascii);
  state.theme = themeName;
  state.baseLevel = level;
  state.level = themeName === 'mono' ? 0 : level;
  state.ascii = ascii;
  return { theme: state.theme, level: state.level, ascii: state.ascii };
}

function setTheme(name) {
  const key = normalizeThemeName(name);
  if (!hasTheme(key)) return false;
  state.theme = key;
  state.level = key === 'mono' ? 0 : state.baseLevel;
  return true;
}

function activeTheme() {
  return state.theme;
}

function isColor() {
  return state.level > 0 && state.theme !== 'mono';
}

function isAscii() {
  return state.ascii;
}

function paint(role, text) {
  const value = String(text == null ? '' : text);
  if (!isColor()) return value;
  const palette = THEMES[state.theme];
  if (!palette) return value;
  if (state.level >= 3 && palette.rgb && palette.rgb[role]) {
    const [r, g, b] = palette.rgb[role];
    return `\x1b[38;2;${r};${g};${b}m${value}\x1b[39m`;
  }
  if (state.level >= 2 && palette.rgb && palette.rgb[role]) {
    return `\x1b[38;5;${rgbTo256(palette.rgb[role])}m${value}\x1b[39m`;
  }
  const code = palette.basic && (palette.basic[role] || palette.basic.file);
  if (!code) return value;
  return `\x1b[${code}m${value}\x1b[39m`;
}

function attribute(code, close, text) {
  const value = String(text == null ? '' : text);
  if (!isColor()) return value;
  return `\x1b[${code}m${value}\x1b[${close}m`;
}

function bold(text) {
  return attribute(1, 22, text);
}

function dim(text) {
  return attribute(2, 22, text);
}

function underline(text) {
  return attribute(4, 24, text);
}

function inverse(text) {
  return attribute(7, 27, text);
}

function icon(name) {
  const glyph = GLYPHS[name];
  if (!glyph) return '?';
  return state.ascii ? glyph[1] : glyph[0];
}

function ratioRole(ratio) {
  if (ratio >= 0.85) return 'error';
  if (ratio >= 0.65) return 'warn';
  return 'success';
}

function bar(ratio, width = 10, options = {}) {
  const safeWidth = Math.max(1, Math.floor(width));
  const numeric = Number(ratio);
  const clamped = Number.isFinite(numeric) ? Math.min(1, Math.max(0, numeric)) : 0;
  const filled = Math.round(clamped * safeWidth);
  const role = options.role || ratioRole(clamped);
  return paint(role, icon('barFull').repeat(filled)) + dim(icon('barEmpty').repeat(safeWidth - filled));
}

function sparkline(values, options = {}) {
  if (!Array.isArray(values) || values.length === 0) return '';
  const min = Number.isFinite(options.min) ? options.min : 0;
  const max = Number.isFinite(options.max) && options.max > min ? options.max : min + 20;
  const width = Number.isFinite(options.width) && options.width > 0 ? Math.floor(options.width) : 32;
  const glyphs = icon('spark');
  const samples = values.slice(-width);
  const span = max - min;
  const rendered = samples.map((value) => {
    const numeric = Number.isFinite(value) ? value : min;
    const position = Math.round(((numeric - min) / span) * (glyphs.length - 1));
    const index = Math.max(0, Math.min(glyphs.length - 1, position));
    return glyphs[index];
  }).join('');
  return options.role ? paint(options.role, rendered) : rendered;
}

function rule(width = 60) {
  return icon('rule').repeat(Math.max(1, Math.floor(width)));
}

module.exports = {
  THEMES,
  themeNames,
  hasTheme,
  themeInfo,
  detectColorLevel,
  configure,
  setTheme,
  activeTheme,
  isColor,
  isAscii,
  paint,
  bold,
  dim,
  underline,
  inverse,
  icon,
  ratioRole,
  bar,
  sparkline,
  rule,
};
