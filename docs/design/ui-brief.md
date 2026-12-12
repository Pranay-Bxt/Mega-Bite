# UI design brief (Calorie OS)

Direction chosen: **Option C — Clean mint** (default choice; can be switched by editing the colour tokens).

## 1. The feel

### Surfaces and depth
- Content sits on frosted-glass panels (`backdrop-filter: blur(14–24px) saturate(140–170%)`) over a soft background, never flat boxes on a flat page.
- Every panel: 1px hairline border (ink at ~8–13% opacity) and layered shadows (1, 2, 4, 8, 16px stacked at low opacity).
- Rounding: big cards 32px, list rows ~22px, buttons and chips pill-shaped.
- Long lists use near-solid rows (no blur) so scrolling stays smooth.

### One accent, used with meaning
- Mostly neutral (ink on paper). ONE accent; it only means progress, "good", selected, focus.
- Accent appears as a glow (edge light / behind a selected bar), not big flat fills.
- Category colours only as small dots, thin bars or edge glows — never behind text.
- Body text never uses the accent. Amounts/highlights can.

### Typography
- One family, weights 400/500/700 (Plus Jakarta Sans, bundled locally via @fontsource).
- Base 15px / 1.5. Big numbers: letter-spacing −0.025em, line-height ~1.08, sized with `clamp()`.
- `font-variant-numeric: tabular-nums` for numbers.
- Three tones only: ink, muted, faint.
- Plain, friendly wording ("Tap a bar to see the amount").

### Buttons
- Primary: dark pill, stacked inset highlights (lit from above), recessed ring ~4px outside, accent glow rising from bottom edge on hover/press; transitions 0.4s.
- Secondary: quiet text buttons with soft hover background.
- Selected tab/chip/segment uses the primary look.
- Tap targets ≥ 44px.

### Layout
- Phone first: full-screen views swiped horizontally (CSS scroll-snap, native momentum, no JS drag), floating pill tab bar kept in sync.
- Desktop: 2 columns; max ~760px for single-column reading.
- Forms/details open as bottom sheets (full-height on phone, centred panel on desktop).
- Section headings: 17px semibold title left, quiet text action right.

### Motion
- 150–250ms for sheets, list items, toggles; 500ms for bars/progress filling.
- Sheets rise from bottom; items fade + slide 8px in.
- `prefers-reduced-motion`: no movement, keep fades.
- One signature moment only: the camera / Log button.

### Premium details
- Empty states: one sentence on what to do next + one button.
- Charts: thin rounded bars, selected bar glows in accent, others 30% opacity, value pill above selected bar, no gridlines.
- Visible focus everywhere: 2px accent outline, 2px offset.
- Light and dark designed on purpose, plus "match device".

### Tech
- React + TS + Vite, Tailwind CSS v4 with tokens as CSS variables, Motion (framer-motion), lucide-react (stroke 1.75).
- All colours as CSS variables in one place (`--paper --ink --muted --faint --line --track --glass --glass-border --accent --signal`), one block for light and one for dark.

## 2. Colour and font: Clean mint
- Default light, dark available.
- Paper `#F7FAF9`, ink `#0E1A17`, muted `#5A6B66`, faint `#93A39E`.
- Glass `rgb(255 255 255 / 0.75)`, border `rgb(14 26 23 / 0.08)`.
- Accent `hsl(168 70% 38%)`; glow `hsl(168 75% 50%)`.
- Dark: paper `#06110E`, glass `rgb(12 24 21 / 0.72)`, accent glow `hsl(168 70% 55%)`.
- Font: Plus Jakarta Sans (400/500/700).
- Background: plain paper with one very soft mint glow in a corner; almost no movement.
- Feel: health/productivity app. Corners 32px+, lighter shadows, more white space.

## 3. How to check it
- Phone (375px) and laptop (1280px+).
- Both themes; text contrast ≥ 4.5:1.
- Keyboard: every control reachable with Tab and visibly focused.
- OS "reduce motion": nothing slides or bounces, still works.
- No layout shift while loading.
