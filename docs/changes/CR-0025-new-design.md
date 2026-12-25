# CR-0025: New design with a grouped menu

| Field        | Value                                                  |
| ------------ | ------------------------------------------------------ |
| Date         | 2026-12-26                                             |
| Type         | Improvement                                            |
| Phase        | Phase 3 – UI/UX design                                 |
| User stories | US-124, US-125, US-126 (new); US-119 (header replaced) |
| Status       | Done                                                   |

## 1. Summary

Nexora has its own look, and one side menu that groups all pages by subject. The home page shows what needs attention and a tile for each group.

## 2. Reason

The project owner found the design confusing: it was not clear where the account, the tenants and the other features were. Pages such as licences and checklists could only be reached through other pages.

## 3. Scope

- **In scope:** menu, home page, colours, font, dark mode, small screens, page names.
- **Out of scope:** new features, own colours or logo per customer, a switch for light and dark inside Nexora, a new public start page.

## 4. Changes made

| Area      | Change                                                                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Menu      | `menu.ts` holds all groups and pages; what a person sees follows from `PAGE_ACCESS` and the feature options.                                  |
| Home page | "Needs your attention" (`attention.ts`) uses the same queries as the pages it leads to; tiles come from the menu.                             |
| Colours   | Named colours in `globals.css` replace the fixed blue classes on all pages.                                                                   |
| Font      | Bricolage Grotesque instead of Geist.                                                                                                         |
| Names     | "Assets" is now "Equipment", "People" is "Users and roles", "My sessions" is "My account" and also shows name, email, organisation and roles. |
| Requests  | The four pages under "Access requests" have their own names and menu items instead of tabs.                                                   |
| Tests     | `menu.test.ts` (5) and `design.test.ts` (2) unit tests; `attention.test.ts` (2 integration tests).                                            |
| Docs      | Design guide in `docs/06-ui-ux/README.md`.                                                                                                    |

## 5. Decisions

- **Side menu,** chosen by the project owner from three layouts.
- **Colours "Harbour" and the font Bricolage Grotesque** were recommended and not chosen explicitly. Both are set in one place, so they can be changed quickly.
- **Addresses stay the same** (`/app/assets`, `/app/people`), so links in emails and notifications keep working.
- **Counts on the home page are read when the page opens.** They are not stored, so they are always right.

## 6. Acceptance criteria and verification

| Story  | How verified                                                                                                                       | Result |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-124 | Unit tests; browser as organisation administrator, 1280 px and 390 px wide. The "Nexora owner" group was tested by unit tests only | Pass   |
| US-125 | Integration tests; browser with a licence that ends soon and is used too much                                                      | Pass   |
| US-126 | Unit test of the contrast; browser in light and dark mode                                                                          | Pass   |

**Checks:** format, lint, typecheck, 487 unit and integration tests, production build. The data of the browser test was deleted afterwards.

## 7. Security review

- The menu only decides what is shown. Every page still checks access itself.
- The home page checks the permission and the feature before it counts anything, tested with a person without permissions.
- The font files are served by Nexora; no request goes to another company.

## 8. Database migration

None.

## 9. Rollback

Revert the commit.

## 10. Follow-ups

- Asset and licence reports (the rest of Phase 7).
