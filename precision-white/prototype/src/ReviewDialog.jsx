import React, { useEffect, useRef } from 'react';

// Native dialog supplies focus containment, Escape and focus restoration.
export function ReviewDialog({ children, onClose, busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const element = ref.current;
    const previous = document.activeElement;
    element.showModal();
    element.querySelector('textarea, input')?.focus();
    return () => { element.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className="modal review-dialog" aria-labelledby="review-dialog-title" aria-describedby="review-dialog-description" aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    {children}
  </dialog>;
}
