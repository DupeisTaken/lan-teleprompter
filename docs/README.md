# LAN Teleprompter Studio documentation

Choose the audience and task below. Maintained documentation describes the
current implemented application; proposals and unimplemented ideas stay in
GitHub issues until reviewed and delivered.

| Audience                                  | Start here                                     | Contents                                                                    |
| ----------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------- |
| Speakers and LAN operators                | [User and operator guides](guides/README.md)   | LAN setup, Studio controls, fullscreen display, shortcuts, troubleshooting  |
| Developers investigating current behavior | [Technical reference](reference/README.md)     | Architecture, deterministic sync, WebSocket/REST contracts, pace & storage  |
| Contributors and coding agents            | [Contributor guidance](contributing/README.md) | Working principles, local verification, CI gates, PRs, and issue guidelines |

## Common tasks

| Task                                        | Guide                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| Connect phones, tablets, or displays on LAN | [LAN setup and usage](guides/lan-setup.md)                                           |
| Look up Display keyboard shortcuts          | [Fullscreen Display shortcuts](guides/lan-setup.md#fullscreen-display-display)       |
| Inspect WebSocket or REST message schemas   | [Architecture and protocol](reference/architecture.md#websocket-protocol-ws)         |
| Start a contributor or agent session        | [First-pass route](contributing/README.md#first-pass-for-a-new-contributor-or-agent) |
| Run required local checks before pushing    | [Required checks](contributing/verification.md#required-checks)                      |
| Prepare a pull request or check size labels | [Pull requests](contributing/pull-requests.md)                                       |
| File a bug report or feature request        | [Issue conventions](contributing/issues.md)                                          |

## Documentation ownership

Keep contributor prescriptions in `docs/contributing/`, implemented contracts in
`docs/reference/`, and operator/speaker instructions in `docs/guides/`. Update
the owning document when behavior changes rather than adding duplicate copies.
Run `npm run docs:check` to verify relative links, heading anchors, guide
discoverability, GitHub templates, and referenced npm scripts without starting
a server.

[Project README](../README.md).
