# Tech and build

- Language: TypeScript. Runtime: `node24` (`action.yml`). CI uses Node 24.x.
- Libraries: `@actions/core`, `@aws-sdk/client-cloudformation`, `@aws-sdk/client-s3`, `@smithy/node-http-handler`, `https-proxy-agent`, `js-yaml`, `zod`.
- Bundler: `@vercel/ncc` writes `dist/index.js`.
- Lint/format: ESLint 9 (flat config, `eslint.config.js`), Prettier, lint-staged via husky.

## Commands

```
npm ci
npm run build        # tsc type check
npm run pack         # ncc bundle into dist/
npx eslint "**/*.ts"
npx jest --coverage
npm run all          # what CI runs
```

## dist/ rule

`dist/` is committed and must match the source. After any change under `src/` or to dependencies, run `npm run build && npm run pack` and commit `dist/`. The `Package` workflow fails PRs with a stale `dist/`.

## Adding an input

1. Add it to `action.yml` with a description and default.
2. Parse and validate it in `src/validation.ts` / `src/main.ts`.
3. Pass it to the CloudFormation call in `src/deploy.ts` or `src/main.ts`.
4. Document it in the README inputs section.
5. Add unit tests for set, unset and invalid values.
6. Rebuild `dist/`.

## Dependencies

Update dependencies only in dedicated PRs. Keep `@aws-sdk/*` packages on the same version. Do not hand-edit `package-lock.json`; use `npm`.
