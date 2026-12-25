# Animated icons

One file per icon, no index/barrel file, so parallel work never edits the same file.
Import each icon from its own file:

```tsx
import { RefreshCwIcon } from "../components/icons/refresh-cw";

<IconButton icon={RefreshCwIcon} label="Rescan local mind maps" onClick={rescan} />
```

Every icon is a `forwardRef` component with the props `size` (px, default 28),
`className` and any `<span>` attribute. Its ref exposes `startAnimation()` and
`stopAnimation()` (types in `types.ts`). `IconButton` and `Button` use that ref to
play the animation while the button is hovered or keyboard-focused. Used on its own
without a ref, an icon animates when the pointer is over the icon itself.

## Adding an icon

1. Find it on [Lucide Animated](https://lucide-animated.com/) (the default library) and
   note its name, e.g. `bell`.
2. From the repository root run:

   ```sh
   node scripts/add-icon.mjs bell            # several at once: node scripts/add-icon.mjs bell star
   ```

   This downloads `https://lucide-animated.com/r/bell.json` and writes
   `src/components/icons/bell.tsx` exporting `BellIcon` (file name in PascalCase +
   `Icon`). It adapts the code to this project: `cn` comes from `src/lib/cn.ts`, the
   wrapper is a `<span>` (valid inside `<button>`), and the handle/props types are the
   shared `AnimatedIconHandle` / `AnimatedIconProps`.
3. Only if Lucide Animated has no fitting icon, use [UseAnimations](https://useanimations.com/)
   (the `react-useanimations` package, already installed):

   ```sh
   node scripts/add-icon.mjs --ua trash2 trash   # <useanimations name> <file name>
   ```

   The generated wrapper has the same props and ref handle, so it works in
   `IconButton` exactly like a Lucide icon. UseAnimations names are camelCase; see the
   list in `node_modules/react-useanimations/README.md`.
4. Don't edit generated files by hand unless you must; re-run with `--force` to
   regenerate one.

## Current set

Lucide Animated: a-arrow-down, a-arrow-up, arrow-left, arrow-right, bold, book-text, check, chevron-down, chevron-left,
chevron-right, chevron-up, circle-help, compass, copy, expand, eye, eye-off, folder-plus,
graduation-cap, grip-vertical, italic, layers, link, loader-circle, locate, maximize,
message-circle-plus, minimize, moon, panel-right-open, play, plus, redo, refresh-cw, route, search,
settings, shrink, sliders-horizontal, square-pen, sun, undo, x.

UseAnimations (no Lucide Animated equivalent): trash (`trash2`), zoom-in (`zoomIn`),
zoom-out (`zoomOut`).

Static Lucide drawings animated by hand in the same form, because neither library has them:
arrow-both-ways (`move-horizontal`), book-open, code, draw-arrow (`move-up-right`), line, line-curved, line-dotted, line-straight, heading, list, list-ordered, panel-right-close, square-code, strikethrough,
text-quote.
