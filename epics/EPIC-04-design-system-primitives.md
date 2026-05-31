# EPIC-04 — Frontend Design Tokens & Primitive Components

**Goal:** Ship the LedgerArc design system foundation — tokens and every primitive component — so that every UI EPIC composes from the same parts.

**Depends on:** EPIC-01.

**Deliverables:**

- Design tokens as CSS custom properties wired into Tailwind v4.
- Light and dark theme variants (dark restricted to the Admin Analytics dashboard).
- Vite + React + React Compiler set up for `packages/ui` and `apps/web`.
- Storybook with one story per primitive.
- Every primitive implemented with full states, accessibility, story, and tests.
- Coverage ≥ 90 % on `packages/ui`.
- Automated accessibility tests via `@axe-core/react`.

---

## Tasks

### EPIC-04-T01 · Design tokens and Tailwind v4 wiring

**Description:**
Define the LedgerArc token system in `packages/ui/src/tokens/`. Tokens cover: colour (semantic — `--color-bg-default`, `--color-bg-subtle`, `--color-fg-default`, `--color-fg-muted`, `--color-border-default`, `--color-accent-primary`, `--color-status-success`, `--color-status-warning`, `--color-status-danger`, `--color-status-info`), typography (font families, sizes from `--font-size-xs` to `--font-size-3xl`, line heights, weights), spacing (4 px base scale `--space-0` through `--space-32`), radius, shadow, motion (duration + easing). Tokens are CSS custom properties on `:root`, wired into Tailwind v4 via the `@theme` directive in `packages/ui/src/tokens/theme.css`. Tailwind utilities then reference tokens (`bg-default`, `text-fg-default`, etc.) — no hex literals are permitted in component code.

**Acceptance Criteria:**

- [ ] `:root` defines every documented token; `getComputedStyle(document.documentElement).getPropertyValue("--color-bg-default")` returns a non-empty value in a smoke test.
- [ ] An ESLint rule (`no-restricted-syntax` or a custom rule) fails any file under `packages/ui/src/components/**` containing a hex colour literal (`/#[0-9a-fA-F]{3,8}\b/`).
- [ ] A Tailwind class `bg-accent-primary` resolves to `var(--color-accent-primary)` in the compiled CSS.
- [ ] Tokens are exported from `packages/ui/src/tokens/index.ts` as TypeScript constants (for use in JS contexts like inline canvas drawing).
- [ ] A Storybook "Tokens" page renders every token as a swatch/sample with its name and value.

**Technical Notes:**
Tailwind v4 reads tokens from CSS via `@theme`. Keep raw hex values only inside `tokens/colors.css`; everything else references variables.

**Dependencies:** EPIC-01-T08.

**Complexity:** M

---

### EPIC-04-T02 · Light and dark theme variants

**Description:**
Define light theme as the `:root` token block from T01 and dark theme as `[data-theme="dark"]` overriding the colour tokens. Dark mode is restricted to the Admin Analytics dashboard (EPIC-19); all other screens render light only. Provide `<ThemeProvider theme="light"|"dark"|"system">` setting `data-theme` on a wrapper div (not `html`) so the rest of the app remains light. Document the rule in `packages/ui/README.md`.

**Acceptance Criteria:**

- [ ] Wrapping a component in `<ThemeProvider theme="dark">` causes its `--color-bg-default` to resolve to the dark value (verified via `getComputedStyle`).
- [ ] Nesting `<ThemeProvider theme="light">` inside `<ThemeProvider theme="dark">` reverts to light tokens for the inner subtree.
- [ ] `theme="system"` reads `prefers-color-scheme` and applies the matching theme; toggling the system setting updates the rendered tokens within one frame.
- [ ] Storybook has a global toolbar toggle for theme that wraps stories in the corresponding `<ThemeProvider>`.
- [ ] Visual regression test (Chromatic or Playwright snapshot) covers every primitive in both themes.

