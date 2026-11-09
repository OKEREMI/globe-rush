# Globe Rush

Language-free mobile puzzle game. v1 launches in Nigeria, Android first.

Start here: `docs/setup-guide.md` (machine setup), then `docs/build-plan.md` (what to build, in order). Claude Code reads `CLAUDE.md` automatically.

## What's in this folder

| Path | What it is |
| --- | --- |
| `CLAUDE.md` | Rules Claude Code follows every session |
| `docs/prd.md` | Product requirements: what the app does and why |
| `docs/decisions.md` | Every v1 decision and its status (`TBD_` values come from here) |
| `docs/technical-spec.md` | Architecture, database tables, API endpoints, key flows |
| `docs/puzzle-spec.md` | Rules, scoring and difficulty for the three puzzle types |
| `docs/screen-flow-map.md` | All 21 screens, their states and messages |
| `docs/build-plan.md` | Milestones M0–M8 with "done when" checks |
| `docs/prompt-pack.md` | Prompts to paste into Claude Code for each milestone |
| `docs/design/README.md` | Design rules: colours, type, components, comfort modes |
| `docs/design/tokens.json` | Exact design values (colours, fonts, spacing, radius) |
| `docs/design/screens/` | Mockups of 7 screens (reference for the look; open them from the App Screens canvas to view) |
| `docs/outreach-pack.md` | Emails to vendors and questions for the lawyer |
| `docs/setup-guide.md` | Beginner setup for VS Code + WSL + Claude Code |

Claude Code creates `app/` (Flutter), `server/` (TypeScript API) and `admin/` in milestone M0.
