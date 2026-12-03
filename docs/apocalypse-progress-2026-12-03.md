# Apocalypse detector progress · 3 December 2026

## Accepted: two scenes on issue #2, reader page 23

The tall left scene and lower-right scene had opened as oversized selections. Both now open separately with their visible dialogue, excluding the unrelated page-bottom teaser. The two other accepted crops on this reader page remain unchanged, including their transparency. Repeat taps preserved the recovered selections.

The detector finds a continuous near-white corridor above a broad strip that can bridge otherwise independent upper cells. It only accepts a unique split with two adequately separated upper regions, one wide terminal region, near-total parent-area retention, and valid, non-flat crop contours. It falls back to the prior route when the topology is ambiguous. The synthetic contract tests both original and mirrored layouts. The code depends on image evidence and relative dimensions, not issue names, page numbers or saved tap positions.

- Source: [matte-cell detector](../js/panels-matte-cells.js)
- Public synthetic contract: `node qa27900/paper-terminal-strip-contract.cjs`
- Quality census: **265 → 267 of 389** complete frames. **122 remain:** 69 oversized, 36 clipped, 17 fragments.
- The native Reader replay covered **391 saved taps across 94 input sets / 85 scans**. All taps opened. **389 outputs matched the frozen baseline exactly** across rendered and raw PNGs and both alpha masks; only the two accepted page 23 taps changed. All four page 23 taps also matched their previously reviewed outputs. Tap counts measure opening and crop stability, not the number of complete original frames. Source art, tap coordinates, raster masks and private output images are not included.

## Source lineage

GitHub's prior branch tip was the October inset restoration. This checkpoint also includes the newer recovered November test runtime (matte-tail speech, paper-row insets, full-bleed dividers and ragged insets) that underpins the frozen replay. The two-tap delta refers to that November freeze, not a comparison to the older public October build.

## Not promoted: issue #3, reader page 21

The separate dark-gutter prototype split an oversized selection into three scenes, but at native size a faint part of the lower-right speech-balloon rim still showed in the upper-right crop. The tail was preserved. This experiment is excluded from the published detector and the completed-frame count. The next quality check is to keep the entire rim and tail with the speaker without moving neighboring artwork.

The Android branch and APK are unchanged. The native Canvas replay does not qualify browser compositing, physical Android touch or performance. Speed work and automatic frame scrolling are not part of this checkpoint.
