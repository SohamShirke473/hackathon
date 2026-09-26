# Civic Task Navigator --- Minimalist & Accessibility Design

## 1. Design Goal

Civic Task Navigator should feel like a **calm, professional civic-tech
workflow tool**, not a traditional government portal.

Priorities:

-   Clarity
-   Minimalism
-   Accessibility
-   Trust
-   Graph-first interaction

The visual direction should combine the clarity of React Flow/draw.io
with modern productivity software.

------------------------------------------------------------------------

## 2. Core UX Principles

### One Primary Action

Each screen should have one obvious CTA:

-   Home → Generate Roadmap
-   Clarification → Continue
-   Roadmap → Complete Step
-   Blocked step → View Prerequisite

### Progressive Disclosure

Do not show everything at once.

**Graph → Selected Step → Requirements → Evidence → Details**

The graph answers **what** needs to happen; the details panel explains
**how/why**; evidence explains **where the information came from**.

### Navigation

Citizen-facing UI uses a **compact top navigation**, not a large
permanent sidebar.

Admin UI may use a sidebar.

------------------------------------------------------------------------

## 3. Layout

### Desktop

Roadmap screen:

-   Compact top navigation
-   Roadmap header
-   Graph: \~75--80% of workspace
-   Details drawer: \~280--320px
-   Floating graph controls

The graph remains dominant.

### Mobile

Do not shrink the desktop graph excessively.

Use:

-   Scrollable/zoomable graph
-   Bottom-sheet details
-   Floating controls
-   Compact navigation
-   Checklist/list alternative for dense procedures

------------------------------------------------------------------------

## 4. Typography & Spacing

Use a highly readable sans-serif such as **Inter**.

Suggested sizes:

-   H1: 28--36px
-   H2: 22--28px
-   H3: 16--20px
-   Body: 14--16px
-   Metadata: 12--13px

Use an 8px spacing system:

**8 / 12 / 16 / 24 / 32 / 48px**

Prefer subtle borders, light shadows, and moderate radii.

Avoid excessive cards, shadows, gradients, and glassmorphism.

------------------------------------------------------------------------

# 5. Color System

## Light

Use the original palette defined for the product:

-   Warm neutral background
-   Bright neutral graph canvas
-   Deep indigo/violet-blue primary
-   Slate secondary
-   Muted emerald success
-   Muted amber warning
-   Muted red error
-   Muted purple conditional/optional
-   Cool gray neutral

Color communicates **state**, not category.

  State         Visual
  ------------- ----------------------------
  Completed     Green + check
  In Progress   Primary + active indicator
  Pending       Gray
  Conditional   Amber
  Optional      Purple
  Blocked       Red + warning icon

Never communicate state using color alone.

## Dark

Use an intentionally designed dark theme:

-   Deep charcoal/navy background
-   Slightly lighter graph canvas
-   Elevated dark surfaces
-   Soft gray borders
-   Off-white text
-   Same primary accent
-   Muted semantic colors

Support:

**Light / Dark / System**

------------------------------------------------------------------------

# 6. Accessibility

Target **WCAG 2.2 AA**.

### Contrast

Maintain sufficient contrast for:

-   Text
-   Icons
-   Buttons
-   Graph nodes/edges
-   Focus indicators

Avoid overly pale secondary text.

### Keyboard

All interactive controls must support:

-   Tab
-   Shift + Tab
-   Enter / Space
-   Escape

Provide clear, high-contrast focus rings.

### Touch

Target approximately **44 × 44px** for interactive controls.

### Screen Readers

Use semantic HTML:

`header`, `nav`, `main`, `aside`, `section`

Maintain logical heading hierarchy.

Icon-only buttons need accessible labels.

------------------------------------------------------------------------

# 7. React Flow Accessibility

The dependency graph must use React Flow but cannot be the only way to
understand the procedure.

Each node should expose:

-   Step number
-   Title
-   Status
-   Condition if applicable

Example accessible label:

> Step 4, GST Registration, conditional, pending.

Support keyboard access to nodes and provide a **Task List / Checklist
view** containing the same procedure information.

------------------------------------------------------------------------

# 8. Graph Design

Keep nodes compact.

``` text
┌─────────────────────────┐
│ ✓  1. Choose Business   │
│    Structure             │
│    Completed             │
└─────────────────────────┘
```

Nodes should contain:

