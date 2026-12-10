import { CardContent, CardFooter, CardHeader } from '@constructive-io/ui/card';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { PaneCard } from '../pane-card.tsx';

describe('PaneCard', () => {
  it('keeps the Blocks slots and lets the pane provide the outer surface', () => {
    const out = renderToStaticMarkup(
      <PaneCard aria-label="Overview" className="my-2">
        <CardHeader>Summary</CardHeader>
        <CardContent>Details</CardContent>
        <CardFooter>Actions</CardFooter>
      </PaneCard>
    );

    expect(out).toContain('aria-label="Overview"');
    expect(out).toContain('my-2');
    expect(out).toContain('bg-transparent');
    expect(out).toContain('rounded-none');
    expect(out).not.toContain('opacity:0');
    expect(out).not.toMatch(/\b(?:bg-card|shadow-card)\b/);
    expect(out).toMatch(/data-slot="card-header"[^>]*>Summary/);
    expect(out).toMatch(/data-slot="card-content"[^>]*>Details/);
    expect(out).toMatch(/data-slot="card-footer"[^>]*>Actions/);
  });

  it('keeps a visible edge around a discrete inset card', () => {
    const out = renderToStaticMarkup(
      <PaneCard appearance="inset">Results</PaneCard>
    );

    expect(out).toMatch(/\bborder-border\b/);
    expect(out).toMatch(/\bbg-card\b/);
    expect(out).not.toContain('shadow-card');
    expect(out).toContain('Results');
  });

  it('places the initial entry state on the inset card root before effects', () => {
    const out = renderToStaticMarkup(
      <PaneCard appearance="inset" style={{ paddingInline: 4 }}>
        Results
      </PaneCard>
    );

    expect(out).toMatch(/data-slot="card"[^>]*style="[^"]*opacity:0/);
    expect(out).toContain('padding-inline:4px');
  });
});
