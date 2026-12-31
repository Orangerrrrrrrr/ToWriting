import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ModalShellProps {
  /** Custom dialog width (e.g. 680, 900, '980px'). */
  width?: number | string;
  /** Custom max height (defaults to tokens.css 88vh). */
  maxHeight?: string;
  /** Accessible dialog label. */
  ariaLabel?: string;
  /** Called after the exit animation finishes. */
  onClose: () => void;
  /** Render prop receives requestClose so header/footer buttons trigger the exit animation too. */
  children: (requestClose: () => void) => React.ReactNode;
}

const EXIT_MS = 165;

/**
 * Shared accessible modal container with crisp enter/exit animations,
 * subtle backdrop blur, Escape-to-close, and prefers-reduced-motion fallback.
 */
export const ModalShell: React.FC<ModalShellProps> = ({
  width,
  maxHeight,
  ariaLabel,
  onClose,
  children,
}) => {
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      onCloseRef.current();
      return;
    }

    setClosing(true);
    timerRef.current = window.setTimeout(() => {
      onCloseRef.current();
    }, EXIT_MS);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [requestClose]);

  const panelStyle: React.CSSProperties = {};
  if (width !== undefined) panelStyle.width = width;
  if (maxHeight !== undefined) panelStyle.maxHeight = maxHeight;

  const content = (
    <div
      className={`tw-modal-backdrop ${closing ? 'is-closing' : ''}`}
      onClick={requestClose}
      role="presentation"
    >
      <div
        className={`tw-modal ${closing ? 'is-closing' : ''}`}
        style={panelStyle}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
      >
        {children(requestClose)}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
