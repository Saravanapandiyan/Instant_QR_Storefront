import type React from 'react';

/**
 * Spread on a pop-up's dark background (the element that covers the page):
 *   <div className="fixed inset-0 ..." {...closeOnBackdrop(onClose)}>
 * A click on the background itself closes the pop-up. Clicks inside the pop-up never do, and
 * neither does a press that started inside (for example selecting text and letting go outside).
 * Pass `enabled = false` while something is being saved or paid, so it cannot be closed half way.
 */
export function closeOnBackdrop(onClose: () => void, enabled = true) {
  let pressedOnBackground = false;
  return {
    onMouseDown: (e: React.MouseEvent) => {
      pressedOnBackground = e.target === e.currentTarget;
    },
    onClick: (e: React.MouseEvent) => {
      const close = enabled && pressedOnBackground && e.target === e.currentTarget;
      pressedOnBackground = false;
      if (close) onClose();
    },
  };
}
