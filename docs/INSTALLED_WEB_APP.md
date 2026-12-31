# The installed web app: safe areas and the AI Coach button

## Blurred, unreachable header on iPhone
Causes, all on our side except the last:
1. `apple-mobile-web-app-status-bar-style` was `black-translucent`, which tells iOS to start the page behind the status bar.
2. The app header sat at the very top (`sticky top-0`, 52px) without reading `env(safe-area-inset-top)`, so its buttons were under the clock and Dynamic Island.
3. The header was see-through with `backdrop-filter: blur`, so content scrolled visibly behind the status bar.
4. Recent iOS versions draw a frosted bar over that area ([WebKit bug 301994](https://bugs.webkit.org/show_bug.cgi?id=301994)), which blurs whatever a page puts there.

Fix:
- The style is now `default`: the app starts below the status bar. **iOS reads this only when the icon is added**, so people need to remove the icon and add it again to get it.
- For icons added before, and for landscape and iPad, `index.css` defines `--sat --sar --sab --sal` (safe areas) and `--app-header`, `--app-nav` (bar heights). New fixed or sticky elements must use these, never their own pixel values or `env()`.
- The header and bottom navigation are solid. Page colour and `theme-color` follow the theme.
- `100vh` became `100dvh` in the app screens.

## The AI Coach button
Causes of the unwanted movement:
1. The press effect used CSS `scale` on the button, which is placed with `transform: translate3d(x, y)`. `scale` is applied on top of `transform`, so 95% also shortened x and y: the button moved about 35px on every press. The effect now sits on an inner element.
2. Six pixels of travel counted as a drag. A thumb often moves more, so the button moved and the coach did not open.
3. `touch-action: none` made every swipe that began on the button move it instead of scrolling the page.
4. When a drag began, the button jumped by the distance already travelled.
5. Its height was a share of the window, so it drifted when Safari's toolbar changed size.

Rules now (`utils/fabGesture.ts`): up to 10px is a tap (4px with a mouse). On touch, resting for 0.16 s or pulling sideways picks the button up; a quick swipe up or down scrolls the page. The place is saved, and kept within the safe area and clear of the bars. Mark a floating bar with `data-fab-avoid="bar"` to move the button above it, or a screen with `data-fab-hide` to hide the button.

## Checks
`scripts/ui/installed-app.mjs` runs in CI in Chromium (real touch input, simulated safe areas) and in WebKit, Safari's engine. Neither is a real iPhone: the status bar and its frosted layer exist only on the device.
