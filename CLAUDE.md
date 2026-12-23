# Family dashboard: rules for Claude

Public repo. Never commit house details: house.config.json, fixtures/, deploy/family_dash.yaml,
real names, addresses, entity ids from the house, tokens. Plans and status live in the private
hass-dash-ops repo, never here.

## Commands
- npm test (unit + docs checks), npm run build (600 KB max), npm run test:ui (needs npm run dev
  and a build; it needs no fixtures/, it falls back to fixtures.sample/), npm run shots
- fixtures/ comes from the private hass-dash-ops repo. Copy it in; never commit it. fixtures.sample/ is a made-up
  house and is committed. DASH_FIXTURES=sample|house forces one set, unless a request asks for one with the
  x-dash-fixtures header (npm run shots does, per page, and npm run test:ui -- --house|--sample).
- npm run shots [scale] [--house] [--workers N] [--only text] runs four at a time on fixtures.sample/ (the made-up house); --house shows
  the house, --only keeps the shots with that text in their name. Screenshots from --house show the house: save them in hass-dash-ops, never here or in a PR.
- The test:ui checks live one per file in scripts/ui/blocks/ (NN-slug.mjs, printed in name order); shared helpers are in
  scripts/ui/helpers.mjs. To change a check, read the helpers and that one block file only.
- Harness: npm run dev, flags listed in README.md > Development
- Throwaway scripts and copies go in /tmp, never in this repo.
- test:ui prints the FAIL lines and one summary line (`test:ui: <n> pass, <m> fail, <k> blocks crashed`), so
  run `npm run test:ui 2>&1 | tail -30`. For a quick loop run one block: `npm run test:ui -- --only 44`,
  several in one command (`--only 41,52`, they run side by side) or one part of a long block (`--only 51/2`). `-- --list` shows the blocks.
  A full run takes about 4 minutes (four at a time; `-- --workers N`). Reviewers read
  the PR check (job "test, build, test:ui") instead of running it.
- A block that takes over 45 s gets `export const parts = N`: start each section `if (part(n))`, then run `npm run test:ui -- --save-times`.
- Code map: src/panel.ts is the shell and the state. Each screen lives in src/screens/, one code file and one CSS file
  (<screen>.ts and <screen>.css.ts; media-arr.ts holds Sonarr and Radarr; shared.ts holds what screens share). src/styles.ts
  keeps the tokens, the shared parts and the phone and tablet rules. Read panel.ts's header and the screen pair you change.

## How work lands
- One branch per release: build/vX.Y.Z from main. One PR per release. Parts built in parallel use
  short-lived build/vX.Y.Z-<part> branches that merge into build/vX.Y.Z before the PR.
- Follow DEPLOY.md > Release checklist: version bump, CHANGELOG section (Changed / --arr line),
  README and DEPLOY for every user-visible change.
- Claude never tags or signs. Merging a PR that bumps the version tags it and builds the release
  (.github/workflows/release.yml); the PM then runs npm run release -- vX.Y.Z, which waits for the build and signs.
- Claude never deletes branches. The PM runs npm run cleanup after a merge.

## Chat with the PM
- Fewest words that keep it accurate. Lead with the point.
- Bullets, grouped under short category labels.
- Any question for the PM goes in a card: AskUserQuestion with options, never prose.
- After each fix, show the PM a screenshot of the finished result (made-up house, never --house).
- Chat only. .md files take whatever detail clarity needs.

## Standards
Read DESIGN.md and ENGINEERING.md in hass-dash-ops before you plan, build or review.
Done means ENGINEERING.md > Definition of done.

## Writing .md files
- One term per concept, used the same way in every file (Round Lead, PM call, idea, round).
- Short sentences, active voice.
- Full detail where clarity needs it: the next session has only the file.
- Steps are commands: "Run npm test", not "npm test should be run".
