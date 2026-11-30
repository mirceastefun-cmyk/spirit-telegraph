# Kiro build journal

A running log of how Kiro was used to build Spirit Telegraph, kept for the Kiroween 2026 write-up.
Add an entry whenever Kiro does something worth remembering, good or bad. Screenshots go in `docs/screenshots/`.

| Date | Kiro surface | Feature | What happened | Evidence |
|------|--------------|---------|---------------|----------|
| 2026-11-17 | IDE | Steering | Added project steering docs (product, tech, structure, accessibility, design), drafted with help from Claude and reviewed by me. | `.kiro/steering/` |
| 2026-11-29 | IDE, custom agent (`property-hunter`) | signal-core hardening | The `property-hunter` agent wrote new fast-check properties for the decoders, composer and encoders and found 7 bugs (one existing property, P2, was flaky because of one of them). Fixes: presses under a minimum press time are ignored (tremor/bounce); Morse gap thresholds are learned from intra-letter, letter and word gap clusters (geometric means); the Tap word gap is learned from a word-pause mean; the composer's 10,000-character limit covers spaces; `YesNoDecoder.feed` resolves an unticked old window; encoders accept ASCII only before case folding; a repeated `down` is ignored. requirements.md and design.md were updated; P2 and the Tap P3 jitter seeds that failed (1250508417, -356502085, -1689827979) now pass, and the Morse and Tap property tests passed 20 runs in a row. | `src/core/**/*.property.test.ts`, `.kiro/specs/signal-core/` |
| 2026-11-30 | IDE | Specs | Task 1.1 found the dev dependencies and the jsdom test environment already in place and verified, and lint and tests passed with no failures to fix. | `speak-app` task 1.1 |
| 2026-11-30 | IDE | Specs | Task 1.2 added the Playwright config, a PowerShell-safe e2e server script and ESLint coverage of tests/ and config files, and lint and tests passed with no failures to fix. | `speak-app` task 1.2 |

## Highlights for the write-up
- **Spec-driven vs. vibe coding:**
- **What property-based testing caught:**
- **Hooks that saved time:**
- **Custom agents:**
- **MCP (Playwright, Context7):**
- **IDE vs. CLI:**
