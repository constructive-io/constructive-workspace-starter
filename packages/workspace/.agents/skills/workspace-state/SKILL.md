---
name: workspace-state
description: How workspace state is shaped, read and changed - the layout tree, frame vs content vs overlay, focus, recent / active / target, selection, pane context, transient data, undo, and the React hooks. Use when reading or changing workspace state, writing a selector, or deciding where a pane should keep its data.
---

# Workspace state

One immutable object, held by one store. Source: `packages/workspace/src/model.ts` and `store.ts`.

```ts
type WorkspaceState = {
  frame: LayoutNode; // the chrome: any tree with one content node
  content: PaneNode | SplitNode | TabsNode | null; // what layouts replace; null when nothing is open
  overlay: readonly PaneNode[]; // panes drawn above everything
  focus: string | null; // the id of the pane in use
  recent: readonly string[]; // content pane ids, last used first (derived)
  active: string | null; // the pane followers show (derived)
  target: string | null; // where "open as a tab" lands (derived)
  selection: { [pane: string]: readonly string[] }; // what is selected in each pane
  frameName: string | null;
  layoutName: string | null;
  transient: { [extension: string]: JsonObject };
};
```

## The tree

Four node types, all with an `id` and an optional `size` (`flex(n)`, `fixed(px)` or `'auto'`):

- `pane`: `kind` (a registered pane name), `context` (its JSON), optional `title`, `frame`, `locked`, and `follow`, `targetable`, `link` (see `workspace-processes`).
- `split`: `direction` (`row` or `column`) and `children`.
- `tabs`: `children`, all panes, one shown at a time. Only in `content`.
- `content`: where a frame shows the content. Only in `frame`.

Build trees with `pane()`, `row()`, `column()`, `tabs()`, `content()`. They make drafts without ids; `withIds(draft, idsIn(state))` gives readable ids (`editor`, `editor-2`) that are unique across frame, content and overlay.

`frame` and `content` are separate so that switching layout never removes chrome, and switching frame never touches the panes.

## Where a pane keeps data

| Data                                                                 | Where                                             | Saved | Undone |
| -------------------------------------------------------------------- | ------------------------------------------------- | ----- | ------ |
| What defines the pane (a file path, a query, a count)                | `pane.context`                                    | yes   | yes    |
| Shared by an extension, not worth saving (an error message, a draft) | `state.transient[extensionId]` via `setTransient` | no    | no     |
| Purely visual (hover, an open menu)                                  | `useState` in the component                       | no    | no     |

| What is selected in the pane | `state.selection[pane.id]` via `workspace.select` | yes | no |

Context is plain JSON. No functions, class instances, Dates or Maps.

## Changing state

`store.update(change, options?)` is the only way. `change` gets the state and returns the next one; returning the same object changes nothing and tells no listener.

```ts
store.update((state) => ({
  ...state,
  content: updateNode(state.content, id, (node) => ({ ...node, title: 'New' })),
}));
// The same for one pane, typed by its context:
store.update((state) =>
  updatePane<NoteContext>(state, id, (pane) => ({
    ...pane,
    context: { ...pane.context, text },
  }))
);
```

- Never mutate. `updateNode` returns a new tree, drops a node when the change returns `null`, and collapses a split or tabs left with one child.
- `{ history: false }` keeps a change out of undo. Use it for focus, overlays and transient data.
- Components and other extensions do not call `update` directly: they run a command (see the `workspace-commands` skill), so every change has a name.

- `recent`, `active` and `target` are derived after every change by `settle` and cannot be set. Set `content` and `focus`; the rest follows. See `workspace-processes`.

Undo restores `frame`, `content`, `frameName`, `layoutName`, `focus` and `recent`. It clears the overlay and leaves `selection` and `transient` alone.

## Reading state in React

From `@constructive-workspace/core/react`. All are built on `useSyncExternalStore`, so they are safe with concurrent rendering and Strict Mode.

```tsx
const focus = useWorkspace((state) => state.focus);
const ids = useWorkspace(
  (s) => panesIn(s.content).map((p) => p.id),
  shallowEqual
);
const pane = usePane(id);
const focused = useFocused(id);
const active = useActive(); // the active pane; useTarget() for the target
const { leader, selection } = useFollowed(id); // the process a pane shows
const selected = useSelection(id);
const run = useCommand(); // or useCommand(definition), typed
const store = useWorkspaceStore();
```

A selector returns something kept in the state, or a primitive. One that returns a new object or array on every call (`(s) => ({ a: s.focus })`, `(s) => allPanes(s)`) re-renders forever unless it is given an equality as the second argument: `shallowEqual` for a flat object or array, or your own.

A pane's `Visual` is given `pane`, `focused` and `store` as props and usually needs no hook.

## Outside React

`store.getState()`, `store.subscribe(listener)`, `store.run(command, args)`, `runLine(store, text)`. The store has no React dependency; `@constructive-workspace/core` can be used without it.

## Saving

The state is JSON: save `store.getState()` without `overlay` and `transient`, and pass it back as `createWorkspaceStore({ extensions, state })`. Missing state fields get defaults and derived fields are rebuilt. A missing or invalid saved frame falls back to the configured frame without replacing valid saved content. If the saved content tree is invalid, the configured frame and layout are used instead. A saved pane whose extension is no longer installed renders a notice in its place; it is not removed.
