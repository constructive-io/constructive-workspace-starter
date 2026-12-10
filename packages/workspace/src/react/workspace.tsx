import {
  Component,
  Suspense,
  useEffect,
  useRef,
  type CSSProperties,
  type ErrorInfo,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';

import {
  dispatchKey,
  keyOf,
  normalizeKey,
  type LayoutBounds,
} from '../keys.ts';
import type {
  Direction,
  LayoutNode,
  PaneNode,
  Size,
  TabsNode,
} from '../model.ts';
import { shownTab } from '../process.ts';
import type { WorkspaceStore } from '../store.ts';
import { useFocused, useWorkspace, WorkspaceProvider } from './context.tsx';

// The whole workspace. It draws the frame tree, the content where the frame
// says, and the overlay above. It has no chrome of its own: every bar,
// header and palette is a registered pane or pane frame.
export function Workspace({
  store,
  className,
  style,
}: {
  store: WorkspaceStore;
  className?: string;
  style?: CSSProperties;
}) {
  const workspace = useRef<HTMLDivElement>(null);
  return (
    <WorkspaceProvider store={store}>
      <Keys store={store} workspace={workspace} />
      <div
        ref={workspace}
        className={className}
        data-workspace=""
        style={{
          position: 'relative',
          display: 'flex',
          minHeight: 0,
          ...style,
        }}
      >
        <Frame store={store} />
        <Overlay store={store} />
      </div>
    </WorkspaceProvider>
  );
}

function Frame({ store }: { store: WorkspaceStore }) {
  const frame = useWorkspace((state) => state.frame);
  return <Node node={frame} store={store} />;
}

function Overlay({ store }: { store: WorkspaceStore }) {
  const overlay = useWorkspace((state) => state.overlay);
  const Presence = store.registry.motion?.Presence;
  const panes = overlay.map((pane) => (
    <Pane key={pane.id} pane={pane} store={store} />
  ));
  if (!Presence && !overlay.length) return null;
  return (
    <div
      data-workspace-overlay=""
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: overlay.length ? undefined : 'none',
      }}
    >
      {Presence ? <Presence layer="overlay">{panes}</Presence> : panes}
    </div>
  );
}

function sizeStyle(size: Size | undefined): CSSProperties {
  if (size === 'auto') return { flex: '0 0 auto' };
  if (size && 'fixed' in size) return { flex: `0 0 ${size.fixed}px` };
  return { flex: `${size?.flex ?? 1} 1 0`, minWidth: 0, minHeight: 0 };
}

function Node({
  node,
  store,
  direction,
  ref,
}: {
  node: LayoutNode;
  store: WorkspaceStore;
  direction?: Direction;
  ref?: Ref<HTMLDivElement>;
}) {
  // A hidden node stays mounted, so what it shows is there when it is back.
  const style: CSSProperties = {
    display: node.hidden ? 'none' : 'flex',
    ...sizeStyle(node.size),
  };
  const { NodeFrame, Presence } = store.registry.motion ?? {};
  const attrs = {
    'data-workspace-hidden': node.hidden ? '' : undefined,
    'data-workspace-split': node.type === 'split' ? node.direction : undefined,
    'data-workspace-tabs': node.type === 'tabs' ? node.id : undefined,
    'data-workspace-node':
      node.type === 'pane' || node.type === 'content' ? node.id : undefined,
    style: {
      ...style,
      flexDirection:
        node.type === 'split' ? node.direction : ('column' as const),
    },
    ref,
  };
  let body: ReactNode;
  if (node.type === 'split') {
    const children = node.children.map((child) => (
      <Node
        key={child.id}
        node={child}
        store={store}
        direction={node.direction}
      />
    ));
    body = Presence ? <Presence layer="layout">{children}</Presence> : children;
  } else if (node.type === 'tabs') {
    body = <Tabs tabs={node} store={store} />;
  } else if (node.type === 'content') {
    body = <Content store={store} />;
  } else {
    body = <Pane pane={node} store={store} />;
  }
  return NodeFrame ? (
    <NodeFrame {...attrs} node={node} direction={direction}>
      {body}
    </NodeFrame>
  ) : (
    <div {...attrs}>{body}</div>
  );
}

