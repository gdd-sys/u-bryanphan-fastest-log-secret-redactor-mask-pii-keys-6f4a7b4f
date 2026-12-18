[![make.fun · u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/gdd-sys/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/gdd-sys/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

# Fastest Log Secret Redactor: Mask PII & Keys

Replaces, in the brief's order, every API key (`(sk|pk|mfk)_` + 12 or more
key characters) with `[KEY]`, then every email address with `[EMAIL]`, then
every 16-digit card sequence (four groups of four, gaps empty, `-` or
space, word boundaries on both sides) with `[CARD]` — leaving every other
byte exactly as it was. `main.ts` (plain JavaScript, Node.js 22 standard
library only) reads the one file in `/input` (or `$MAKEFUN_INPUT_DIR`) and
writes the corresponding `.out` file to `/output` (or
`$MAKEFUN_OUTPUT_DIR`).

## Why it is fast

The obvious implementation — decode UTF-8, run the brief's three
`replace(regex, …)` calls, encode UTF-8 — spends almost all of its time in
the email regex. At every position inside a run of local-part characters
the engine consumes the whole run, fails to find `@`, and backtracks one
character at a time: quadratic in the run length, on every word, path and
identifier in the log.

1. **Bytes, not decoded text.** Every character the patterns name is
   ASCII, and the input is valid UTF-8 with no BOM/NUL. Decoding as
   latin1 (one byte = one code unit) is therefore equivalent: every byte
   of a multi-byte character is ≥ 0x80, a non-word character for `\b` and
   outside every character class, exactly like the decoded character.
   This skips UTF-8 decode/encode and preserves all other bytes verbatim
   (CR LF, a missing final newline, non-ASCII text).
2. **Keys and cards keep their regexes.** V8's Irregexp scans them at
   roughly 400–850 MB/s here; a hand-written byte scanner measured slower.
3. **Emails are anchored on `@`.** Native `indexOf('@')` finds each
   candidate; the match extent is then derived directly, which is exactly
   what the regex computes:
   - the local part must end right before the `@`, so the leftmost match
     starts at the beginning of the local-character run ending there
     (clamped to the resume point after the previous match);
   - the greedy domain `[A-Za-z0-9.-]+` backtracks to the rightmost `.`
     in the domain-character run that has a domain character before it
     and at least two letters after it, and the match extends over the
     whole letter run there (so `a@b.co1` → `[EMAIL]1` and
     `a@b.com.x@y.org` → `[EMAIL][EMAIL]`).
   `@` is in neither character class, so the runs scanned for successive
   `@`s are disjoint and the pass is linear — no backtracking, ever.
   Character classes are 256-entry lookup tables over latin1 code units.
4. **Pass order is preserved** (keys → emails → cards), because an
   earlier replacement can create or destroy a later match: a key inside
   an email kills the email, and `[EMAIL]` before a digit creates the
   word boundary a card needs.

## Benchmarks

Practice log from the kit (1,821,294 bytes, 4,190 `@`s), in-process,
best of 25 runs, same machine:

| implementation | time | throughput |
| --- | ---: | ---: |
| naive: UTF-8 + three regex replaces | 104.1 ms | 17 MB/s |
| latin1 + three regex replaces | ~71 ms | 24 MB/s |
| **this entry** | **10.0 ms** | **~175 MB/s** |

Per pass (best of 25): keys 2.1 ms, emails 2.0 ms (vs 62.0 ms for the
email regex alone), cards 4.3 ms; the rest is latin1 decode/encode.
End-to-end subprocess runs are dominated by Node.js start-up on this
machine, which the grader subtracts via its null-entry control.

## Verification

- All 4 public examples (`ex1-brief`, `ex2-edges`, `ex3-blank-lines`,
  `p1-practice`) reproduce the reference outputs byte for byte (`cmp`).
- Adversarial fuzzing against the brief's three regex replaces as a slow
  reference: 326 generated cases, 2.5 MiB compared byte for byte —
  random token soup built from key prefixes, near-miss keys, emails with
  second `@`s and digit-terminated TLDs, cards with every gap mix and
  glued digits/letters, non-ASCII text (é, ü, CJK, emoji), CR LF and
  missing final newlines; plus every string of length ≤ 6 over
  `{a, @, ., 1, -, _, space}` batched into files. No mismatches.
