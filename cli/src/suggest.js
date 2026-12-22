'use strict';

function levenshtein(a, b) {
  const left = String(a == null ? '' : a);
  const right = String(b == null ? '' : b);
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;
  let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function closestMatch(input, candidates, maxDistance = 2) {
  const value = String(input == null ? '' : input).trim().toLowerCase();
  if (!value || !Array.isArray(candidates) || !candidates.length) return null;
  const limit = Math.max(maxDistance, Math.floor(value.length / 3) + 1);
  let best = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const name = String(candidate);
    const lower = name.toLowerCase();
    if (lower === value) continue;
    if (lower.startsWith(value) && value.length >= 2) {
      const score = lower.length - value.length;
      if (score < bestDistance) {
        bestDistance = score;
        best = name;
      }
      continue;
    }
    const distance = levenshtein(value, lower);
    if (distance <= limit && distance < bestDistance) {
      bestDistance = distance;
      best = name;
    }
  }
  return best;
}

module.exports = { levenshtein, closestMatch };
