# Releasing

Versions follow semantic versioning. Release when there is unreleased work, and check at least monthly.

## Steps

1. Confirm `master` is green (`Check` and `Package` workflows).
2. Run the `Release prepare` workflow (Actions tab) with the new version. A monthly schedule opens a reminder issue. The workflow opens a PR that bumps the `package.json` version and adds a `CHANGELOG.md` section from merged PRs.
3. Review the PR and edit the changelog wording. Run `npm run build && npm run pack` and commit `dist/` if it changed. Merge.
4. Create the tag on `master` (`vX.Y.Z`). The existing `Create Release` workflow publishes the GitHub release.
5. Run the `Move major tag` workflow with the version. It waits for approval from a required reviewer (the `release-approval` environment), then points `v<major>` at the release tag.
6. Check that `uses: aws-actions/aws-cloudformation-github-deploy@v2` resolves to the new commit.

## One-time setup (owner)

- Create the GitHub Environment `release-approval` with required reviewers.
- Allow Actions to create pull requests (Settings > Actions > General), or run the bump locally.
- Restrict who can create `v*` tags.

## Notes

- `Release prepare` uses `npm version --no-git-tag-version`, which updates the version fields in `package.json` and `package-lock.json`.
- Moving the major tag is a force update of a ref. It is always manual and approved.