**Technical Notes:**
The default consumer in `apps/web` is light. The Admin Analytics dashboard opts in to dark via a screen-level `<ThemeProvider theme="dark">`.

**Dependencies:** EPIC-04-T01.

**Complexity:** S

---

### EPIC-04-T03 · Vite + React + React Compiler setup

**Description:**
Configure `packages/ui` and `apps/web` with Vite, React 19+, and the React Compiler (`babel-plugin-react-compiler` or the official Vite plugin). Add `vite.config.ts` per package importing the React plugin and the React Compiler plugin in `annotation` mode for safety. Wire Tailwind v4 via its Vite plugin. Configure path aliases (`@/*` for `apps/web` src, `@ledgerarc/ui` for the workspace package). Confirm hot-module reloading works for both packages in dev.

**Acceptance Criteria:**

- [ ] `pnpm dev` in `apps/web` starts Vite, opens `http://localhost:5173`, and renders a placeholder home page.
- [ ] Editing a component in `packages/ui` triggers HMR in `apps/web` without a full reload.
- [ ] React Compiler is active — verified by a build log line listing the number of compiled components or by inspecting the output for the `__react_compiler` marker.
- [ ] Tailwind v4 utilities defined in `packages/ui/src/tokens/theme.css` are usable in `apps/web` components without re-importing the stylesheet.
- [ ] A production build (`pnpm build`) produces a tree-shaken bundle with no unused tokens in CSS.

**Technical Notes:**
Use the React Compiler in `annotation` mode initially — opt in per component with `"use memo"` if the compiler infers something incorrectly. Migrate to `infer` once test coverage is high.

**Dependencies:** EPIC-04-T01.

**Complexity:** M

---

### EPIC-04-T04 · Storybook setup with token and component documentation

**Description:**
Install Storybook 8+ in `packages/ui` with the Vite builder. Configure: theme toggle from T02 in toolbar, `@storybook/addon-a11y`, `@storybook/addon-interactions`. Add a "Tokens" docs page rendering every token from T01 as a labelled swatch/sample. Each subsequent component task adds its own story file. Storybook runs via `pnpm storybook` and builds via `pnpm storybook:build`.

**Acceptance Criteria:**

- [ ] `pnpm storybook` starts on a known port and renders the "Tokens" page without errors.
- [ ] The accessibility addon runs on every story and reports violations inline.
- [ ] Toggling theme in the toolbar re-renders the current story under the selected theme.
- [ ] `pnpm storybook:build` outputs a static site under `packages/ui/storybook-static/` that opens in a browser without a server.
- [ ] A CI job builds Storybook and uploads the artefact; PRs link to a preview.

**Technical Notes:**
Use Vite builder for Storybook to share config with the dev server. Pin Storybook minor version to avoid breaking changes mid-EPIC.

**Dependencies:** EPIC-04-T03.

**Complexity:** M

---

### EPIC-04-T05 · Form input primitives: Input, Textarea, Select, Combobox, Checkbox, Radio, Toggle

**Description:**
Implement the form input primitives as a coherent set sharing label, hint, error, and disabled-state styling. Each lives in `packages/ui/src/components/<name>/` with `<Name>.tsx`, `<Name>.stories.tsx`, `<Name>.test.tsx`, `index.ts`. Required props per primitive include `label`, `name`, `value`, `onChange`, `error?`, `hint?`, `required?`, `disabled?`. `Input` supports text, number, money (integer minor units), and rate (basis points) variants — money/rate variants accept and emit `bigint` and never touch floats. `Combobox` supports synchronous and async option loading and multi-select. `CheckboxGroup` and `RadioGroup` compose the singular versions. `Toggle` is purely visual on/off; the consumer owns persistence.

**Acceptance Criteria:**

