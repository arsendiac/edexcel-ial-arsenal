# Mobile Beta simulation drawer recipe

Use the approved d-Block Stock / Notebook drawer at `6fc246b` as the reference. Apply the recipe to **one lab at a time**, only to panels that already slide up on phones in **New (Beta)**. This is a rollout template, not a claim that other labs already use it. Keep Classic, tablet, desktop, Practice, and existing inline content unchanged.

## Wire one shell

1. List the mode's actual drawer panes and give each a stable ID, label, and icon. Keep the live stage outside the drawer. Keep controls, charts, and any results/help sections in their established order and preserve their state. If a mode has no slide-up panel, do not add one.
2. Reuse `src/components/ui/BottomDrawer.svelte` with `snapPoints` and `external: { id, title, compactHeight, showDock: true, persistentDock: true }`. Use unique IDs and measure a usable compact height for portrait, short landscape, and safe-area insets. Add `preservePanes: true` when filters or search state must survive a peer switch. Add `keepMountedForPartDrag: true` only when physical item placement must suspend the drawer without removing its drag source. The component imports `src/styles/sim-persistent-drawer.css` and owns the shared geometry, scroll/snap retention, and `.drawer-peer-enter` effect. Keep d-Block list-specific padding local; do not copy it or add a second sheet/focus trap.
3. Render **one centered, fixed pill** for the existing pane(s), 12px above the bottom safe-area inset. It stays in exactly the same place open or closed. Tap a pane to open, tap the active pane to close, and tap a peer to switch within the same sheet. Do not add a Stage tab, arrow, or duplicate pane tabs. Put a finger-following grip at the top; swiping down past compact closes. Keep an explicit Done control for a single-panel drawer; its one launcher does not need a tab strip.
4. Preserve the current compact/expanded stop on a peer switch, and restore each pane's own scroll offset on return. Keep shell position and stage steady. Use the same subtle **0.45s incoming-content effect** in either direction; scrolling itself must not animate. With reduced motion, switch directly.
5. Measure the real pill and morph its corners into one 24px rounded rectangle, not a circle or a clipped frame. Match d-Block's 0.36s settle; fade in the continuous outline over 0.13s only after settling, and don't replay it on peer switches. When open, extend the lower lip **4px** below the dock; close it flush again. Keep the backdrop transparent and the stage visually still. Let the drawer body scroll without a visible scrollbar; reserve enough bottom/safe-area padding for the last row to clear the pill and lip.

## Preserve lab-specific behavior

- **Carbon / Circuit:** Carbon’s Compounds/Reagents navigation in Lab and Synthesis is the paired-pane opt-in example for this shared implementation; d-Block’s Stock/Notebook remains the visual reference. Leave the drop target usable. A successful placement closes the drawer; a canceled/failed placement restores the previous pane, snap, and scroll. Do not remount the drag source, circuit board, or stage.
- **Graph Lab:** Keep the existing keyboard viewport handling and equation draft. Close the sheet before showing the independent Functions Guide; do not stack traps.
- **Wave / Kinetics:** Keep live stages, charts, practical results, and existing Learn siblings mounted and in order. Do not move or duplicate live nodes merely to fit another shell.

## Before calling a lab ready

- Test the actual mode at a narrow portrait size and short landscape, including a safe-area inset. Confirm the pill stays fixed, the bottom seam does not gap, the lip returns flush, both snap stops are useful, and the last row is reachable without a scrollbar.
- Tap open, tap active to close, switch peers in both directions, then drag the grip up/down/closed. Check steady stage geometry, preserved snap and scroll on peer switches, symmetric incoming motion, and immediate reduced-motion behavior.
- Verify touch opens without a keyboard-style focus ring or accidental text focus. Verify keyboard entry focuses the grip, Escape/Done closes, and focus returns to the original launcher. Verify hit targets below and above the sheet behave as intended, with only one active focus scope.
- Exercise the relevant lab exception, then spot-check untouched Practice/inline and Classic/desktop behavior. Record which modes and device sizes passed; keep real iPhone Safari checks explicit if only emulation was used.
