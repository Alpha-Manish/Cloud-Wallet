import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible native <dialog> modal component following modern web standards.
 */
export default function Modal({ open, onClose, title, children, footer }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      onClose?.();
    };
    const handlePointerDown = (e) => {
      if (!open) return;
      const rect = dialog.getBoundingClientRect();
      const outside =
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom;
      if (outside) {
        dialog.close();
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('pointerdown', handlePointerDown);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, onClose]);

  return (
    <dialog
      ref={dialogRef}
      className="cw-dialog"
      aria-labelledby="cw-modal-title"
    >
      <div className="dialog-head">
        <h3 id="cw-modal-title" style={{ fontSize: '17px' }}>
          {title}
        </h3>
        <button
          type="button"
          className="icon-btn"
          style={{ inlineSize: '32px', blockSize: '32px' }}
          onClick={() => dialogRef.current?.close()}
          aria-label="Close dialog"
        >
          <X size={16} />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
      {footer && <div className="dialog-foot">{footer}</div>}
    </dialog>
  );
}
