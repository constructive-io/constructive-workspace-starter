'use client';

import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type CSSProperties,
} from 'react';

/** Choose the higher WCAG contrast of white and black for opaque sRGB bytes. */
export function contrastingForeground(
  rgb: readonly [number, number, number]
): '#ffffff' | '#000000' {
  const linear = rgb.map((byte) => {
    const value = Math.max(0, Math.min(255, byte)) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance =
    linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05
    ? '#ffffff'
    : '#000000';
}

export type ContrastSurfaceProps = Omit<
  ComponentPropsWithoutRef<'span'>,
  'style'
> & {
  /** A solid CSS color, including var(), color-mix(), oklch(), or alpha colors. */
  background: string;
  style?: Omit<CSSProperties, 'backgroundColor' | 'color'>;
};

/** A theme-aware solid surface; children inherit an automatically readable foreground. */
export function ContrastSurface({
  background,
  children,
  style,
  ...props
}: ContrastSurfaceProps) {
  const element = useRef<HTMLSpanElement>(null);
  const [foreground, setForeground] = useState<string>('var(--foreground)');

  useLayoutEffect(() => {
    const node = element.current;
    // SSR and non-canvas renderers keep the host's semantic foreground.
    if (!node || typeof CanvasRenderingContext2D === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    const ancestors: HTMLElement[] = [];
    for (
      let ancestor: HTMLElement | null = node;
      ancestor;
      ancestor = ancestor.parentElement
    )
      ancestors.unshift(ancestor);
    const update = () => {
      // Let the browser parse CSS colors and resolve variables; do not maintain
      // another CSS color parser. Composite alpha over actual ancestor colors.
      context.fillStyle =
        getComputedStyle(node).colorScheme === 'dark' ? '#000' : '#fff';
      context.fillRect(0, 0, 1, 1);
      for (const ancestor of ancestors) {
        context.fillStyle = getComputedStyle(ancestor).backgroundColor;
        context.fillRect(0, 0, 1, 1);
      }
      const pixel = context.getImageData(0, 0, 1, 1).data;
      setForeground(contrastingForeground([pixel[0]!, pixel[1]!, pixel[2]!]));
    };
    update();
    const observer = new MutationObserver(update);
    for (const ancestor of ancestors)
      observer.observe(ancestor, { attributes: true });
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    scheme.addEventListener('change', update);
    return () => {
      observer.disconnect();
      scheme.removeEventListener('change', update);
    };
  }, [background]);

  return (
    <span
      {...props}
      ref={element}
      style={{ ...style, backgroundColor: background }}
    >
      {/* Keep currentColor backgrounds tied to the host, not their own contrast result. */}
      <span style={{ display: 'contents', color: foreground }}>{children}</span>
    </span>
  );
}
