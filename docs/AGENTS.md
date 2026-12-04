# Running the agents

Agents are [Kiro CLI](https://kiro.dev/cli/) agent files in `.kiro/agents/`. Run them from the repository root so the steering files resolve. Authenticate `gh` first (`gh auth login`).

| Agent          | Purpose                                                                            | Run                                                                              |
| -------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `issue-triage` | Classify, label, find duplicates, draft replies. Nothing is posted until approved. | `kiro-cli chat --agent issue-triage`, then "Triage open issues" or "Triage #214" |
| `issue-worker` | Take one issue to a tested draft PR.                                               | `kiro-cli chat --agent issue-worker`, then "Work on #134"                        |
| `pr-reviewer`  | Review a PR. Read-only.                                                            | `kiro-cli chat --agent pr-reviewer`, then "Review PR #220"                       |

Templates the agents follow are in `.kiro/prompts/`. Context is in `AGENTS.md` and `.kiro/steering/`.

## Safety defaults

- Shell access is limited to an allow list of commands per agent. Other commands ask for approval.
- No agent closes issues or PRs, merges, or force-pushes without you approving.
- `issue-worker` can write only to source, tests, `dist/`, `action.yml`, `README.md`, `CHANGELOG.md` and `test-templates/`.
- Review every proposed label, reply and PR before it is posted.

## Changing an agent

Edit the JSON. Keep tools minimal, keep `resources` pointing at the steering files, and keep denied commands for close, merge and force-push.
