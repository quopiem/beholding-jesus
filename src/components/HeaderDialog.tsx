import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface HeaderDialogProps {
  label: string;
  alignRight?: boolean;
  centered?: boolean;
  children: ReactNode;
  onClose: () => void;
}

// Native modal dialogs sit above the fixed header and keep focus inside the panel.
export function HeaderDialog({ label, alignRight, centered, children, onClose }: HeaderDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // A phone keyboard can shrink and offset the visible area without resizing the page.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!centered || !viewport) return;
    const dialog = ref.current!;
    const resize = () => {
      dialog.style.top = viewport.offsetTop + 'px';
      dialog.style.height = viewport.height + 'px';
    };
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    };
  }, [centered]);

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-0 w-full h-screen h-[100dvh] max-w-none max-h-none bg-transparent p-3 overflow-hidden backdrop:bg-black/45 open:flex flex-col"
      style={centered ? { justifyContent: 'center', alignItems: 'center' } : {
        paddingTop: 'max(env(safe-area-inset-top), min(4.5rem, 12vh))',
        paddingBottom: 'max(env(safe-area-inset-bottom), 0.75rem)'
      }}
    >
      <div className={`w-full max-w-[400px] min-h-0 flex flex-col rounded-2xl shadow-2xl ${alignRight ? 'ml-auto' : ''}`}>
        {children}
      </div>
    </dialog>,
    document.body
  );
}
