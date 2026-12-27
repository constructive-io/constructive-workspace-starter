'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { animate, useReducedMotion } from 'motion/react';
import {
  GripHorizontal,
  PanelRight,
  PictureInPicture2,
  Pin,
  PinOff,
  X,
} from 'lucide-react';
import { Button } from '@constructive-io/ui/button';
import {
  allPanes,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';
import {
  isFloatingCardOpen,
  isFloatingPinnedShown,
  mixRect,
  rectOf,
  useFloatingWindow,
  type FloatingRect,
  type FloatingWindowStore,
} from './floating-window-store.ts';

export {
  createFloatingWindowStore,
  floatingRoomFitsPatch,
  isFloatingCardOpen,
  isFloatingPinnedShown,
  mixRect,
  rectOf,
  useFloatingWindow,
  type FloatingFlight,
  type FloatingOffset,
  type FloatingRect,
  type FloatingWindowMode,
  type FloatingWindowState,
  type FloatingWindowStore,
  type FloatingWindowStoreOptions,
} from './floating-window-store.ts';

const DEFAULT_DOCK_ZONE_WIDTH = 240;
const DRAG_THRESHOLD_PX = 4;

export type FloatingWindowProps = {
  store: FloatingWindowStore;
  title: string;
  subtitle?: string;
  icon?: ComponentType<{ className?: string }>;
  /** Extra actions rendered in the floating window header before pin/dock/close. */
  headerActions?: ReactNode;
  /** Whether docking into the workspace is available (default true). */
  canDock?: boolean;
  /** Width in px from the right viewport edge that activates the dock drop zone. */
  dockZoneWidth?: number;
  /** Optional callback invoked when the user docks via button or drag-to-dock. */
  onDock?: () => void;
  /** Optional anchor element used to position the floating card initially. */
  anchorRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  children: ReactNode;
};

/**
 * Constructive Desktop's floating/pinned/dockable window surface, ported to
 * Constructive Workspace V2. Supports popover, pinned free-drag, drag-to-dock
 * with a right-edge drop zone, and smooth dock/undock flight transitions.
 */
export function FloatingWindow({
  store,
  title,
  subtitle,
  icon: Icon,
  headerActions,
  canDock = true,
  dockZoneWidth = DEFAULT_DOCK_ZONE_WIDTH,
  onDock,
  anchorRef,
  className,
  children,
}: FloatingWindowProps) {
  const state = useFloatingWindow(store);
  const open = isFloatingCardOpen(state);
  const pinned = isFloatingPinnedShown(state);
  const dockable = canDock && Boolean(onDock);
  const cardRef = useRef<HTMLDivElement>(null);
  const [dragDelta, setDragDelta] = useState<{ x: number; y: number } | null>(
    null
  );
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
    overDock: boolean;
  } | null>(null);
  const [anchorPos, setAnchorPos] = useState<{
    right: number;
    top?: number;
    bottom?: number;
  }>({
    right: 16,
    top: 52,
  });

  // Measure anchor when opening, flipping above the trigger if it sits near the bottom edge.
  useLayoutEffect(() => {
    if (!open || !anchorRef?.current) return;
    const rect = anchorRef.current.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    const cardWidth = Math.min(384, Math.max(240, window.innerWidth - 24));
    const right = Math.max(
      12,
      Math.min(
        window.innerWidth - cardWidth - 12,
        Math.round(window.innerWidth - rect.right)
      )
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    if (spaceBelow < 300 && spaceAbove > spaceBelow) {
      setAnchorPos({
        right,
        bottom: Math.max(12, Math.round(window.innerHeight - rect.top + 8)),
      });
    } else {
      setAnchorPos({
        right,
        top: Math.max(12, Math.round(rect.bottom + 8)),
      });
    }
  }, [open, anchorRef]);

  // Outside click closes popover mode, never pinned mode.
  useEffect(() => {
    if (!open || pinned) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (cardRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      if (target.closest?.('[data-floating-trigger="true"]')) return;
      store.closePopover();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, pinned, anchorRef, store]);

  // Escape cancels an active drag or closes an unpinned popover.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (dragRef.current) {
        event.preventDefault();
        dragRef.current = null;
        setDragDelta(null);
        store.setDropping(false);
        return;
      }
      if (!pinned) {
        event.preventDefault();
        store.closePopover();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pinned, store]);

  const handleDock = useCallback(() => {
    if (!dockable || !onDock) return;
    const from = rectOf(cardRef.current);
    onDock();
    store.dock(from);
  }, [dockable, onDock, store]);

  const onHeaderPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-no-drag]')) {
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      overDock: false,
    };
  };

  const onHeaderPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.active = true;
    }
    setDragDelta({ x: dx, y: dy });
    const overDock =
      dockable &&
      state.roomFits &&
      event.clientX >= window.innerWidth - dockZoneWidth;
    if (overDock !== drag.overDock) {
      drag.overDock = overDock;
      store.setDropping(overDock);
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const wasActive = drag.active;
    const wasOverDock = drag.overDock;
    setDragDelta(null);
    store.setDropping(false);
    if (cancelled || !wasActive) return;
    if (wasOverDock && dockable) {
      handleDock();
      return;
    }
    // Keep the dragged offset and auto-pin so the user's positioned window stays put.
    const nextOffset = {
      x: state.offset.x + dx,
      y: state.offset.y + dy,
    };
    if (!pinned) store.pin();
    store.setOffset(nextOffset);
  };

  const tx = state.offset.x + (dragDelta?.x ?? 0);
  const ty = state.offset.y + (dragDelta?.y ?? 0);

  return (
    <>
      <FloatingWindowDropZone visible={state.dropping} />
      <FloatingWindowFlight store={store} />
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <section
            ref={cardRef}
            role="dialog"
            aria-label={title}
            data-floating-window="true"
            data-floating-mode={state.mode}
            style={{
              right: `${anchorPos.right}px`,
              ...(anchorPos.top !== undefined
                ? { top: `${anchorPos.top}px` }
                : {}),
              ...(anchorPos.bottom !== undefined
                ? { bottom: `${anchorPos.bottom}px` }
                : {}),
              transform:
                tx !== 0 || ty !== 0
                  ? `translate3d(${tx}px, ${ty}px, 0)`
                  : undefined,
            }}
            className={`fixed z-40 flex max-h-[min(36rem,calc(100dvh-5rem))] w-[min(24rem,calc(100dvw-2rem))] flex-col overflow-hidden rounded-xl border border-border/80 bg-card text-foreground shadow-2xl ${dragDelta ? 'select-none shadow-2xl ring-2 ring-primary/30' : ''} ${className ?? ''}`}
          >
            <header
              onPointerDown={onHeaderPointerDown}
              onPointerMove={onHeaderPointerMove}
              onPointerUp={(event) => finishDrag(event, false)}
              onPointerCancel={(event) => finishDrag(event, true)}
              className="flex h-10 shrink-0 cursor-grab items-center gap-2 border-b border-border/60 bg-sidebar/70 px-3 active:cursor-grabbing"
            >
              <GripHorizontal
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground/70"
              />
              {Icon && (
                <Icon className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <div className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">
                  {title}
                </span>
                {subtitle && (
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {subtitle}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-0.5" data-no-drag>
                {headerActions}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={pinned ? 'Unpin floating window' : 'Pin floating window'}
                  aria-pressed={pinned}
                  onClick={() => (pinned ? store.unpin() : store.pin())}
                  className={`size-6 rounded-md ${pinned ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {pinned ? (
                    <PinOff className="size-3.5" />
                  ) : (
                    <Pin className="size-3.5" />
                  )}
                </Button>
                {dockable && state.roomFits && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Dock window to workspace"
                    onClick={handleDock}
                    className="size-6 rounded-md text-muted-foreground hover:text-foreground"
                  >
                    <PanelRight className="size-3.5" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close floating window"
                  onClick={() => store.close()}
                  className="size-6 rounded-md text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
              {children}
            </div>
          </section>,
          document.body
        )}
    </>
  );
}

/** Right-edge translucent drop-zone ghost shown while dragging a floating window toward the dock edge. */
export function FloatingWindowDropZone({ visible }: { visible: boolean }) {
  if (!visible || typeof document === 'undefined') return null;
  return createPortal(
    <div
      aria-hidden="true"
      data-floating-drop-zone="true"
      className="pointer-events-none fixed bottom-3 right-3 top-12 z-30 flex w-72 items-center justify-center rounded-xl border-2 border-dashed border-primary/60 bg-primary/10 backdrop-blur-[2px] transition-opacity"
    >
      <span className="rounded-md bg-background/90 px-2.5 py-1 text-xs font-medium text-primary shadow-xs">
        Drop to dock in workspace
      </span>
    </div>,
    document.body
  );
}

/** Animated rect flight ghost when docking or undocking a FloatingWindow. */
function FloatingWindowFlight({ store }: { store: FloatingWindowStore }) {
  const { flight } = useFloatingWindow(store);
  const reducedMotion = useReducedMotion();
  const [rect, setRect] = useState<FloatingRect | null>(null);

  useEffect(() => {
    if (!flight) {
      setRect(null);
      return;
    }
    if (reducedMotion) {
      store.land(flight.id);
      return;
    }
    const target: FloatingRect =
      flight.target ??
      (flight.to === 'dock'
        ? {
            left: Math.max(12, window.innerWidth - 360),
            top: 48,
            width: 348,
            height: Math.max(240, window.innerHeight - 60),
          }
        : {
            left: Math.max(12, window.innerWidth - 400),
            top: 52,
            width: 384,
            height: 460,
          });
    setRect(flight.from);
    const controls = animate(0, 1, {
      duration: 0.22,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setRect(mixRect(flight.from, target, latest)),
      onComplete: () => store.land(flight.id),
    });
    return () => controls.stop();
  }, [flight, reducedMotion, store]);

  if (!flight || !rect || typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-hidden="true"
      data-floating-flight={flight.to}
      style={{
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      }}
      className="pointer-events-none fixed z-50 rounded-xl border border-primary/40 bg-card/80 shadow-xl backdrop-blur-xs"
    />,
    document.body
  );
}

export type FloatingWindowTriggerProps = {
  store: FloatingWindowStore;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  badge?: number | string;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
  /** Invoked when toggling a docked window back open into the workspace. */
  onDock?: () => void;
  /** Invoked when toggling an already-docked workspace pane closed/undocked. */
  onUndock?: () => void;
  className?: string;
};

/** Compact button for top bars or toolbars that opens/toggles a FloatingWindow. */
export function FloatingWindowTrigger({
  store,
  label,
  icon: Icon = PictureInPicture2,
  badge,
  buttonRef,
  onDock,
  onUndock,
  className,
}: FloatingWindowTriggerProps) {
  const state = useFloatingWindow(store);
  const active =
    isFloatingCardOpen(state) || (state.mode === 'docked' && state.dockedVisible);

  const handleClick = () => {
    if (state.mode === 'docked' && state.roomFits) {
      if (state.dockedVisible) {
        if (onUndock) {
          onUndock();
          store.undock();
        }
        return;
      }
      if (onDock) {
        onDock();
        store.setDockedVisible(true);
      } else {
        store.undock();
      }
      return;
    }
    store.toggle();
  };

  return (
    <Button
      ref={buttonRef}
      variant="ghost"
      size="sm"
      data-floating-trigger="true"
      aria-label={label}
      aria-pressed={active}
      onClick={handleClick}
      className={`h-7 gap-1.5 rounded-lg px-2 text-xs ${active ? 'bg-primary/12 text-foreground' : 'text-muted-foreground hover:text-foreground'} ${className ?? ''}`}
    >
      <Icon className="size-3.5" />
      <span>{label}</span>
      {badge !== undefined && badge !== 0 && (
        <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-medium text-primary">
          {badge}
        </span>
      )}
    </Button>
  );
}

/** Header action for a docked Workspace pane to undock it back into a pinned FloatingWindow. */
export function FloatingWindowDockedControls({
  store,
  onUndock,
  paneRef,
}: {
  store: FloatingWindowStore;
  onUndock?: () => void;
  paneRef?: React.RefObject<HTMLElement | null>;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Float window"
      onClick={() => {
        const from = rectOf(paneRef?.current ?? null);
        store.undock(from);
        onUndock?.();
      }}
      className="size-6 rounded-md text-muted-foreground hover:text-foreground"
    >
      <PictureInPicture2 className="size-3.5" />
    </Button>
  );
}

/**
 * Connects a FloatingWindowStore to a registered Workspace pane kind so docking
 * opens the pane inside the Workspace layout tree and undocking closes it back
 * into a pinned floating window.
 */
export function useWorkspaceFloatingPane(
  floatingStore: FloatingWindowStore,
  workspaceStore: WorkspaceStore,
  paneKind: string
) {
  const dockedPaneId = useWorkspace((state) => {
    for (const pane of allPanes(state)) {
      if (pane.kind === paneKind) return pane.id;
    }
    return null;
  });

  useEffect(() => {
    floatingStore.setDockedVisible(dockedPaneId !== null);
  }, [dockedPaneId, floatingStore]);

  const dockToWorkspace = useCallback(() => {
    if (!dockedPaneId) {
      workspaceStore.run('workspace.open', { kind: paneKind });
    }
  }, [dockedPaneId, workspaceStore, paneKind]);

  const undockFromWorkspace = useCallback(() => {
    if (dockedPaneId) {
      workspaceStore.run('workspace.close', { id: dockedPaneId });
    }
  }, [dockedPaneId, workspaceStore]);

  return {
    dockedPaneId,
    dockToWorkspace,
    undockFromWorkspace,
  };
}
