# CR-0013: Code structure guide and folder grouping

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Documentation / refactoring   |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-007 (new)                  |
| Status       | Done                          |

## 1. Summary

The code now has a guided tour, `docs/03-architecture/code-structure.md`. It explains:

- the folders;
- how a request flows from screen to module to database;
- what each module does;
- the conventions every file follows;
- where each piece of a new feature goes.

`src/`, `src/modules/` and `tests/` each got a short README, and the root README shows the layout. The four public sign-in and password pages moved into one grouping folder, `src/app/(auth)/`, so the top of `src/app` is easier to read. Their web addresses are unchanged.

## 2. Reason

The product owner asked for an organised code folder that anyone can understand when they look at the application's code.

## 3. Scope

- **In scope:** documentation of the code layout; grouping the public pages; teaching the access registry test about grouping folders.
- **Out of scope:** renaming modules or moving business logic. The existing split (screens, modules, infrastructure) was already sound and is now documented instead of changed.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database                       | None.                                                                                                                                                                                                              |
| Backend / API                  | Access registry: the file paths of the four public actions now start with `(auth)/`.                                                                                                                               |
| UI                             | Moved `sign-in`, `set-password`, `forgot-password` and `reset-password` into `src/app/(auth)/`. No visible change: addresses stay the same.                                                                        |
| Configuration / infrastructure | None.                                                                                                                                                                                                              |
| Tests                          | `rbac/access.test.ts` ignores grouping folders (such as `(auth)`) when working out a page's address.                                                                                                               |
| Documentation                  | New `docs/03-architecture/code-structure.md`, `src/README.md`, `src/modules/README.md` and `tests/README.md`. **Updated:** the architecture and testing READMEs, the root README layout, CONTRIBUTING, and US-007. |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                                 | How verified                                                                            | Result |
| ------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------ |
| US-007 | 1 One guide for folders, request path, modules, conventions, new features | Guide written; its tables checked against the actual folders                            | Pass   |
| US-007 | 2 Folder READMEs and root layout                                          | Files added; links checked                                                              | Pass   |
| US-007 | 3 Public pages grouped, addresses unchanged                               | Browser: `/sign-in`, `/set-password`, `/forgot-password` and `/reset-password` all load | Pass   |
| US-007 | 4 Tests still work                                                        | Access registry tests (70) and the full suite pass                                      | Pass   |

**Checks:** format, lint, typecheck, full test suite and production build.

## 6. Security review

No behaviour change. The access registry and its tests still cover every page and action. A page moved into a new grouping folder is still found by the test, so it cannot escape the guard check.

## 7. Database migration

None.

## 8. Rollback

Revert the commit.

## 9. Follow-ups

- Keep the guide current: a new module or top-level folder gets a row in `code-structure.md`, in the same change.
