# Accessibility Reviewer

## When to Invoke
Use this skill after `a11y.spec.ts` runs or after `accessibility-agent` reports findings. Translate raw axe output into actionable bug reports and determine whether failures block release.

## axe Impact Levels

| Impact | Gate behavior | Action |
|---|---|---|
| **critical** | Hard gate — G7 (blocks release) | File Critical bug, must fix before deploy |
| **serious** | Soft gate — warn | File High bug, fix in next sprint |
| **moderate** | Soft gate — warn | File Medium bug, backlog |
| **minor** | Advisory only | File Low bug or note, optional |

## Most Common Violations in Next.js Apps

**Missing alt text (`image-alt`)**
Images rendered without `alt` attribute or with `alt=""` when they are meaningful.
Fix: add descriptive `alt` to `<img>` and `next/image` components. Use `alt=""` only for decorative images.

**Insufficient color contrast (`color-contrast`)**
Text color against background does not meet 4.5:1 ratio (normal text) or 3:1 (large text / UI components).
Fix: use a contrast checker. Common culprit: placeholder text and disabled-state labels.

**Missing ARIA labels on icon buttons (`button-name`)**
`<button>` elements that contain only an SVG icon with no visible text and no `aria-label`.
Fix: add `aria-label="Close dialog"` (or equivalent) to every icon-only button.

**Missing `<html lang>` (`html-has-lang`)**
The `<html>` element in `_document.tsx` or `app/layout.tsx` is missing a `lang` attribute.
Fix: `<html lang="en">` in `pages/_document.tsx` or `app/layout.tsx`.

**Focus not visible on interactive elements (`focus-visible`)**
CSS resets remove the default focus ring without providing a custom one.
Fix: ensure `:focus-visible` styles provide a visible outline on all interactive elements. Never use `outline: none` without an alternative.

## WCAG 2.1 AA Quick Reference

| Criterion | Rule | Requirement |
|---|---|---|
| 1.1.1 Non-text Content | `image-alt` | All meaningful images have descriptive alt text |
| 1.4.3 Contrast (Minimum) | `color-contrast` | Normal text ≥ 4.5:1, large text ≥ 3:1 |
| 2.4.3 Focus Order | `tabindex` / `focus-order-semantics` | Focus sequence is logical and does not trap users |
| 4.1.2 Name, Role, Value | `button-name`, `aria-*` rules | All UI components have accessible name and role |

## How to Read an axe Violation

A single axe violation contains:
- **id** — the rule name (e.g., `color-contrast`)
- **impact** — critical / serious / moderate / minor
- **description** — plain-English explanation of the rule
- **helpUrl** — link to the axe rule documentation with examples
- **nodes** — array of DOM elements that triggered the violation, each with:
  - **target** — CSS selector path to the element (use this to find it in the source)
  - **html** — the actual HTML snippet
  - **failureSummary** — specific reason this node failed

When writing a bug report, include the `id`, `impact`, `target` selector, and `helpUrl`.

## Quick Reference
- critical violation = G7 hard gate = blocks release
- serious/moderate/minor = soft gate or advisory
- Most common: missing alt, low contrast, unlabeled icon buttons, missing `lang`
- WCAG 2.1 AA contrast: 4.5:1 normal text, 3:1 large text
