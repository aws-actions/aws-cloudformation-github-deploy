# PR review template

```
Verdict: approve | request changes | comment

Blockers
- file:line  what and why

Should fix
- file:line  what and why

Nits
- file:line  what

Checklist
- [ ] Scope matches the linked issue
- [ ] Tests cover new logic; thresholds hold
- [ ] dist/ rebuilt and matches src/
- [ ] action.yml and README updated for input/output changes; no breaking change
- [ ] No secrets or account identifiers; workflow permissions minimal
- [ ] package-lock.json / versions changed only in a dependency PR
- [ ] PR text is neutral and factual
```
