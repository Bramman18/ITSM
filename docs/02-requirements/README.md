# Requirements

| Document                                                         | Content                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| [personas.md](personas.md)                                       | Who uses Nexora                                                    |
| [user-stories/](user-stories/)                                   | User stories with acceptance criteria, one file per epic           |
| [non-functional-requirements.md](non-functional-requirements.md) | Security, performance, availability and other quality requirements |

## User story rules

- One file per epic: `EPIC-NN-name.md`. Story IDs (`US-NNN`) are global and never reused.
- Format: **As a** _persona_, **I want** _capability_, **so that** _benefit_.
- Each story has a priority (MVP / Later), a status (Planned / In progress / Done) and numbered acceptance criteria written so they can be tested.
- When a change implements a story, the story's status and the change record (`docs/changes/`) are updated in the same commit.

## Epics

| Epic                                                                                      | Phase   | Status       |
| ----------------------------------------------------------------------------------------- | ------- | ------------ |
| [EPIC-00 Development foundation](user-stories/EPIC-00-development-foundation.md)          | Phase 4 | Done         |
| [EPIC-01 Platform foundation](user-stories/EPIC-01-platform-foundation.md)                | Phase 5 | Done         |
| [EPIC-02 Employee and identity management](user-stories/EPIC-02-employee-and-identity.md) | Phase 6 | Done for MVP |
| [EPIC-03 IT asset management](user-stories/EPIC-03-it-assets.md)                          | Phase 7 | In progress  |
| EPIC-03 IT asset management                                                               | Phase 7 | Planned      |
