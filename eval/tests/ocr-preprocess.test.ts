import { describe, expect, it } from 'vitest';
import { preprocessRgba } from '../../apps/extension/lib/ocr/preprocess';
import { scoreAndStructureOcr } from '../../apps/extension/lib/ocr/confidence';

function makeImageWithTextStripe(
  w: number,
  h: number,
  bg: [number, number, number],
  fg: [number, number, number],
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const isFg = y >= Math.floor(h * 0.4) && y < Math.floor(h * 0.6) && x % 4 < 2;
      const c = isFg ? fg : bg;
      const i = (y * w + x) * 4;
      rgba[i] = c[0];
      rgba[i + 1] = c[1];
      rgba[i + 2] = c[2];
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

describe('preprocessRgba', () => {
  it('inverts dark-mode VS Code frames and stretches contrast', () => {
    const dark = makeImageWithTextStripe(40, 20, [25, 25, 30], [210, 210, 215]);
    const res = preprocessRgba(dark, 40, 20, {
      enableDarkModeInversion: true,
      contrastStretch: true,
    });

    expect(res.darkModeInverted).toBe(true);
    expect(res.meanLuminance).toBeLessThan(115);
    expect(res.contrastStretched).toBe(true);
    // Background pixel (0,0) should now be bright (inverted from dark bg)
    expect(res.data[0]).toBeGreaterThan(200);
    expect(res.data[0]).toBe(res.data[1]);
    expect(res.data[1]).toBe(res.data[2]);
    expect(res.data[3]).toBe(255);
  });

  it('does not invert light lecture slides', () => {
    const light = makeImageWithTextStripe(40, 20, [245, 245, 248], [30, 30, 35]);
    const res = preprocessRgba(light, 40, 20, {
      enableDarkModeInversion: true,
      contrastStretch: true,
    });

    expect(res.darkModeInverted).toBe(false);
    expect(res.meanLuminance).toBeGreaterThan(150);
    expect(res.data[0]).toBeGreaterThan(200);
  });

  it('respects enableDarkModeInversion: false', () => {
    const dark = makeImageWithTextStripe(40, 20, [20, 20, 20], [200, 200, 200]);
    const res = preprocessRgba(dark, 40, 20, {
      enableDarkModeInversion: false,
      contrastStretch: false,
    });

    expect(res.darkModeInverted).toBe(false);
    expect(res.contrastStretched).toBe(false);
    expect(res.data[0]).toBeLessThan(40);
  });

  it('handles degenerate flat frames without NaN or division by zero', () => {
    const flat = makeImageWithTextStripe(16, 16, [128, 128, 128], [128, 128, 128]);
    const res = preprocessRgba(flat, 16, 16, { contrastStretch: true });

    expect(Number.isFinite(res.meanLuminance)).toBe(true);
    for (let i = 0; i < res.data.length; i++) {
      expect(Number.isNaN(res.data[i])).toBe(false);
    }
  });
});

describe('scoreAndStructureOcr', () => {
  it('classifies high-confidence Python code and wraps fenced code block', () => {
    const text =
      'def fib(n):\n    if n <= 1:\n        return n\n    return fib(n - 1) + fib(n - 2)';
    const words = text.split(/\s+/).map((t) => ({ text: t, confidence: 91 }));
    const res = scoreAndStructureOcr(text, words, 65);

    expect(res.category).toBe('code');
    expect(res.needsVisionReview).toBe(false);
    expect(res.averageConfidence).toBeGreaterThan(85);
    expect(res.codeBlocks.length).toBeGreaterThan(0);
    expect(res.codeBlocks[0].language).toBe('python');
    expect(res.formattedMarkdown).toContain('```python');
  });

  it('flags math frames with confidence < 80 for Vision AI and extracts LaTeX', () => {
    const text = 'T(n) = 2T(n/2) + Θ(n) ⇒ O(n log n)\n∑ i^2 = n(n+1)(2n+1)/6';
    const words = text.split(/\s+/).map((t) => ({ text: t, confidence: 68 }));
    const res = scoreAndStructureOcr(text, words, 65);

    expect(res.category).toBe('math');
    expect(res.needsVisionReview).toBe(true);
    expect(res.latexBlocks.length).toBeGreaterThan(0);
  });

  it('flags diagram frames for Vision AI even at moderate confidence', () => {
    const text = 'client --> API\nAPI --> server\nserver --> DB\nqueue -> server';
    const words = text.split(/\s+/).map((t) => ({ text: t, confidence: 76 }));
    const res = scoreAndStructureOcr(text, words, 65);

    expect(res.category).toBe('diagram');
    expect(res.needsVisionReview).toBe(true);
  });

  it('classifies clean prose bullet slides as slide without Vision escalation', () => {
    const text =
      'Virtual Memory Overview\n- Each process gets its own virtual address space\n- Page tables map virtual pages to physical frames\n- Translation Lookaside Buffer speeds up address translation';
    const words = text.split(/\s+/).map((t) => ({ text: t, confidence: 92 }));
    const res = scoreAndStructureOcr(text, words, 65);

    expect(res.category).toBe('slide');
    expect(res.needsVisionReview).toBe(false);
    expect(res.suggestedTitle.length).toBeGreaterThan(0);
    expect(res.suggestedTitle.length).toBeLessThanOrEqual(72);
  });

  it('weights confidence by word length and penalizes garbled replacement chars', () => {
    const cleanWords = [
      { text: 'a', confidence: 20 },
      { text: 'implementation', confidence: 95 },
    ];
    const clean = scoreAndStructureOcr('a implementation', cleanWords, 65);
    expect(clean.averageConfidence).toBeGreaterThan(80);

    const garbledText = '\uFFFD\uFFFD\uFFFD broken text \uFFFD\uFFFD\uFFFD';
    const garbledWords = garbledText.split(/\s+/).map((t) => ({ text: t, confidence: 72 }));
    const garbled = scoreAndStructureOcr(garbledText, garbledWords, 65);
    expect(garbled.averageConfidence).toBeLessThan(72);
    expect(garbled.needsVisionReview).toBe(true);
  });

  it('handles empty OCR output safely', () => {
    const res = scoreAndStructureOcr('   ', [], 65);
    expect(res.averageConfidence).toBe(0);
    expect(res.needsVisionReview).toBe(true);
  });

  it('strips Eclipse IDE chrome, detects Java (not Python), and flags noisy IDE frames for Vision AI', () => {
    const eclipseOcr = [
      'eclipse-workspace - HelloWorld/src/Main.java - Eclipse IDE',
      'File Edit Source Refactor Navigate Search Project Run Window Help',
      '1 Package Explorer',
      'fs 7 mergeSort(array);',
      'for(int i = 0; i < array.length; i++){',
      '> # Deserializer 10 System.out.print(array[i]+ " ");',
      '> 99 Drag&Drop.',
      'fry 14% private static void mergeSort(int[] array) {',
      'fits 16 int length = array.length;',
      '> # imagecreator 17 if (length <= 1) return;',
      '(hj 21 private static void merge(int[] leftArray, int[] rightArray, int[] array) {',
      'Seas | <terminated> Main (52) [Java Application]',
      'Writable',
      'SUBSCRIBE',
      'DO IT!!',
    ].join('\n');

    const words = eclipseOcr.split(/\s+/).map((t) => ({ text: t, confidence: 82 }));
    const res = scoreAndStructureOcr(eclipseOcr, words, 65);

    expect(res.category).toBe('code');
    expect(res.codeBlocks.length).toBeGreaterThan(0);
    expect(res.codeBlocks[0].language).toBe('java');
    expect(res.needsVisionReview).toBe(true);
    expect(res.averageConfidence).toBeLessThan(65);
    expect(res.formattedMarkdown).not.toContain('File Edit Source Refactor');
    expect(res.formattedMarkdown).not.toContain('Package Explorer');
    expect(res.formattedMarkdown).not.toContain('<terminated>');
    expect(res.formattedMarkdown).not.toContain('SUBSCRIBE');
  });
});
