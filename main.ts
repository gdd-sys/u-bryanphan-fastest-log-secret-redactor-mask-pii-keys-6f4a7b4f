// Fastest log secret redactor.
//
// The three patterns name only ASCII characters, and the input is valid
// UTF-8 with no BOM/NUL, so working on the raw bytes decoded as latin1
// (one byte == one code unit) gives byte-identical results to decoding
// UTF-8 first: every byte of a multi-byte character is >= 0x80, hence a
// non-word character for \b and outside every character class below,
// exactly like the decoded character. This skips UTF-8 decode/encode.
//
// Pass order is part of the spec: keys, then emails on the result, then
// cards on that result (an earlier replacement can create or destroy a
// later match, e.g. "]" before a digit is a word boundary).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];

// The email pattern is the expensive one as a regex: at every position in
// a run of local-part characters the engine consumes the run, fails to
// find '@', and backtracks one character at a time (quadratic in the run
// length). Anchor on '@' instead (native indexOf) and derive the match
// extent directly, which is exactly what the regex computes:
//
// - The local part must end right before an '@' and consist of local
//   characters, so for a given '@' the leftmost match starts at the
//   beginning of the local-character run ending there (clamped to the
//   resume point after the previous match), if that run is non-empty.
// - The domain part [A-Za-z0-9.-]+ is greedy and backtracks, so it ends
//   at the rightmost '.' in the domain-character run after the '@' that
//   has at least one domain character before it and at least two letters
//   after it; the match then extends over the whole letter run there.
// - '@' is in neither character class, so the runs scanned for successive
//   '@'s are disjoint: the whole pass is linear. A failed '@' simply
//   moves on to the next one, as the regex's left-to-right scan would.
const LOCAL = new Uint8Array(256);
const DOMAIN = new Uint8Array(256);
const LETTER = new Uint8Array(256);
for (let c = 48; c <= 57; c++) LOCAL[c] = DOMAIN[c] = 1; // 0-9
for (let c = 65; c <= 90; c++) LOCAL[c] = DOMAIN[c] = LETTER[c] = 1; // A-Z
for (let c = 97; c <= 122; c++) LOCAL[c] = DOMAIN[c] = LETTER[c] = 1; // a-z
for (const ch of '._%+-') LOCAL[ch.charCodeAt(0)] = 1;
for (const ch of '.-') DOMAIN[ch.charCodeAt(0)] = 1;

function redactEmails(s) {
  const n = s.length;
  let pieces = null;
  let copied = 0; // output is s[0..copied) with replacements, via pieces
  let pos = 0; // resume point: no match may start before pos
  let from = 0; // search for '@' from here
  for (;;) {
    const a = s.indexOf('@', from);
    if (a === -1) break;
    let start = a - 1;
    while (start >= pos && LOCAL[s.charCodeAt(start)]) start--;
    start++;
    if (start === a) { from = a + 1; continue; } // empty local part
    let dEnd = a + 1;
    while (dEnd < n && DOMAIN[s.charCodeAt(dEnd)]) dEnd++;
    let end = -1;
    for (let p = dEnd - 1; p >= a + 2; p--) {
      if (s.charCodeAt(p) === 46 && // '.'
          LETTER[s.charCodeAt(p + 1)] && LETTER[s.charCodeAt(p + 2)]) {
        end = p + 3;
        while (end < n && LETTER[s.charCodeAt(end)]) end++;
        break;
      }
    }
    if (end === -1) { from = a + 1; continue; }
    if (pieces === null) pieces = [];
    pieces.push(s.slice(copied, start), '[EMAIL]');
    copied = end;
    pos = end;
    from = end;
  }
  if (pieces === null) return s;
  pieces.push(s.slice(copied));
  return pieces.join('');
}

const text = readFileSync(inDir + '/' + name, 'latin1');
const out = redactEmails(
  text.replace(/(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]'),
).replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');

writeFileSync(
  outDir + '/' + (name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out'),
  out,
  'latin1',
);
