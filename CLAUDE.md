# Bläck Studio's community plugins (`plugins`)

The community list of plugins for Bläck Studio, public at github.com/black-community/plugins. The app reads the list (`plugins.json`) and the plugins' zips from `main`. `README.md` covers how a plugin is added and built.

## Branches

- **Work in progress goes on `develop`.** Pushing `develop` is fine: the repo has no Actions or webhooks, so it triggers nothing, though it's public and so visible.
- **Never push or merge into `main` until Magnus says so.** Whatever is on `main` is published to every app at once.
- Test a plugin locally, in the `~/black-dev` profile, before pushing.

## Conventions

- Write plain, modern English in comments, docs and commit messages: short, ordinary sentences with normal word order. Commit messages are a short summary line in sentence case, then a blank line and a few plain sentences or bullets if more is needed.
- Commit and push only when asked.
