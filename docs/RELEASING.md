# Releasing

Versions follow semantic versioning. Release when there is unreleased work, and check at least monthly.

## Steps

1. Confirm `master` is green (`Check` and `Package` workflows).
2. Bump the version in `package.json` (`npm version --no-git-tag-version`) and add a `CHANGELOG.md` section.
3. Run `npm run build && npm run pack` and commit `dist/` if it changed. Open a PR and merge.
4. Create the tag on `master` (`vX.Y.Z`). The existing `Create Release` workflow publishes the GitHub release.
5. After owner approval, move the `v<major>` tag to the release tag by hand.
6. Check that `uses: aws-actions/aws-cloudformation-github-deploy@v2` resolves to the new commit.

## One-time setup (owner)

- Restrict who can create `v*` tags.

## Notes

- `npm version --no-git-tag-version` updates the version fields in `package.json` and `package-lock.json`.
- Moving the major tag is a force update of a ref. It is always manual and approved.
