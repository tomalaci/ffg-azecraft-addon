# AGENTS

## Project Context

- This project is a Foundry Virtual Tabletop V13 addon module.
- Foundry V13 API docs: <https://foundryvtt.com/api/v13/>
- The module depends on and modifies the Star Wars FFG system, which is based on Genesys.
- Upstream system repository: <https://github.com/StarWarsFoundryVTT/StarWarsFFG>
- Most changes in this module target template behavior rather than adding standalone application flows.

## Working Notes

- Use local .memory folder for managing memory notes.
- Star Wars FFG system code is available at `.memory/StarWarsFFG`.
- Book material lives in the git-ignored `.book_db/` folder: the source PDFs (`pdf/`), their text
  (`text/`) and anything extracted from them (Markdown, JSON). It is copyrighted: never commit it,
  never copy it into tracked files (code, docs, tests, release notes), and never ship it in the
  module. `.ai/check` fails if any of it is tracked. Code may only use data the GMs entered in the
  world, not text from the books.
- Prefer Foundry V13-compatible APIs and hooks (context7)
- Treat Star Wars FFG system behavior as the primary integration surface.
- When making changes, inspect the relevant system templates, sheet data flow, and text enrichment/rendering behavior first.
  - Note that some templates are available locally that are slightly modified, meant to replace original ones.

## Comments

- The code is the documentation: write no comment unless it is absolutely required. If code needs explaining, rename,
  extract a function or add a test instead. No file headers, section banners, narration or JSDoc that repeats a signature.
- A comment is allowed only for what the code cannot show:
  - a constraint from outside: how Foundry, the Star Wars FFG system, the browser or other tools behave;
  - a subtle bug fix that a later reader would undo by "simplifying" it, when no test can guard it;
  - a security or ordering rule nothing else enforces (who may be trusted in a socket message, what must be saved first);
  - license and attribution notices, and directives for tools (ESLint also needs a comment in an empty `catch`).
- Keep it to a line or two saying why, not what. When you change code next to a comment, update or delete the comment.
- How features work belongs in `docs/`.

## Git Workflow

- Commit directly to `main`; no feature branches or pull requests are needed.
- After finishing and validating a change (`.ai/check`, plus a live check where relevant), commit it with a short descriptive message and push it without asking.
  Stage only the files of that change, not unrelated edits.
- Pushing to `main` does not deploy anything. The hosted server only picks up the module when the user publishes a GitHub release with a version tag (the release workflow builds `module.json`/`module.zip`). Never create releases or tags yourself.

## Checks

- Run `npm ci` once to install the dev-only lint and test tooling (`node_modules/` is git-ignored and excluded from releases).
- `.ai/check` (also `npm run check`) runs ESLint (undefined/unused names), syntax checks, manifest validation and the unit tests; it must pass before committing.
- Tests of code that talks to Foundry use `tests/foundry-stub.js` (documents, settings, hooks, and a socket to receive
  requests through).
- Hide things from players in the interface only. The group is a high-trust one: don't add protection against players
  who read data the server sent them or forge requests.
- Foundry runtime globals are declared in `eslint.config.js`; add new ones there rather than disabling rules.

## Local Testing

- `compose.yml` runs Foundry 13.351 at <http://localhost:30000> with this repo mounted as the installed module.
  Script, template and CSS changes load on a browser refresh; `module.json` changes need a container restart and relaunching the world.
- Local logins, test documents and Playwright notes are in `.memory/local-test-environment.md` (not committed).
