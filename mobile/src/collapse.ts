export const minimumCap = 200;

// Use the conversation viewport, excluding the composer and navigation.
export function previewCap(height: number) {
  return Math.round(Math.min(360, Math.max(minimumCap, height * 0.42)));
}

export const fade = 48;
export function needsToggle(height: number, cap: number) {
  return height > cap + fade;
}

// In an inverted list increasing the offset moves the row DOWN the screen.
// A short list may absorb part of the growth in its empty space.
export function anchoredOffset(offset: number, before: number, after: number, expanding: boolean) {
  return Math.max(0, offset + (expanding ? before : Math.max(0, before)) - after);
}
