# Creating issues

Use a guided issue form so maintainers can understand and reproduce the request
quickly. Check the [LAN troubleshooting section](../guides/lan-setup.md#troubleshooting)
and [existing issues](https://github.com/DupeisTaken/lan-teleprompter/issues)
first.

The issue chooser lists bug reports, enhancements, feature suggestions, and
documentation updates in that order, followed by a link to the LAN setup guide
and the blank issue option.

| Request                                     | Form                                                                                                             | Useful information                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Something behaves incorrectly               | [Bug report](https://github.com/DupeisTaken/lan-teleprompter/issues/new?template=01-bug_report.yml)              | Route/area, shortest reproduction, expected vs. actual result, environment |
| An existing feature could work better       | [Enhancement](https://github.com/DupeisTaken/lan-teleprompter/issues/new?template=02-enhancement.yml)            | Existing feature, current limitations, proposed improvement, constraints   |
| A new capability would help                 | [Feature suggestion](https://github.com/DupeisTaken/lan-teleprompter/issues/new?template=03-feature_request.yml) | User problem, desired outcome, workaround, compatibility considerations    |
| Instructions are wrong, missing, or unclear | [Documentation update](https://github.com/DupeisTaken/lan-teleprompter/issues/new?template=04-documentation.yml) | File link/heading, intended audience, gap, suggested correction            |

## Keep reports sanitized and actionable

GitHub issues are public. Replace confidential speeches with synthetic text and
remove sensitive local hostnames, tokens, or unrelated personal data before
posting logs or screenshots.

Describe concrete steps: how the server was launched (`npm run dev` vs.
`npm start`), which routes were open (`/` and/or `/display`), what browsers or
mobile devices were connected, and what actually happened versus what you
expected.

## Triage and category labels

Every issue carries one category label from the table below. Guided forms apply
their label automatically; blank issues and issues created via CLI, API, or an
agent must supply the label explicitly (for example,
`gh issue create --label bug`).

| Form                 | Label           | Color              |
| -------------------- | --------------- | ------------------ |
| Bug report           | `bug`           | Red (`#D73A4A`)    |
| Enhancement          | `enhancement`   | Orange (`#D97706`) |
| Feature suggestion   | `feature`       | Green (`#2DA44E`)  |
| Documentation update | `documentation` | Blue (`#0075CA`)   |

Keep all four category labels present in the repository so GitHub issue forms
can attach them on creation. The `code:` and `docs:`
[size labels](pull-requests.md#pull-request-size-labels) apply to pull requests,
not issue categories.

[Choose an issue form](https://github.com/DupeisTaken/lan-teleprompter/issues/new/choose) · [Contributor guidance](README.md) · [Documentation home](../README.md).
