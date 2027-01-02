# AGENTS.md

Before modifying, reviewing, or running this repository, read and follow [CLAUDE.md](./CLAUDE.md) in full.

## Commits, Changelog, and Releases

- Commit staged changes with [lgit](https://github.com/can1357/llm-git): stage with `git add` and run `uvx --from lgit-cli lgit`, which writes user-visible entries under `## [Unreleased]` in [CHANGELOG.md](./CHANGELOG.md).
- Regular PRs must only add or edit entries under `## [Unreleased]` in [CHANGELOG.md](./CHANGELOG.md); never bump `version` in `package.json` or add `## [X.Y.Z]` release sections in a feature/fix PR.
- Automated releases run via [.github/workflows/release.yml](./.github/workflows/release.yml) (`scripts/release.ts` daily at 02:00 GMT+9 and on `workflow_dispatch`), computing the semver bump from `## [Unreleased]` categories (`Breaking Changes` -> major, `Added` -> minor, otherwise -> patch), updating `CHANGELOG.md` and `package.json`, pushing tag `vX.Y.Z`, building cross-platform `ssot` binaries, and publishing the GitHub Release.
