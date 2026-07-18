# Release Scripts

## cut-release.sh
Automates the release process:
1. Bumps version in `package.json` and all `project.json` files
2. Updates `CHANGELOG.md` from conventional commits
3. Creates a `release/<version>` branch
4. Opens a PR for team review

```bash
./scripts/release/cut-release.sh --version=1.2.0
```

## publish-release.sh
After the release PR is merged to `main`:
1. Tags the commit `v<version>`
2. Triggers CI to build and sign all installers
3. Publishes GitHub Release with changelog
4. Notifies the update server to start staged rollout

```bash
./scripts/release/publish-release.sh --version=1.2.0 --rollout=10
```

The `--rollout` flag sets the initial rollout percentage (10% by default).
