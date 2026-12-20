# BottomDrawer

The phone pattern (≤760px): a floating dock opens a glass bottom sheet, so items and their drop target are never a scroll apart.

- **Dock:** a floating glass pill at the bottom (safe-area aware) with one button per pane and an optional count; the button for the *next needed* item gets `.nudge` (accent fill + soft pulse).
- **Sheet:** glass, `--r-xl` top corners, up to 76svh; a grab handle, a segmented pane switch, a short mono tip and Done; panes scroll inside it. Close by swipe-down (>80px), Done, the backdrop or Esc.
- **Behaviour:** tapping a card adds it and closes the sheet; starting a long-press drag slides it away fast so the target shows. The page behind doesn't scroll while it's open.
- Use `Playground.drawer({dock, sheet, backdrop})` → `{open(pane), close(fast)}`; move the desktop side-list content into the panes at the breakpoint.

- **Beta phone pilot (Carbon Alchemy):** this same Arsenal sheet opens at a compact stop of up to 496px and can expand to 97% of the viewport. Drag the handle/header or tap the handle to change stops. Scroll the inventory normally. Drag down past compact, tap Done or the backdrop, or press Esc to close. A canceled item drag restores the same stop and pane; a successful drop keeps the sheet closed. Classic and desktop keep their previous behavior.
