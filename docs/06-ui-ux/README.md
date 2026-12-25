# UI and UX: design guide

How Nexora looks and is organised (CR-0025). The project owner chose the side menu from three layouts; the colours and the font are the recommended ones and can still be changed.

## Layout

| Part       | Rule                                                                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Side menu  | Pages grouped by subject, My account and Sign out at the bottom. On screens narrower than 1024 px it opens with the menu button. |
| Home page  | First what needs attention, then one tile per menu group, then the person's own equipment.                                       |
| Page       | Title with its main button at the right, then the content. Lists have search and filters above the table.                        |
| Page names | The same words in the menu, on the tile and in the title.                                                                        |

The menu is defined in `src/app/app/menu.ts`. **To add a page,** add one line there to the group it belongs to; who sees it follows from the page's access rule. Add a new group only when no existing one fits.

## Colours: "Harbour"

All colours are in `src/app/globals.css`, with a light and a dark value. Pages use the names, never a fixed blue or green.

| Name                      | Use                                                               | Light                | Dark                 |
| ------------------------- | ----------------------------------------------------------------- | -------------------- | -------------------- |
| `page`, `surface`         | Page background; cards, tables and fields                         | `#f3f7f6`, `#ffffff` | `#0e1716`, `#14211f` |
| `ink`                     | Text                                                              | `#1d2826`            | `#e8efee`            |
| `link`                    | Links                                                             | `#0b6e6a`            | `#62c9c2`            |
| `brand`                   | Main buttons, selected tabs, focus                                | `#0b6e6a`            | `#0f7a75`            |
| `brand-soft`, `brand-ink` | Information boxes and their text                                  | `#e2f1ef`, `#0a4a47` | `#12302f`, `#b5e5e1` |
| `menu`, `menu-selected`   | Side menu and the page that is open                               | `#123f42`, `#1f5659` | `#0b2a2c`, `#1b4a4d` |
| `zinc-50` to `zinc-950`   | Lines and quiet text: greys with a little of the brand colour     | one scale            | one scale            |
| green, amber, red         | Only for meaning: good, watch out, wrong. Never the colour alone. | Tailwind             | Tailwind             |

After a change of colours, `npx vitest run src/app/design.test.ts` checks that text is still readable.

## Font

**Bricolage Grotesque** for all text, Geist Mono for codes such as asset tags. Both are set in `src/app/layout.tsx` and served by Nexora itself, so the browser does not contact Google.

## Wireframes

Not made. New screens are designed directly in the application from these rules.
