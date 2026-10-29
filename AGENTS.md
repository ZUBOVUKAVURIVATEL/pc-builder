# Engineering Rules & Guidelines (AGENTS.md)

This document establishes the development standards for the PC Builder codebase for developers and AI agents.

---

## 1. Ponytail Mode (Minimal Sufficient Code)

*"The best code is the code never written."*

- **Smallest Complete Diff**: Choose the simplest solution that fully solves the problem. No wrappers, factories of factories, speculative "for later" abstractions, or gratuitous indirection layers.
- **YAGNI**: Never add features, options, or configuration parameters nobody asked for.
- **Deletion Beats Addition**: If an entity, helper, or duplicate check can be removed or merged without loss of intent, delete it.
- **Reuse Built-ins & Surrounding Code**: Use existing project utilities (DOM helper `h()`, store subscriptions, tokens, components like `steppedSlider`, `combo`, `choiceGroup`) or native platform capabilities (Node.js built-ins, standard DOM APIs) before inventing bicycles or adding third-party dependencies.
- **Awareness**: Always clearly understand boundaries, known limits, and potential risks when editing or proposing code.

---

## 2. Architecture & Codebase Principles

- **Mechanical Sympathy**: Flat, readable, honest code. No blind allocations, redundant DOM redraws, or excessive object copying.
- **Pure Vanilla JS & DOM**: Lightweight reactive flow backed by a flat store (`store.js`) and declarative DOM helper `h()`. No heavy client-side frameworks.
- **Component Isolation**: Each UI component encapsulates its own state, returning `{ node, set, get }`. Components must not cause implicit global side-effects (e.g. unsolicited toast notifications on routine actions, unintended focus shifting, or forced defaults).
- **Design System & Tokens**:
  - All colors, fonts, radii, and spacings must strictly reference CSS variables from `tokens.css`.
  - No random hardcoded `#hex` values in component or screen stylesheets.
  - Strict binary theme model (`light` ⇄ `dark`), inheriting from the OS preference by default and togglable by the user.

---

## 3. Testing Hygiene

- The project uses the native Node.js test runner (`node --test`).
- **Domain-Oriented Grouping**: Tests are organized strictly by domain (catalog, compatibility, power, performance, autobuild, upgrade advisor, pricing, API), never by dates, personal reviewer names, or diary-style logs.
- **No Artificially Inflated Counts**: Parameterized datasets must be verified inside concise, clear assertions without spawning dozens of identical test cases just for number vanity.
- **100% Green Status**: Every change must pass `npm test` without failures.

---

## 4. Git Commit Standards

- Clean, concise Conventional Commits:
  - `feat: <summary>` — new feature or capability.
  - `fix: <summary>` — bug fix.
  - `refactor: <summary>` — structure/cleanup without behavioral regression.
  - `style: <summary>` — visual or formatting adjustments.
  - `test: <summary>` — test suite cleanup or updates.
  - `docs: <summary>` — documentation changes.
- Short single-line messages describing the exact change. No essays or rambling commit bodies.
