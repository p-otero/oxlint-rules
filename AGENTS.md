# Agent notes

## Code style

- Code must be self-explanatory: names, structure and small units convey intent
  without comments.
- Comments only for non-obvious rationale: upstream bugs, platform or protocol
  constraints, security or performance reasoning. No narrative comments, no
  section dividers, no commented-out code, and no TODOs without a linked issue.
- A ported file keeps its license header; that is the only allowed boilerplate.
- TypeScript uses erasable syntax only (Node 24 type stripping): no enums,
  namespaces or parameter properties.

## Verify

```sh
bun run verify
```

Runs the repo's own base preset plus plugin with `oxlint --deny-warnings`,
`bun fmt --check`, `tsc --noEmit`, and `bun test`.

## Release

Bump `version` in `package.json`, commit, then publish a GitHub release tagged
`v<version>`. `.github/workflows/npm.yml` checks the tag against the version,
skips a version npm already has, runs `verify`, packs, and publishes with
provenance; the `NPM_TOKEN` secret is used in that step only. To retry, run the
workflow from the release's tag.