-   Icon
-   Step number
-   Short title
-   Short description
-   Status

Avoid paragraphs inside nodes.

Use:

-   Solid edges for normal dependencies
-   Dashed edges for conditional/optional relationships
-   Directional arrows
-   Path highlighting
-   Clear blocker indicators

When a node is selected:

1.  Highlight prerequisites.
2.  Highlight relevant downstream steps.
3.  De-emphasize unrelated nodes.
4.  Open the details drawer.

------------------------------------------------------------------------

# 9. Blockers & Next Actions

Never communicate a blocker only through red.

Example:

**BLOCKED**

Complete **Obtain PAN** before continuing.

\[View prerequisite\]

Always make the next action explicit:

### NEXT ACTION

**Obtain PAN**

Required before this step can proceed.

\[Open Step →\]

If multiple independent actions are available:

### READY TO DO

-   Obtain PAN
-   Prepare address proof

Do not invent ordering between independent steps.

------------------------------------------------------------------------

# 10. Details Drawer

Keep it slim: **280--320px desktop**.

Show:

-   Step title
-   Status
-   Overview
-   Requirements
-   Sources
-   Blockers
-   Next action
-   Primary action

Use tabs or expandable sections for deeper information.

The drawer must never overpower the graph.

------------------------------------------------------------------------

# 11. Evidence & Trust

Clearly distinguish:

**OFFICIAL**\
Directly supported by a government source.

**SECONDARY**\
Trusted non-government procedural source.

**COMMUNITY REPORTED**\
Citizen experience/report.

**UNVERIFIED**\
Not sufficiently verified.

Never make community information visually equivalent to official
requirements.

Source cards should show:

-   Source type
-   Title
-   Organization
-   Last reviewed
-   Verification status
-   Relevant excerpt if available
-   External link

------------------------------------------------------------------------

# 12. Forms & Validation

Use:

-   Labels above inputs
-   Helpful descriptions
-   Logical tab order
-   Clear validation
-   Sufficient input size

Do not use placeholder text as the only label.

Errors should explain the problem:

> **Location is required.**\
> Select the jurisdiction where you will complete this procedure.

Do not rely only on red borders.

------------------------------------------------------------------------

# 13. Loading, Empty & Error States

### Roadmap generation

``` text
✓ Understanding your task
✓ Identifying procedures
✓ Resolving dependencies
● Checking sources
○ Building roadmap
```

### Empty

**No saved roadmaps**

Your saved procedures will appear here.

\[Create New Task →\]

### Error

**We couldn't generate this roadmap.**

There isn't enough reviewed information for this procedure.

\[Try Another Task\]

### Unknown information

Use:

-   Not available
-   Not published
-   Needs verification

Never invent fees, requirements, processing times, or offices.

------------------------------------------------------------------------

# 14. Motion & Cognitive Accessibility

Keep animation subtle.

Support:

`prefers-reduced-motion`

Avoid:

-   Constant animations
-   Pulsing nodes
-   Decorative motion
-   Fast graph transitions

Use plain language, consistent terminology, short instructions, explicit
blockers, and clear progress.

Avoid unexplained abbreviations and dense paragraphs.

------------------------------------------------------------------------

# 15. Minimalist Rules

For every element, ask:

**Does this help the user complete the civic task?**

If not, remove it.

Prefer:

-   One primary action
-   Strong whitespace
-   Few containers
-   Restrained color
-   Progressive disclosure
-   Clear status labels

The final hierarchy should be:

**Current Step → Blocker → Next Action → Evidence**

The graph is the primary visual tool, but it must never be the only way
to understand the procedure.

------------------------------------------------------------------------

# 16. Final Checklist

-   [ ] One clear primary action
-   [ ] Minimal visual clutter
-   [ ] Strong heading hierarchy
-   [ ] WCAG 2.2 AA target
-   [ ] Keyboard accessible
-   [ ] Visible focus states
-   [ ] \~44px touch targets
-   [ ] Light and dark themes
-   [ ] No color-only status communication
-   [ ] React Flow graph
-   [ ] Checklist alternative
-   [ ] Accessible graph nodes
-   [ ] Clear blockers and next actions
-   [ ] Source provenance visible
-   [ ] Loading/empty/error states
-   [ ] Unknown information explicitly labeled
-   [ ] Reduced-motion support
-   [ ] Mobile-friendly details interaction
