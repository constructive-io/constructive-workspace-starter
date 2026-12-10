export type ProgressiveWidth =
  | number
  | 'intrinsic'
  | 'flex'
  | { preferred: number | 'intrinsic' | 'flex'; min?: number; max?: number };

export type ProgressiveCardPolicy = {
  width?: ProgressiveWidth;
  /** Keep this card in Position 2 while descendants open. Nearest pin wins. */
  pin?: boolean;
  /** Width of this card's exposed edge, in CSS pixels. Zero skips it. */
  peek?: number;
  layout?: 'stack' | 'breakout';
  mount?: 'virtualize' | 'keep-alive';
  motion?: 'default' | 'none';
  backdrop?: 'none' | 'dim' | 'viewport-dim';
};

export type ProgressiveCardRule = {
  when: { parent?: string; child?: string };
  policy: ProgressiveCardPolicy;
};

export type ProgressiveCardDefinition = {
  id: string;
  policy?: ProgressiveCardPolicy;
  rules?: readonly ProgressiveCardRule[];
};

export type ProgressiveRole = 'position-1' | 'position-2' | 'peek-1' | 'peek-2';

export type ProgressiveLayoutOptions = {
  peek1?: number;
  peek2?: number;
  gap?: number;
  keepAliveLimit?: number;
  defaultPolicy?: ProgressiveCardPolicy;
};

export type ProgressivePlacement = {
  role: ProgressiveRole;
  /** Distance from the right edge of the stack host to this card's left edge. */
  offset: number;
  width: number;
  exposed: number;
  layer: number;
};

const finite = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) ? Math.max(0, value) : fallback;

function widthBounds(policy: ProgressiveWidth = 360, intrinsic?: number) {
  const config = typeof policy === 'object' ? policy : { preferred: policy };
  const min = Math.max(1, finite(config.min, 1));
  const max = Math.max(min, finite(config.max, Infinity));
  const flex = config.preferred === 'flex';
  const preferred =
    typeof config.preferred === 'number'
      ? finite(config.preferred, 360)
      : config.preferred === 'intrinsic'
        ? finite(intrinsic, 360)
        : finite(config.min, 320);
  return { width: Math.min(max, Math.max(min, preferred)), max, flex };
}

export function resolveProgressiveLayout(
  entries: readonly ProgressiveCardDefinition[],
  available: number,
  options: ProgressiveLayoutOptions,
  intrinsic: ReadonlyMap<string, number>
) {
  const resolved = entries.map((entry, index) => {
    const inherited: ProgressiveCardPolicy = { ...options.defaultPolicy };
    for (const { when, policy } of entry.rules ?? []) {
      if (
        (when.parent === undefined || when.parent === entries[index - 1]?.id) &&
        (when.child === undefined || when.child === entries[index + 1]?.id)
      )
        Object.assign(inherited, policy);
    }
    const policy = { ...inherited, ...entry.policy };
    return {
      id: entry.id,
      policy,
      ...widthBounds(policy.width, intrinsic.get(entry.id)),
    };
  });
  const policies = new Map(resolved.map(({ id, policy }) => [id, policy]));
  const placements = new Map<string, ProgressivePlacement>();
  const mounted = new Set<string>();
  const top = resolved.at(-1);
  if (!top) return { policies, placements, mounted };

  const gap = finite(options.gap, 8);
  const peek1 = finite(options.peek1, 24);
  const peek2 = finite(options.peek2, 6);
  const ancestors = resolved.slice(0, -1).reverse();
  const second = ancestors.find(({ policy }) => policy.pin) ?? ancestors[0];
  const older = ancestors.filter(
    (card) => card !== second && card.policy.peek !== 0
  );
  const peeks: {
    card: (typeof resolved)[number];
    role: 'peek-1' | 'peek-2';
    width: number;
  }[] = [];
  const breakout = top.policy.layout === 'breakout';
  const pairWidth = second ? top.width + second.width + gap : 0;
  const pair = !breakout && second !== undefined && pairWidth <= available;
  let remainder = available - pairWidth;
  if (pair) {
    for (const [role, card, size] of [
      ['peek-1', older[0], peek1],
      ['peek-2', older[peek1 > 0 ? 1 : 0], peek2],
    ] as const) {
      if (!card || size === 0 || remainder <= 0) continue;
      const width = Math.min(
        finite(card.policy.peek, size),
        remainder,
        card.width
      );
      if (!width) continue;
      peeks.push({ card, role, width });
      remainder -= width;
    }
  }

  const flexCount = pair ? Number(top.flex) + Number(second.flex) : 0;
  const add = (id: string, placement: ProgressivePlacement) => {
    placements.set(id, placement);
    mounted.add(id);
  };
  const activeWidth =
    breakout || (!pair && second)
      ? available
      : Math.min(
          available,
          top.max,
          top.width +
            (top.flex ? (pair ? remainder / flexCount : available) : 0)
        );
  add(top.id, {
    role: 'position-1',
    width: activeWidth,
    exposed: activeWidth,
    offset: activeWidth,
    layer: 4,
  });
  if (pair) {
    const previousWidth = Math.min(
      second.max,
      second.width + (second.flex ? remainder - (activeWidth - top.width) : 0)
    );
    let offset = activeWidth + gap + previousWidth;
    add(second.id, {
      role: 'position-2',
      width: previousWidth,
      exposed: previousWidth,
      offset,
      layer: 3,
    });
    for (const { card, role, width } of peeks) {
      offset += width;
      add(card.id, {
        role,
        width: card.width,
        exposed: width,
        offset,
        layer: role === 'peek-1' ? 2 : 1,
      });
    }
  }
  let budget = Math.floor(finite(options.keepAliveLimit, 2));
  for (const { id, policy } of ancestors) {
    if (budget === 0) break;
    if (policy.mount === 'keep-alive' && !mounted.has(id)) {
      mounted.add(id);
      budget--;
    }
  }
  return { policies, placements, mounted };
}
