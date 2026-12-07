# Issue worker checklist

- [ ] Ask restated, acceptance criteria listed
- [ ] Branch from latest master
- [ ] Failing test written first
- [ ] Smallest change that passes
- [ ] Input changes reflected in action.yml, validation/main, README, tests
- [ ] `npm run build && npm run pack` run, dist/ committed
- [ ] `npx eslint "**/*.ts"` clean
- [ ] `npx jest --coverage` passes, thresholds hold
- [ ] package-lock.json and dependency versions untouched
- [ ] Conventional Commit message
- [ ] Draft PR opened with the PR template; neutral text

Stop and ask if the issue needs a design decision or touches the public contract.