- [ ] Each primitive renders with `label`, `hint`, and `error` slots; error styling applies token `--color-status-danger` to the border and error text.
- [ ] Keyboard-only user can: focus each primitive via Tab, change its value with platform-standard keys (Space for checkbox/toggle, arrows for radio/select), and submit the form with Enter — verified by user-event tests.
- [ ] `Input` with `variant="money"` accepts a string `"1500.50"` and emits a `bigint` of `150050n` (assuming GBP); typing a non-numeric character is rejected without raising.
- [ ] `Combobox` with `async` mode shows a loading state, debounces queries by 250 ms, and renders no more than 50 visible options at once (virtualised if necessary).
- [ ] `aria-invalid="true"` is set on every primitive whose `error` prop is non-empty; `aria-describedby` references the error element's id.
- [ ] `@axe-core/react` test passes for every primitive's default story.

**Technical Notes:**
Build on Radix Primitives where possible (`@radix-ui/react-select`, `@radix-ui/react-checkbox`, `@radix-ui/react-radio-group`, `@radix-ui/react-switch`); only style them with tokens. Use `react-aria` for accessibility patterns not covered by Radix. Money input uses `Intl.NumberFormat` for display and parses back to `bigint`.

**Dependencies:** EPIC-04-T04.

**Complexity:** L

---

### EPIC-04-T06 · Action and feedback primitives: Button, Badge, Chip, Avatar, Toast, Tooltip, Popover

**Description:**
Implement the action and feedback primitives. `Button` supports variants `primary`, `secondary`, `ghost`, `destructive`, sizes `sm`, `md`, `lg`, and states `default`, `hover`, `focus`, `active`, `disabled`, `loading` (with spinner). `Badge` supports `solid`, `subtle`, and `outline` styles plus a status enum (`success | warning | danger | info | neutral`) mapping to status tokens. `Chip` is removable (close button optional) and selectable (for filter chip patterns). `Avatar` shows initials when no image is provided and supports a status dot. `Toast` provides `success`, `error`, `warning`, `info` variants and auto-dismisses after a configurable duration. `Tooltip` is hover/focus-only and brief. `Popover` is click-triggered and supports rich interactive content.

**Acceptance Criteria:**

- [ ] `Button` `loading` state disables the button, shows a spinner, and prevents click events from firing — verified by a user-event test.
- [ ] `Badge` with `status="success"` uses `var(--color-status-success)` for its accent — verified by computed-style assertion.
- [ ] `Toast` auto-dismisses after the configured duration (default 5 s) and emits an `onDismiss` callback — verified with fake timers.
- [ ] `Tooltip` opens on focus and closes on blur; the trigger has `aria-describedby` pointing to the tooltip while open.
- [ ] `Popover` traps no focus (it is non-modal); pressing Escape closes it.
- [ ] `Avatar` with no `src` renders a coloured circle showing the first two characters of `name`; the colour is derived deterministically from the name (same input → same colour) using token colours.

**Technical Notes:**
Build on Radix for `Tooltip` and `Popover`. Toast can use `sonner` styled with LedgerArc tokens, or Radix Toast — choose one and document in `packages/ui/README.md`.

**Dependencies:** EPIC-04-T04.

**Complexity:** L

---

### EPIC-04-T07 · Structural and container primitives: Card, Tabs, Modal, AlertDialog, Drawer, Skeleton, EmptyState

**Description:**
Implement the structural/container primitives. `Card` is a padded surface with optional header, footer, and `variant="default"|"emphasis"|"muted"`. `Tabs` segments a view into panels with keyboard-first navigation. `Modal` is a focused overlay with focus trap, ESC-to-close, and a backdrop. `AlertDialog` is a Modal variant for destructive confirmations with a forced choice (no backdrop dismiss). `Drawer` slides in from a side (`left`|`right`|`bottom`) for detail and filter panels. `Skeleton` is a shimmer placeholder for loading states. `EmptyState` is the canonical "no data" view with title, description, illustration slot, and action slot.

**Acceptance Criteria:**

