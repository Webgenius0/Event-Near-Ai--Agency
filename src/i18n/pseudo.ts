/**
 * Pseudo-localisation: accents every letter, adds ~30% length and brackets each string, keeping ICU
 * placeholders (`{name}`) intact. Untranslated (hard-coded) text stands out, and clipping shows early.
 */
const MAP: Record<string, string> = {
  a: 'á', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'í', j: 'ĵ', k: 'ķ', l: 'ĺ', m: 'ɱ',
  n: 'ñ', o: 'ó', p: 'þ', q: 'ǫ', r: 'ŕ', s: 'š', t: 'ţ', u: 'ú', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'Á', B: 'Ɓ', C: 'Ç', D: 'Ð', E: 'É', F: 'Ƒ', G: 'Ĝ', H: 'Ĥ', I: 'Í', J: 'Ĵ', K: 'Ķ', L: 'Ĺ', M: 'Ṁ',
  N: 'Ñ', O: 'Ó', P: 'Þ', Q: 'Ǫ', R: 'Ŕ', S: 'Š', T: 'Ţ', U: 'Ú', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž',
};

export function pseudoString(input: string): string {
  let out = '';
  let depth = 0;
  let letters = 0;
  for (const ch of input) {
    if (ch === '{') depth++;
    if (depth === 0) {
      out += MAP[ch] ?? ch;
      if (/[A-Za-z]/.test(ch)) letters++;
    } else {
      out += ch;
    }
    if (ch === '}') depth = Math.max(0, depth - 1);
  }
  return `[${out}${'~'.repeat(Math.ceil(letters * 0.3))}]`;
}

export type Messages = { [key: string]: string | Messages };

export function pseudoMessages(messages: Messages): Messages {
  const out: Messages = {};
  for (const [key, value] of Object.entries(messages)) out[key] = typeof value === 'string' ? pseudoString(value) : pseudoMessages(value);
  return out;
}
