# Raid Shop

Raid Shop is the real target repo used by the Security Arena demo.

It starts in a deliberately vulnerable state so the arena can:

1. scout the source tree,
2. confirm repo-specific findings with proof scripts,
3. patch the real code,
4. add regression tests, and
5. replay the same proof scripts to prove containment.

The target repo is intentionally small and deterministic so the demo stays smooth under live conditions.
