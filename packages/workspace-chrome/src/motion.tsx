'use client';

import { transitions, variants } from '@constructive-io/ui';
import type {
  LayoutNodeFrameProps,
  WorkspaceMotion,
} from '@constructive-workspace/core';
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from 'motion/react';
import type { ComponentProps } from 'react';

const instant = { duration: 0 };

export function usePresenceMotion(preset: keyof typeof variants) {
  const reduced = useReducedMotion();
  const { initial, animate, exit } = variants[preset];
  return {
    initial: reduced ? (false as const) : initial,
    animate,
    exit: reduced ? undefined : { ...exit, transition: transitions.exit },
    transition: reduced ? instant : transitions.enterExit,
  };
}

function Presence({
  children,
  layer,
}: ComponentProps<WorkspaceMotion['Presence']>) {
  return (
    <AnimatePresence
      initial={false}
      mode={layer === 'layout' ? 'popLayout' : 'sync'}
    >
      {children}
    </AnimatePresence>
  );
}

function NodeFrame({
  children,
  node,
  direction,
  style,
  ...props
}: LayoutNodeFrameProps) {
  const present = useIsPresent();
  const paneMotion = usePresenceMotion('fadeSlideUp');
  if (
    node.type === 'pane' &&
    node.frame === 'drawer' &&
    typeof node.size === 'object' &&
    'fixed' in node.size &&
    direction === 'column'
  ) {
    return (
      <DrawerFrame
        {...props}
        style={style}
        height={node.size.fixed}
        hidden={node.hidden}
      >
        {children}
      </DrawerFrame>
    );
  }
  const frameStyle = { ...style, position: 'relative' as const };
  if (node.type === 'content' || (node.type === 'pane' && node.locked)) {
    return (
      <div {...props} style={frameStyle}>
        {children}
      </div>
    );
  }
  return (
    <motion.div
      {...props}
      {...paneMotion}
      inert={!present || node.hidden}
      style={frameStyle}
    >
      {children}
    </motion.div>
  );
}

function DrawerFrame({
  height,
  hidden,
  children,
  style,
  ...props
}: Pick<LayoutNodeFrameProps, 'children' | 'ref' | 'style'> & {
  height: number;
  hidden?: boolean;
}) {
  const reduced = useReducedMotion();
  const present = useIsPresent();
  return (
    <motion.div
      {...props}
      inert={hidden || !present}
      initial={false}
      animate={{ height: hidden ? 0 : height }}
      exit={{ height: 0, transition: reduced ? instant : transitions.exit }}
      transition={reduced ? instant : transitions.panel}
      style={{
        ...style,
        display: 'flex',
        flex: '0 0 auto',
        justifyContent: 'flex-end',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', flex: `0 0 ${height}px`, minHeight: 0 }}>
        {children}
      </div>
    </motion.div>
  );
}

export const workspaceMotion: WorkspaceMotion = { Presence, NodeFrame };
