# Release

Full steps: `docs/RELEASING.md`.

- Semantic versioning. Patch: fixes and dependency updates. Minor: new optional inputs/outputs. Major: breaking changes.
- Version lives in `package.json`. Notes live in `CHANGELOG.md` (Keep a Changelog style, section per version, issue/PR numbers in parentheses).
- Steps: confirm `master` is green; update `CHANGELOG.md`; bump version; rebuild `dist/`; merge; push tag `vX.Y.Z` (triggers `release.yml`); move the major tag (`v2`) to the new release after manual approval.
- The major tag move is always a manual, approved step. Never move or delete a tag without owner approval.
- Cadence: monthly check (`release-prepare.yml` schedule), release on demand when there is unreleased work.
- Agents may draft changelog entries and release PRs. They do not tag, publish or move tags.
