import { describe, expect, it } from 'vitest';
import { contrastingForeground } from '../theme.tsx';

describe('automatic foreground contrast', () => {
  it.each([
    [[255, 255, 255], '#000000'],
    [[0, 0, 0], '#ffffff'],
    [[0, 111, 200], '#ffffff'],
    [[215, 238, 250], '#000000'],
    [[255, 255, 0], '#000000'],
    [[35, 0, 120], '#ffffff'],
  ] as const)('chooses a readable foreground for %j', (rgb, expected) => {
    expect(contrastingForeground(rgb)).toBe(expected);
  });

  it('keeps at least 4.5:1 contrast across the sRGB cube, not a brightness threshold', () => {
    for (let red = 0; red <= 255; red += 17)
      for (let green = 0; green <= 255; green += 17)
        for (let blue = 0; blue <= 255; blue += 17) {
          const linear = [red, green, blue]
            .map((value) => value / 255)
            .map((value) =>
              value <= 0.04045
                ? value / 12.92
                : ((value + 0.055) / 1.055) ** 2.4
            );
          const luminance =
            linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
          const foreground = contrastingForeground([red, green, blue]);
          const contrast =
            foreground === '#ffffff'
              ? 1.05 / (luminance + 0.05)
              : (luminance + 0.05) / 0.05;
          expect(contrast).toBeGreaterThanOrEqual(4.5);
        }
  });
});