// Only the tab used last is drawn. The bar around it is registered.
function Tabs({ tabs, store }: { tabs: TabsNode; store: WorkspaceStore }) {
  const shown = useWorkspace((state) => shownTab(state, tabs));
  if (!shown) return null;
  const body = <Pane key={shown.id} pane={shown} store={store} />;
  const TabBar = store.registry.tabBar;
  if (!TabBar) return body;
  return (
    <TabBar tabs={tabs} shown={shown} store={store}>
      {body}
    </TabBar>
  );
}

function Content({ store }: { store: WorkspaceStore }) {
  const content = useWorkspace((state) => state.content);
  const Presence = store.registry.motion?.Presence;
  const empty = store.registry.empty;
  const body = content ? (
    <Node
      key={Presence ? `content:${content.id}` : undefined}
      node={content}
      store={store}
      direction="column"
    />
  ) : empty ? (
    <Pane
      key="empty"
      pane={{
        type: 'pane',
        id: 'empty',
        kind: empty,
        context: {},
        frame: 'none',
      }}
      store={store}
    />
  ) : null;
  return Presence ? <Presence layer="layout">{body}</Presence> : body;
}

function Pane({ pane, store }: { pane: PaneNode; store: WorkspaceStore }) {
  const focused = useFocused(pane.id);
  const definition = store.registry.panes.get(pane.kind);
  if (!definition)
    return (
      <div role="alert" data-workspace-missing={pane.kind}>
        There is no pane "{pane.kind}". The extension that has it is not
        installed.
      </div>
    );
  const frame = pane.frame ?? definition.frame ?? 'default';
  const PaneFrame =
    frame === 'none' ? undefined : store.registry.paneFrames.get(frame);
  const body = (
    <PaneBoundary pane={pane}>
      <Suspense fallback={null}>
        <definition.Visual pane={pane} focused={focused} store={store} />
      </Suspense>
    </PaneBoundary>
  );
  if (!PaneFrame) return body;
  return (
    <PaneFrame
      pane={pane}
      focused={focused}
      store={store}
      definition={definition}
    >
      {body}
    </PaneFrame>
  );
}

// A pane that throws takes down itself and nothing else.
class PaneBoundary extends Component<
  { pane: PaneNode; children: ReactNode },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      `Pane "${this.props.pane.id}" failed.`,
      error,
      info.componentStack
    );
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" data-workspace-failed={this.props.pane.id}>
        <p>This pane failed: {error.message}</p>
        <button type="button" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}

// 'mod+shift+k' against a key event. `mod` is Cmd on macOS, Ctrl elsewhere.
export function matchesKey(
  binding: string,
  event: KeyboardEvent,
  mac: boolean
) {
  return normalizeKey(binding, mac) === keyOf(event, mac);
}

// The only DOM in the hotkey model: a key press becomes a key string and
// is sent along the path (see keys.ts).
function Keys({
  store,
  workspace,
}: {
  store: WorkspaceStore;
  workspace: RefObject<HTMLDivElement | null>;
}) {
  useEffect(() => {
    const mac = /mac/i.test(navigator.platform);
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || workspace.current?.closest('[inert]'))
        return;
      // A bare key belongs to whatever field is being typed in.
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName));
      let nodes: Map<string, HTMLElement> | undefined;
      const layoutBounds = (id: string): LayoutBounds | undefined => {
        const root = workspace.current;
        if (!root) return;
        if (!nodes) {
          nodes = new Map();
          for (const node of root.querySelectorAll<HTMLElement>(
            '[data-workspace-node], [data-workspace-tabs]'
          )) {
            if (node.closest('[inert]')) continue;
            const id = node.dataset.workspaceNode ?? node.dataset.workspaceTabs;
            if (id && node.closest('[data-workspace]') === root)
              nodes.set(id, node);
          }
        }
        const rect = nodes.get(id)?.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0)
          return [rect.left, rect.top, rect.right, rect.bottom];
      };
      const result = dispatchKey(store, keyOf(event, mac), {
        typing,
        mac,
        layoutBounds,
      });
      if (result.defaultPrevented) event.preventDefault();
      for (const { command, error } of result.ran)
        if (error) console.error(`"${command}" refused: ${error.message}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, workspace]);
  return null;
}
