import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ICONS, type IconName } from '../lib/androidIcons';
import { uiActions } from '../lib/store';
import { PRIORITY_COLORS, colorHex } from '../lib/themes';
import type { Priority } from '../lib/types';

// ------------------------------------------------------------------ icons

export type { IconName };

/** Icons are the vector drawables recovered from the APK (see scripts/gen-icons.mjs). */
export function Icon({ name, size = 24, className, style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  const { vb, paths } = ICONS[name];
  return (
    <svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="currentColor" className={className} style={style} aria-hidden="true">
      {paths.map(([d, eo], i) => (
        <path key={i} d={d} fillRule={eo ? 'evenodd' : undefined} />
      ))}
    </svg>
  );
}

// ------------------------------------------------------------------ small pieces

/** Round task checkbox; ring color follows priority. */
export function TaskCheck({ priority, checked, onChange, label = 'Concluir tarefa' }: { priority: Priority; checked: boolean; onChange: () => void; label?: string }) {
  const c = PRIORITY_COLORS[priority];
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`task-check${checked ? ' checked' : ''}`}
      style={{ '--ring': c.main, '--ring-soft': c.soft } as CSSProperties}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
    >
      <Icon name="check" size={12} />
    </button>
  );
}

export function ColorDot({ color, size = 10 }: { color: string; size?: number }) {
  return <span className="color-dot" style={{ background: colorHex(color), width: size, height: size }} />;
}

export function Button({ variant = 'ghost', className = '', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'quiet' }) {
  return <button type="button" {...rest} className={`btn btn-${variant} ${className}`} />;
}

// ------------------------------------------------------------------ overlays
// Every overlay is a bottom sheet inside the phone-width column (see .modal / .popover in base.css).

export function Modal({ onClose, children, label, className = '' }: { onClose: () => void; children: ReactNode; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className={`modal ${className}`}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Bottom-sheet popover. `anchor` is the element that opened it: presses on it are not treated as outside clicks.
 * Closes on outside press or Escape.
 */
export function Popover({ anchor, onClose, children, className = '', label = 'Opções' }: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      // Clicks inside another portal (nested popover/modal) must not close this one.
      if ((t as HTMLElement).closest?.('.popover, .modal')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <>
      <div className="sheet-backdrop" onMouseDown={onClose} />
      <div ref={ref} role="dialog" aria-label={label} className={`popover as-sheet ${className}`}>
        {children}
      </div>
    </>,
    document.body,
  );
}

export interface MenuItem {
  label: string;
  icon?: IconName;
  onClick?: () => void;
  danger?: boolean;
  checked?: boolean;
  divider?: boolean;
  disabled?: boolean;
  /** Small right-aligned hint, e.g. a shortcut. */
  hint?: string;
}

export function Menu({ anchor, onClose, items, label = 'Menu' }: { anchor: HTMLElement | null; onClose: () => void; items: MenuItem[]; label?: string }) {
  return (
    <Popover anchor={anchor} onClose={onClose} className="menu" label={label}>
      <ul className="menu-list" role="menu">
        {items.map((it, i) =>
          it.divider ? (
            <li key={i} className="menu-divider" role="separator" />
          ) : (
            <li key={i} role="none">
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                className={`menu-item${it.danger ? ' danger' : ''}`}
                onClick={() => {
                  onClose();
                  it.onClick?.();
                }}
              >
                {it.icon ? <Icon name={it.icon} size={16} /> : <span className="menu-icon-gap" />}
                <span className="menu-label">{it.label}</span>
                {it.hint && <span className="menu-hint">{it.hint}</span>}
                {it.checked && <Icon name="check" size={15} />}
              </button>
            </li>
          ),
        )}
      </ul>
    </Popover>
  );
}

// ------------------------------------------------------------------ confirm dialog

interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

let confirmSetter: ((r: ConfirmRequest | null) => void) | null = null;

/** Promise-based confirm. Requires <ConfirmHost /> mounted once (App does this). */
export function confirmDialog(req: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  if (confirmSetter) confirmSetter({ ...req, resolve });
  else resolve(window.confirm(req.title));
  return promise;
}

export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  useEffect(() => {
    confirmSetter = setReq;
    return () => {
      confirmSetter = null;
    };
  }, []);
  if (!req) return null;
  const done = (ok: boolean) => {
    req.resolve(ok);
    setReq(null);
  };
  return (
    <Modal onClose={() => done(false)} label={req.title}>
      <div className="dialog-body">
        <h2 className="dialog-title">{req.title}</h2>
        {req.message && <p className="dialog-text">{req.message}</p>}
      </div>
      <div className="dialog-actions">
        <Button variant="quiet" onClick={() => done(false)}>Cancelar</Button>
        <Button variant={req.danger ? 'danger' : 'primary'} onClick={() => done(true)} autoFocus>{req.confirmLabel ?? 'Confirmar'}</Button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ hooks

/** Returns [element, ref callback] so popovers can anchor to the button that opened them. */
export function useAnchor(): [HTMLElement | null, (el: HTMLElement | null) => void] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  return [el, setEl];
}

// ------------------------------------------------------------------ app bar

/** Top bar shared by every screen: hamburger (opens the navigation drawer) or back arrow, title, optional subtitle and actions. */
export function AppBar({ title, subtitle, icon, back, actions }: { title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; back?: () => void; actions?: ReactNode }) {
  return (
    <header className="appbar">
      {back ? (
        <button type="button" className="icon-btn" aria-label="Voltar" onClick={back}><Icon name="arrow-left" size={22} /></button>
      ) : (
        <button type="button" className="icon-btn" aria-label="Abrir menu" onClick={() => uiActions.setSidebar(true)}><Icon name="menu" size={22} /></button>
      )}
      <div className="appbar-title">
        <h1>{icon}{title}</h1>
        {subtitle ? <div className="appbar-sub">{subtitle}</div> : null}
      </div>
      {actions ? <div className="appbar-actions">{actions}</div> : null}
    </header>
  );
}
