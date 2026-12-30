# Paused specs

Havoc Demon Hunter, Augmentation Evoker, Windwalker Monk and Subtlety Rogue, taken out of the
released addon at 0.4.0 (2026-12-30) so it ships only the Hunter and Warrior specs. They are
kept here as they were, and are not built or tested.

To bring one back: move its `specs/<name>.js` back to `../specs/`, its `*.simc` back to `..`,
and its tests back to `../test/`, add its suite to `SUITES` in `../test.js`, then rebuild and
test. The base has changed since; expect to fix a test or two.
