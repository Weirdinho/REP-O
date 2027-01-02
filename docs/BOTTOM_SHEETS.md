# Popups and bottom sheets

There is one popup per platform. Do not build another one.

| | Component | Used by |
| --- | --- | --- |
| Web | `src/components/ModalSheet.tsx` | everything, including the nutrition `Sheet` (a thin wrapper with a footer) |
| Phone app | `mobile/src/components/BottomSheet.tsx`, through `Sheet` and `ConfirmSheet` in `ui.tsx` | everything |

`src/utils/sheetGesture.ts` holds the rules both share: what counts as a pull, how far or fast closes, resistance upwards.

## Behaviour
- Phones, including a phone on its side: a sheet on the bottom edge. From 640 × 500 px: a centred dialog that does not drag.
- Pull by the handle or title at any time, or by the content when it was already at its top and at rest. A gesture that starts as a scroll stays a scroll.
- Closes past about a third of its height (72 to 220 px) or on a flick (over 0.4 px/ms). Moving back up cancels.
- Sliders, text fields and anything marked `data-sheet-nodrag` keep the finger. With a mouse, only the handle and title drag, so text can be selected.
- `onClose` may refuse (while saving, for example): the sheet springs back.
- Reduced motion: no movement on opening or closing.

Back closes the sheet, and the sheet stands on the on-screen keyboard (`--kb`): see `INTERACTION_PATTERNS.md`.

## The strip at the bottom: causes
1. **iOS 26, installed app.** With the old `black-translucent` icon setting iOS makes the page shorter than the screen by the status bar height and cuts off everything below, fixed elements included ([WebKit 301108](https://bugs.webkit.org/show_bug.cgi?id=301108)). Fixed in `index.css`: in standalone mode `html` is at least as tall as the screen, limited to `100lvh`.
2. **Hand-built popups.** Five of them floated with a margin around them. They now use `ModalSheet`.
3. **Phone app.** The sheet added 20 px on top of the bottom inset, and on Android stopped above the system navigation bar as well.
4. **Stacking.** Popups were drawn inside the page, where an animated parent could trap them behind the navigation. They are now drawn in `<body>`, above everything except toasts.

The safe area is paid once, as padding inside the last part of the sheet. The sheet's colour continues below its edge.

## Checks
`scripts/ui/sheets.mjs` runs in CI in Chromium (real touch input, simulated safe areas) and WebKit (dispatched touches). Neither is a real phone.