- [ ] `Modal` traps focus inside the dialog; Tab cycles through interactive elements without escaping.
- [ ] `Modal` closes on Escape; `AlertDialog` does not close on backdrop click but does on Escape.
- [ ] `Drawer` opens with a transition matching `--motion-duration-medium`; reduced-motion users (via `prefers-reduced-motion: reduce`) get an instant transition.
- [ ] `Tabs` arrow keys move between tabs in roving-tabindex pattern; Home/End jump to first/last.
- [ ] `Skeleton` with `variant="text"` renders a row matching the line-height of the surrounding text; with `variant="rectangle"` accepts width/height.
- [ ] `EmptyState` includes a slot for an action button and renders the action in its primary position.

**Technical Notes:**
Use Radix `Dialog` for Modal and AlertDialog (Radix exposes both as variants). Use Radix `Tabs`. Reduced-motion handling is mandatory — never skip it.

**Dependencies:** EPIC-04-T04.

**Complexity:** L

---

### EPIC-04-T08 · Data and navigation primitives: Table, Pagination, Breadcrumb

**Description:**
Implement the data table and navigation primitives. `Table` is the platform's primary interface element: typed `columns: Column<Row>[]`, sortable header (controlled or uncontrolled), filterable column headers (text/select/range filters), cursor-based pagination integration, row selection (single and multi), empty-state slot, loading-state skeleton rows, sticky header, responsive horizontal scroll. `Pagination` supports cursor-based "load more" and prev/next; never offset-based for production tables. `Breadcrumb` shows page hierarchy with separator icons, ellipsis truncation when the trail exceeds 4 levels.

**Acceptance Criteria:**

- [ ] `Table` renders 1 000 rows in < 100 ms (virtualised internally if needed) — measured by a Storybook performance story.
- [ ] Clicking a sortable column header emits `onSortChange({ column, direction })`; keyboard Enter on the header does the same.
- [ ] `Table` with `loading: true` and zero rows renders 8 skeleton rows matching column widths.
- [ ] `Table` with zero rows and `loading: false` renders the `EmptyState` slot if provided, else a default empty state.
- [ ] `Pagination` `Load more` button shows a spinner during `onLoadMore` and is disabled while loading.
- [ ] `Breadcrumb` with 6 segments renders the first, an ellipsis, and the last three; clicking the ellipsis expands the full trail.

**Technical Notes:**
Use TanStack Table for headless logic. Pagination is cursor-based only — offset pagination is forbidden for any list bound to growing or filterable data.

**Dependencies:** EPIC-04-T04.

**Complexity:** L

---

### EPIC-04-T09 · Accessibility test infrastructure and a11y CI gate

**Description:**
Wire `@axe-core/react` into every component's test file via a shared `expectNoAxeViolations(container)` helper in `packages/ui/test/a11y.ts`. Add a CI step running `pnpm test:a11y` that executes all Storybook stories headlessly (via `@storybook/test-runner` with the a11y addon) and fails on any violation. Document the accessibility checklist (focus order, ARIA roles, colour contrast, status-not-colour-only) in `packages/ui/README.md` and link to `frontend-accessibility` skill.

**Acceptance Criteria:**

- [ ] Every primitive's test file calls `expectNoAxeViolations` on its rendered output and passes.
- [ ] Introducing a missing `aria-label` on an icon-only button fails the corresponding axe assertion with a clear message.
- [ ] `pnpm test:a11y` runs Storybook stories headlessly and reports zero violations across all primitives.
- [ ] CI fails on any axe violation — verified by intentionally regressing one component and watching CI block the PR.
- [ ] The accessibility checklist in `packages/ui/README.md` lists at least: keyboard reachability, visible focus indicator, status carried by icon + text (not colour alone), 4.5:1 text contrast, 3:1 large text contrast, ARIA roles correct.

**Technical Notes:**
Axe catches roughly half of real accessibility problems. The other half must be caught by code review against the checklist. Do not rely on axe alone.

**Dependencies:** EPIC-04-T05, EPIC-04-T06, EPIC-04-T07, EPIC-04-T08.

**Complexity:** M
