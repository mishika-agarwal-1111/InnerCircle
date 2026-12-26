import type { FrameContentCategory } from '../../apps/extension/lib/types';

export type FixtureDomain = 'coding' | 'slide' | 'math-diagram';

export interface OcrWordFixture {
  text: string;
  confidence: number;
}

export interface SyntheticImage {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export interface EvalFixture {
  id: string;
  label: string;
  domain: FixtureDomain;
  expectedCategory: FrameContentCategory;
  expectedDarkModeInversion: boolean;
  expectedNeedsVision: boolean;
  image: SyntheticImage;
  ocrText: string;
  ocrWords: OcrWordFixture[];
  expectedCodeTokens: string[];
  expectedLatexTokens: string[];
}

export interface DedupTestStep {
  label: string;
  nowMs: number;
  forceSnap?: boolean;
  expectedStatus: 'unchanged' | 'settling' | 'locked';
  grayscale: Uint8Array;
}

interface ImageSpec {
  width: number;
  height: number;
  bg: [number, number, number];
  fg: [number, number, number];
  accent?: [number, number, number];
  mode: 'ide' | 'slide' | 'whiteboard' | 'diagram';
  seed: number;
  noise?: number;
}

/** Deterministic PRNG (Mulberry32) so synthetic frames are reproducible byte-for-byte. */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(n: number): number {
  if (n < 0) return 0;
  if (n > 255) return 255;
  return Math.round(n);
}

/** Generates a synthetic RGBA image with realistic dark/light luminance & text-like strokes. */
export function generateSyntheticFrame(spec: ImageSpec): SyntheticImage {
  const { width, height, bg, fg, accent = fg, mode, seed, noise = 4 } = spec;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const rand = createRng(seed);

  const setPixel = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = (y * width + x) * 4;
    rgba[idx] = clampByte(r);
    rgba[idx + 1] = clampByte(g);
    rgba[idx + 2] = clampByte(b);
    rgba[idx + 3] = 255;
  };

  const fillRect = (x0: number, y0: number, w: number, h: number, c: [number, number, number]) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        setPixel(x, y, c[0], c[1], c[2]);
      }
    }
  };

  // Fill background with gentle deterministic sensor noise
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = (rand() - 0.5) * noise * 2;
      setPixel(x, y, bg[0] + n, bg[1] + n, bg[2] + n);
    }
  }

  if (mode === 'ide') {
    // Activity bar & sidebar gutter typical of dark VS Code
    const sidebarBg: [number, number, number] = [
      clampByte(bg[0] + 6),
      clampByte(bg[1] + 6),
      clampByte(bg[2] + 8),
    ];
    fillRect(0, 0, Math.floor(width * 0.14), height, sidebarBg);
    fillRect(0, 0, width, 5, sidebarBg);

    // Indented code line strokes
    const startX = Math.floor(width * 0.18);
    for (let row = 0; row < 10; row++) {
      const y = 10 + row * Math.max(4, Math.floor((height - 14) / 10));
      const indent = ((row % 3) * 6);
      const lineLen = Math.floor(width * (0.35 + (rand() * 0.35)));
      const color = row % 4 === 0 ? accent : fg;
      fillRect(startX + indent, y, lineLen, 2, color);
      // Token gaps
      for (let gap = 0; gap < 3; gap++) {
        const gx = startX + indent + 8 + Math.floor(rand() * Math.max(4, lineLen - 16));
        fillRect(gx, y, 3, 2, bg);
      }
    }
  } else if (mode === 'slide') {
    // Header bar
    fillRect(6, 5, Math.floor(width * 0.65), 4, accent);
    fillRect(6, 11, width - 12, 1, fg);

    // Bullet lines
    for (let b = 0; b < 5; b++) {
      const y = 18 + b * Math.max(6, Math.floor((height - 24) / 5));
      fillRect(8, y, 3, 3, accent);
      const lineLen = Math.floor(width * (0.5 + rand() * 0.32));
      fillRect(14, y, lineLen, 2, fg);
    }
  } else if (mode === 'whiteboard') {
    // Slightly sloped handwritten equation strokes
    for (let line = 0; line < 4; line++) {
      const baseY = 12 + line * Math.max(8, Math.floor((height - 20) / 4));
      for (let x = 10; x < width - 12; x++) {
        const wave = Math.round(Math.sin(x * 0.25 + line) * 1.4);
        if (rand() > 0.18) {
          setPixel(x, baseY + wave, fg[0], fg[1], fg[2]);
          if (rand() > 0.5) {
            setPixel(x, baseY + wave + 1, fg[0], fg[1], fg[2]);
          }
        }
      }
    }
  } else {
    // Nodes & connecting edges for graph / system diagram
    const nodes = [
      { cx: Math.floor(width * 0.22), cy: Math.floor(height * 0.3) },
      { cx: Math.floor(width * 0.55), cy: Math.floor(height * 0.25) },
      { cx: Math.floor(width * 0.38), cy: Math.floor(height * 0.72) },
      { cx: Math.floor(width * 0.78), cy: Math.floor(height * 0.66) },
    ];
    const drawLine = (x0: number, y0: number, x1: number, y1: number) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= steps; i++) {
        const x = Math.round(x0 + ((x1 - x0) * i) / steps);
        const y = Math.round(y0 + ((y1 - y0) * i) / steps);
        setPixel(x, y, accent[0], accent[1], accent[2]);
      }
    };
    drawLine(nodes[0].cx, nodes[0].cy, nodes[1].cx, nodes[1].cy);
    drawLine(nodes[0].cx, nodes[0].cy, nodes[2].cx, nodes[2].cy);
    drawLine(nodes[1].cx, nodes[1].cy, nodes[3].cx, nodes[3].cy);
    drawLine(nodes[2].cx, nodes[2].cy, nodes[3].cx, nodes[3].cy);

    for (const n of nodes) {
      fillRect(n.cx - 5, n.cy - 4, 10, 8, fg);
      fillRect(n.cx - 3, n.cy - 2, 6, 4, bg);
    }
  }

  return { width, height, rgba };
}

function makeWords(text: string, baseConfidence: number, seed: number): OcrWordFixture[] {
  const rand = createRng(seed);
  const tokens = text.split(/\s+/).filter((t) => t.length > 0);
  return tokens.map((token) => {
    const jitter = (rand() - 0.5) * 10;
    const confidence = Math.max(10, Math.min(99, Math.round(baseConfidence + jitter)));
    return { text: token, confidence };
  });
}

const W = 96;
const H = 54;

export const EVAL_DATASET: EvalFixture[] = [
  // ── 10 Coding / IDE Frames (Dark-mode VS Code) ───────────────────────────
  {
    id: 'code-01',
    label: 'Python Sliding Window Max (High Conf)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [30, 30, 30],
      fg: [212, 212, 212],
      accent: [86, 156, 214],
      mode: 'ide',
      seed: 101,
    }),
    ocrText:
      'def max_sliding_window(nums, k):\n    dq = deque()\n    res = []\n    for i, val in enumerate(nums):\n        while dq and nums[dq[-1]] <= val:\n            dq.pop()\n        dq.append(i)\n        if dq[0] == i - k:\n            dq.popleft()\n        if i >= k - 1:\n            res.append(nums[dq[0]])\n    return res',
    ocrWords: makeWords(
      'def max_sliding_window(nums, k): dq = deque() res = [] for i, val in enumerate(nums): while dq and nums[dq[-1]] <= val: dq.pop() dq.append(i) if dq[0] == i - k: dq.popleft() if i >= k - 1: res.append(nums[dq[0]]) return res',
      91,
      101,
    ),
    expectedCodeTokens: ['def max_sliding_window', 'deque()', 'return res'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-02',
    label: 'C++ 0/1 Knapsack DP (High Conf)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [24, 26, 31],
      fg: [198, 205, 216],
      accent: [97, 175, 239],
      mode: 'ide',
      seed: 102,
    }),
    ocrText:
      '#include <vector>\n#include <algorithm>\nint knapsack(int W, std::vector<int>& wt, std::vector<int>& val) {\n    int n = wt.size();\n    std::vector<int> dp(W + 1, 0);\n    for (int i = 0; i < n; ++i) {\n        for (int w = W; w >= wt[i]; --w) {\n            dp[w] = std::max(dp[w], val[i] + dp[w - wt[i]]);\n        }\n    }\n    return dp[W];\n}',
    ocrWords: makeWords(
      '#include <vector> #include <algorithm> int knapsack(int W, std::vector<int>& wt, std::vector<int>& val) { int n = wt.size(); std::vector<int> dp(W + 1, 0); for (int i = 0; i < n; ++i) { for (int w = W; w >= wt[i]; --w) { dp[w] = std::max(dp[w], val[i] + dp[w - wt[i]]); } } return dp[W]; }',
      88,
      102,
    ),
    expectedCodeTokens: ['#include <vector>', 'std::vector', 'return dp[W]'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-03',
    label: 'TypeScript LRU Cache (High Conf)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [18, 22, 30],
      fg: [204, 214, 246],
      accent: [130, 170, 255],
      mode: 'ide',
      seed: 103,
    }),
    ocrText:
      'export class LRUCache {\n  private map = new Map<number, number>();\n  constructor(private readonly capacity: number) {}\n  get(key: number): number {\n    if (!this.map.has(key)) return -1;\n    const val = this.map.get(key)!;\n    this.map.delete(key);\n    this.map.set(key, val);\n    return val;\n  }\n}',
    ocrWords: makeWords(
      'export class LRUCache { private map = new Map<number, number>(); constructor(private readonly capacity: number) {} get(key: number): number { if (!this.map.has(key)) return -1; const val = this.map.get(key)!; this.map.delete(key); this.map.set(key, val); return val; } }',
      92,
      103,
    ),
    expectedCodeTokens: ['class LRUCache', 'const val', 'return val'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-04',
    label: 'Java Binary Search (High Conf)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [36, 39, 46],
      fg: [215, 220, 228],
      accent: [229, 192, 123],
      mode: 'ide',
      seed: 104,
    }),
    ocrText:
      'public static int binarySearch(int[] nums, int target) {\n    int left = 0, right = nums.length - 1;\n    while (left <= right) {\n        int mid = left + (right - left) / 2;\n        if (nums[mid] == target) return mid;\n        if (nums[mid] < target) left = mid + 1;\n        else right = mid - 1;\n    }\n    return -1;\n}',
    ocrWords: makeWords(
      'public static int binarySearch(int[] nums, int target) { int left = 0, right = nums.length - 1; while (left <= right) { int mid = left + (right - left) / 2; if (nums[mid] == target) return mid; if (nums[mid] < target) left = mid + 1; else right = mid - 1; } return -1; }',
      89,
      104,
    ),
    expectedCodeTokens: ['public static int binarySearch', 'return mid', 'return -1'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-05',
    label: 'JavaScript Debounce Hook (High Conf)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [22, 27, 34],
      fg: [201, 209, 217],
      accent: [121, 192, 255],
      mode: 'ide',
      seed: 105,
    }),
    ocrText:
      'const debounce = (fn, waitMs) => {\n  let timer = null;\n  return (...args) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), waitMs);\n  };\n};\nconsole.log(debounce(() => {}, 250));',
    ocrWords: makeWords(
      'const debounce = (fn, waitMs) => { let timer = null; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), waitMs); }; }; console.log(debounce(() => {}, 250));',
      90,
      105,
    ),
    expectedCodeTokens: ['const debounce', 'setTimeout', 'console.log'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-06',
    label: 'Python Topological Sort (High Conf)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [30, 32, 48],
      fg: [202, 211, 245],
      accent: [166, 218, 149],
      mode: 'ide',
      seed: 106,
    }),
    ocrText:
      'def topo_sort(n, edges):\n    adj = [[] for _ in range(n)]\n    indeg = [0] * n\n    for u, v in edges:\n        adj[u].append(v)\n        indeg[v] += 1\n    q = [i for i in range(n) if indeg[i] == 0]\n    print(q)\n    return q',
    ocrWords: makeWords(
      'def topo_sort(n, edges): adj = [[] for _ in range(n)] indeg = [0] * n for u, v in edges: adj[u].append(v) indeg[v] += 1 q = [i for i in range(n) if indeg[i] == 0] print(q) return q',
      84,
      106,
    ),
    expectedCodeTokens: ['def topo_sort', 'indeg[v]', 'return q'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-07',
    label: 'C++ Fast I/O Template (High Conf)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [25, 23, 36],
      fg: [224, 222, 244],
      accent: [235, 188, 186],
      mode: 'ide',
      seed: 107,
    }),
    ocrText:
      '#include <iostream>\nusing namespace std;\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    int t; cin >> t;\n    while (t--) {\n        cout << t << "\\n";\n    }\n    return 0;\n}',
    ocrWords: makeWords(
      '#include <iostream> using namespace std; int main() { ios::sync_with_stdio(false); cin.tie(nullptr); int t; cin >> t; while (t--) { cout << t << "\\n"; } return 0; }',
      86,
      107,
    ),
    expectedCodeTokens: ['#include <iostream>', 'cin.tie', 'cout <<'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-08',
    label: 'TypeScript Async Fetcher (Low Conf / Blurry)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [20, 20, 28],
      fg: [155, 160, 175],
      accent: [95, 130, 185],
      mode: 'ide',
      seed: 108,
      noise: 9,
    }),
    ocrText:
      'export async function fetchUser(id: string) {\n  const res = await fetch(`/api/users/${id}`);\n  if (!res.ok) throw new Error("failed");\n  return res.json();\n}',
    ocrWords: makeWords(
      'export async function fetchUser(id: string) { const res = await fetch(`/api/users/${id}`); if (!res.ok) throw new Error("failed"); return res.json(); }',
      54,
      108,
    ),
    expectedCodeTokens: ['async function fetchUser', 'await fetch', 'return res.json()'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-09',
    label: 'Python Merge Intervals (Low Conf / Motion Blur)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: true,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [32, 34, 42],
      fg: [168, 170, 180],
      accent: [120, 150, 200],
      mode: 'ide',
      seed: 109,
      noise: 10,
    }),
    ocrText:
      'def merge_intervals(intervals):\n    intervals.sort(key=lambda x: x[0])\n    out = [intervals[0]]\n    for start, end in intervals[1:]:\n        if start <= out[-1][1]:\n            out[-1][1] = max(out[-1][1], end)\n        else:\n            out.append([start, end])\n    return out',
    ocrWords: makeWords(
      'def merge_intervals(intervals): intervals.sort(key=lambda x: x[0]) out = [intervals[0]] for start, end in intervals[1:]: if start <= out[-1][1]: out[-1][1] = max(out[-1][1], end) else: out.append([start, end]) return out',
      52,
      109,
    ),
    expectedCodeTokens: ['def merge_intervals', 'intervals.sort', 'return out'],
    expectedLatexTokens: [],
  },
  {
    id: 'code-10',
    label: 'JavaScript Two Sum Map (Light Theme VS Code)',
    domain: 'coding',
    expectedCategory: 'code',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [248, 249, 250],
      fg: [36, 41, 47],
      accent: [9, 105, 218],
      mode: 'ide',
      seed: 110,
    }),
    ocrText:
      'function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}',
    ocrWords: makeWords(
      'function twoSum(nums, target) { const seen = new Map(); for (let i = 0; i < nums.length; i++) { const need = target - nums[i]; if (seen.has(need)) return [seen.get(need), i]; seen.set(nums[i], i); } return []; }',
      93,
      110,
    ),
    expectedCodeTokens: ['function twoSum', 'new Map()', 'return []'],
    expectedLatexTokens: [],
  },

  // ── 10 Lecture Slides (Light background) ─────────────────────────────────
  {
    id: 'slide-01',
    label: 'Dynamic Programming Fundamentals Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [250, 250, 252],
      fg: [35, 38, 45],
      accent: [37, 99, 235],
      mode: 'slide',
      seed: 201,
    }),
    ocrText:
      'Dynamic Programming Fundamentals\n- Optimal substructure: optimal solution uses optimal subproblem solutions\n- Overlapping subproblems: memoize repeated recursive states\n- Top-down recursion with memoization table avoids redundant work\n- Bottom-up tabulation fills states iteratively without call stack overhead',
    ocrWords: makeWords(
      'Dynamic Programming Fundamentals - Optimal substructure: optimal solution uses optimal subproblem solutions - Overlapping subproblems: memoize repeated recursive states - Top-down recursion with memoization table avoids redundant work - Bottom-up tabulation fills states iteratively without call stack overhead',
      94,
      201,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-02',
    label: 'Sorting Complexity Comparison Table',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [248, 250, 252],
      fg: [30, 41, 59],
      accent: [15, 118, 110],
      mode: 'slide',
      seed: 202,
    }),
    ocrText:
      'Sorting Algorithm Complexity Comparison\n- Merge Sort guarantees linearithmic time in worst case and is stable\n- Quick Sort runs very fast in place with good cache locality\n- Heap Sort provides constant extra memory but weaker locality\n- Counting Sort achieves linear time when input keys stay bounded',
    ocrWords: makeWords(
      'Sorting Algorithm Complexity Comparison - Merge Sort guarantees linearithmic time in worst case and is stable - Quick Sort runs very fast in place with good cache locality - Heap Sort provides constant extra memory but weaker locality - Counting Sort achieves linear time when input keys stay bounded',
      92,
      202,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-03',
    label: 'ACID Database Transactions Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [255, 255, 255],
      fg: [40, 40, 40],
      accent: [79, 70, 229],
      mode: 'slide',
      seed: 203,
    }),
    ocrText:
      'ACID Properties in Relational Databases\n- Atomicity: every transaction commits fully or rolls back cleanly\n- Consistency: constraints and invariants remain valid before and after\n- Isolation: concurrent transactions behave as if executed serially\n- Durability: committed writes survive crashes via write-ahead logging',
    ocrWords: makeWords(
      'ACID Properties in Relational Databases - Atomicity: every transaction commits fully or rolls back cleanly - Consistency: constraints and invariants remain valid before and after - Isolation: concurrent transactions behave as if executed serially - Durability: committed writes survive crashes via write-ahead logging',
      95,
      203,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-04',
    label: 'CAP Theorem Tradeoffs Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [245, 247, 250],
      fg: [32, 36, 44],
      accent: [217, 119, 6],
      mode: 'slide',
      seed: 204,
    }),
    ocrText:
      'CAP Theorem for Distributed Systems\n- Consistency ensures every read receives the latest committed write\n- Availability guarantees every non-failing node returns a response\n- Partition Tolerance keeps the cluster running during network splits\n- During a partition you must choose between consistency and availability',
    ocrWords: makeWords(
      'CAP Theorem for Distributed Systems - Consistency ensures every read receives the latest committed write - Availability guarantees every non-failing node returns a response - Partition Tolerance keeps the cluster running during network splits - During a partition you must choose between consistency and availability',
      91,
      204,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-05',
    label: 'Virtual Memory & Paging Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [252, 252, 250],
      fg: [38, 38, 38],
      accent: [124, 58, 237],
      mode: 'slide',
      seed: 205,
    }),
    ocrText:
      'Operating Systems: Virtual Memory Overview\n- Each process sees a private contiguous virtual address space\n- Page tables translate virtual page numbers into physical frame numbers\n- Translation Lookaside Buffer caches recent mappings for fast lookup\n- Page faults load missing pages from disk into free memory frames',
    ocrWords: makeWords(
      'Operating Systems: Virtual Memory Overview - Each process sees a private contiguous virtual address space - Page tables translate virtual page numbers into physical frame numbers - Translation Lookaside Buffer caches recent mappings for fast lookup - Page faults load missing pages from disk into free memory frames',
      90,
      205,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-06',
    label: 'TCP Three-Way Handshake Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [244, 246, 249],
      fg: [30, 34, 40],
      accent: [14, 116, 144],
      mode: 'slide',
      seed: 206,
    }),
    ocrText:
      'Computer Networks: Reliable Transport Basics\n- Handshake starts when client sends initial synchronize packet to host\n- Server responds with synchronize and acknowledgment sequence numbers\n- Client sends final acknowledgment confirming full-duplex connection\n- Congestion control adapts sending window to avoid packet drops',
    ocrWords: makeWords(
      'Computer Networks: Reliable Transport Basics - Handshake starts when client sends initial synchronize packet to host - Server responds with synchronize and acknowledgment sequence numbers - Client sends final acknowledgment confirming full-duplex connection - Congestion control adapts sending window to avoid packet drops',
      89,
      206,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-07',
    label: 'Greedy vs DP Comparison Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [251, 251, 253],
      fg: [45, 50, 58],
      accent: [22, 163, 74],
      mode: 'slide',
      seed: 207,
    }),
    ocrText:
      'When Greedy Algorithms Fail vs Dynamic Programming\n- Greedy commits locally optimal choice without revisiting past states\n- Fractional Knapsack works greedily by highest value per weight ratio\n- Zero-One Knapsack breaks greedy because items cannot be split apart\n- Dynamic programming evaluates both pick and skip transitions cleanly',
    ocrWords: makeWords(
      'When Greedy Algorithms Fail vs Dynamic Programming - Greedy commits locally optimal choice without revisiting past states - Fractional Knapsack works greedily by highest value per weight ratio - Zero-One Knapsack breaks greedy because items cannot be split apart - Dynamic programming evaluates both pick and skip transitions cleanly',
      93,
      207,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-08',
    label: 'Transformer Self-Attention Concepts Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [247, 249, 252],
      fg: [28, 35, 45],
      accent: [67, 56, 202],
      mode: 'slide',
      seed: 208,
    }),
    ocrText:
      'Understanding Multi-Head Self-Attention\n- Each input token projects into query, key, and value embedding vectors\n- Attention weights measure pairwise similarity across sequence positions\n- Multiple heads attend to syntactic and semantic relations simultaneously\n- Residual connections and layer normalization stabilize deep training',
    ocrWords: makeWords(
      'Understanding Multi-Head Self-Attention - Each input token projects into query, key, and value embedding vectors - Attention weights measure pairwise similarity across sequence positions - Multiple heads attend to syntactic and semantic relations simultaneously - Residual connections and layer normalization stabilize deep training',
      88,
      208,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-09',
    label: 'B-Tree Database Indexing Slide',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: false,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [253, 253, 253],
      fg: [34, 34, 34],
      accent: [185, 28, 28],
      mode: 'slide',
      seed: 209,
    }),
    ocrText:
      'Why Databases Prefer Balanced Search Trees\n- High branching factor keeps tree height very small on disk pages\n- Range queries scan sequential leaf pages efficiently using sibling links\n- Writes maintain balance automatically via splits and merges\n- Hash indexes excel at equality checks but cannot support range scans',
    ocrWords: makeWords(
      'Why Databases Prefer Balanced Search Trees - High branching factor keeps tree height very small on disk pages - Range queries scan sequential leaf pages efficiently using sibling links - Writes maintain balance automatically via splits and merges - Hash indexes excel at equality checks but cannot support range scans',
      87,
      209,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'slide-10',
    label: 'Dark-Theme Lecture Slide (Summary)',
    domain: 'slide',
    expectedCategory: 'slide',
    expectedDarkModeInversion: true,
    expectedNeedsVision: false,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [20, 24, 38],
      fg: [232, 236, 244],
      accent: [96, 165, 250],
      mode: 'slide',
      seed: 210,
    }),
    ocrText:
      'Key Takeaways From Lecture Seven\n- Always analyze both time complexity and auxiliary memory footprint\n- Start with a brute-force solution before optimizing repeated work\n- Verify boundary cases including empty arrays and single elements\n- Write concise invariant comments so teammates can follow transitions',
    ocrWords: makeWords(
      'Key Takeaways From Lecture Seven - Always analyze both time complexity and auxiliary memory footprint - Start with a brute-force solution before optimizing repeated work - Verify boundary cases including empty arrays and single elements - Write concise invariant comments so teammates can follow transitions',
      90,
      210,
    ),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },

  // ── 10 Handwritten iPad Math & Architecture Diagrams ───────────────────────
  {
    id: 'math-01',
    label: 'Master Theorem Recurrence (iPad Dark Blackboard)',
    domain: 'math-diagram',
    expectedCategory: 'math',
    expectedDarkModeInversion: true,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [18, 22, 28],
      fg: [235, 238, 242],
      accent: [250, 204, 21],
      mode: 'whiteboard',
      seed: 301,
      noise: 7,
    }),
    ocrText: 'T(n) = 2T(n/2) + Θ(n) ⇒ O(n log n)\na = 2, b = 2, d = 1',
    ocrWords: makeWords('T(n) = 2T(n/2) + Θ(n) ⇒ O(n log n) a = 2, b = 2, d = 1', 54, 301),
    expectedCodeTokens: [],
    expectedLatexTokens: ['T(n)', 'Θ(n)', 'O(n'],
  },
  {
    id: 'math-02',
    label: '0/1 Knapsack Recurrence (GoodNotes Light)',
    domain: 'math-diagram',
    expectedCategory: 'math',
    expectedDarkModeInversion: false,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [252, 250, 244],
      fg: [32, 42, 68],
      accent: [220, 38, 38],
      mode: 'whiteboard',
      seed: 302,
      noise: 6,
    }),
    ocrText: 'dp[i][w] = max(dp[i-1][w], val[i] + dp[i-1][w-wt[i]])\n∑ wt[i] ≤ W',
    ocrWords: makeWords('dp[i][w] = max(dp[i-1][w], val[i] + dp[i-1][w-wt[i]]) ∑ wt[i] ≤ W', 58, 302),
    expectedCodeTokens: [],
    expectedLatexTokens: ['dp[i][w]', '∑', '≤'],
  },
  {
    id: 'math-03',
    label: 'Gaussian Integral Derivation (iPad Light)',
    domain: 'math-diagram',
    expectedCategory: 'math',
    expectedDarkModeInversion: false,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [250, 250, 250],
      fg: [30, 30, 45],
      accent: [37, 99, 235],
      mode: 'whiteboard',
      seed: 303,
      noise: 8,
    }),
    ocrText: '∫ e^(-x^2) dx = √π\n∫ e^(-α x^2) dx = √(π / α)',
    ocrWords: makeWords('∫ e^(-x^2) dx = √π ∫ e^(-α x^2) dx = √(π / α)', 49, 303),
    expectedCodeTokens: [],
    expectedLatexTokens: ['∫', '√π'],
  },
  {
    id: 'math-04',
    label: 'Gradient Descent Update Rule (Dark Canvas)',
    domain: 'math-diagram',
    expectedCategory: 'math',
    expectedDarkModeInversion: true,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [22, 24, 30],
      fg: [230, 232, 240],
      accent: [74, 222, 128],
      mode: 'whiteboard',
      seed: 304,
      noise: 7,
    }),
    ocrText: 'θ := θ - α Δ L(θ)\nL(θ) = ∑ (y - y_hat)^2',
    ocrWords: makeWords('θ := θ - α Δ L(θ) L(θ) = ∑ (y - y_hat)^2', 62, 304),
    expectedCodeTokens: [],
    expectedLatexTokens: ['θ', 'Δ', '∑'],
  },
  {
    id: 'math-05',
    label: 'Geometric Series Sum Proof (iPad Light)',
    domain: 'math-diagram',
    expectedCategory: 'math',
    expectedDarkModeInversion: false,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [255, 252, 245],
      fg: [40, 35, 35],
      accent: [190, 24, 93],
      mode: 'whiteboard',
      seed: 305,
      noise: 6,
    }),
    ocrText: '∑ r^k = (1 - r^n) / (1 - r)\n≈ 1 / (1 - r) when |r| < 1',
    ocrWords: makeWords('∑ r^k = (1 - r^n) / (1 - r) ≈ 1 / (1 - r) when |r| < 1', 71, 305),
    expectedCodeTokens: [],
    expectedLatexTokens: ['∑', '≈'],
  },
  {
    id: 'math-06',
    label: 'BFS vs DFS Graph Diagram (iPad Light)',
    domain: 'math-diagram',
    expectedCategory: 'diagram',
    expectedDarkModeInversion: false,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [249, 250, 251],
      fg: [30, 41, 59],
      accent: [14, 165, 233],
      mode: 'diagram',
      seed: 306,
      noise: 7,
    }),
    ocrText: 'BFS queue\nDFS stack\nroot --> left\nroot --> right\nnode --> edge',
    ocrWords: makeWords('BFS queue DFS stack root --> left root --> right node --> edge', 48, 306),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'math-07',
    label: 'Microservices Architecture Diagram (Light)',
    domain: 'math-diagram',
    expectedCategory: 'diagram',
    expectedDarkModeInversion: false,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [252, 253, 255],
      fg: [32, 38, 48],
      accent: [99, 102, 241],
      mode: 'diagram',
      seed: 307,
      noise: 5,
    }),
    ocrText: 'client --> API\nAPI --> server\nserver --> DB\nserver <-> queue',
    ocrWords: makeWords('client --> API API --> server server --> DB server <-> queue', 68, 307),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'math-08',
    label: 'Neural Net Layer Flow Diagram (Dark)',
    domain: 'math-diagram',
    expectedCategory: 'diagram',
    expectedDarkModeInversion: true,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [16, 20, 28],
      fg: [226, 232, 240],
      accent: [56, 189, 248],
      mode: 'diagram',
      seed: 308,
      noise: 7,
    }),
    ocrText: 'layer -> layer\nnode -> node\nedge -> output\n+---+',
    ocrWords: makeWords('layer -> layer node -> node edge -> output +---+', 46, 308),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'math-09',
    label: 'Binary Tree Traversal Diagram (Dark)',
    domain: 'math-diagram',
    expectedCategory: 'diagram',
    expectedDarkModeInversion: true,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [20, 22, 26],
      fg: [230, 230, 235],
      accent: [251, 146, 60],
      mode: 'diagram',
      seed: 309,
      noise: 8,
    }),
    ocrText: 'root -> left\nroot -> right\nleft -> node\nDFS stack',
    ocrWords: makeWords('root -> left root -> right left -> node DFS stack', 51, 309),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
  {
    id: 'math-10',
    label: 'System Design Cache Topology (Light)',
    domain: 'math-diagram',
    expectedCategory: 'diagram',
    expectedDarkModeInversion: false,
    expectedNeedsVision: true,
    image: generateSyntheticFrame({
      width: W,
      height: H,
      bg: [248, 250, 252],
      fg: [15, 23, 42],
      accent: [16, 185, 129],
      mode: 'diagram',
      seed: 310,
      noise: 6,
    }),
    ocrText: 'client -> API\nAPI -> queue\nqueue -> server\nserver -> DB',
    ocrWords: makeWords('client -> API API -> queue queue -> server server -> DB', 59, 310),
    expectedCodeTokens: [],
    expectedLatexTokens: [],
  },
];

function makeSolidGray(val: number, w = 64, h = 36): Uint8Array {
  const buf = new Uint8Array(w * h);
  buf.fill(val);
  return buf;
}

function makePatternGray(seed: number, baseVal: number, contrast: number, w = 64, h = 36): Uint8Array {
  const buf = new Uint8Array(w * h);
  const rand = createRng(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const band = ((x >> 3) + (y >> 2)) % 2 === 0 ? contrast : -contrast;
      buf[y * w + x] = clampByte(baseVal + band + (rand() - 0.5) * 6);
    }
  }
  return buf;
}

/** Adds a tiny blinking cursor patch (2x6 pixels) to test blink suppression. */
function withCursorBlink(base: Uint8Array, on: boolean, w = 64): Uint8Array {
  const next = base.slice();
  const val = on ? 255 : 20;
  for (let y = 10; y < 16; y++) {
    for (let x = 20; x < 22; x++) {
      next[y * w + x] = val;
    }
  }
  return next;
}

/**
 * Deterministic dedup test sequence exercising:
 * 1. First frame lock
 * 2. Cursor-blink suppression
 * 3. Half-typed intermediate code change (resetting settle timer)
 * 4. Settled new slide capture after settleDurationMs (1600ms)
 * 5. Distinct slide transition settling + lock
 */
export function buildDedupTestSequence(): DedupTestStep[] {
  const slideA = makePatternGray(10, 35, 22);
  const slideAHalfTyped = makePatternGray(20, 120, 45);
  const slideB = makePatternGray(30, 210, 35);
  const slideC = makeSolidGray(90);
  // Give slideC distinct structure in bottom half so both pixel and histogram differ strongly from slideB
  for (let i = Math.floor(slideC.length / 2); i < slideC.length; i++) {
    slideC[i] = 15;
  }

  return [
    { label: 'Initial slide A', nowMs: 0, expectedStatus: 'locked', grayscale: slideA },
    { label: 'Cursor blink ON on slide A', nowMs: 600, expectedStatus: 'unchanged', grayscale: withCursorBlink(slideA, true) },
    { label: 'Cursor blink OFF on slide A', nowMs: 1200, expectedStatus: 'unchanged', grayscale: withCursorBlink(slideA, false) },
    { label: 'Half-typed transition starts', nowMs: 1800, expectedStatus: 'settling', grayscale: slideAHalfTyped },
    { label: 'Major edit resets settle window to slide B', nowMs: 2400, expectedStatus: 'settling', grayscale: slideB },
    { label: 'Slide B still settling (+800ms)', nowMs: 3200, expectedStatus: 'settling', grayscale: slideB },
    { label: 'Slide B locked (+1600ms)', nowMs: 4000, expectedStatus: 'locked', grayscale: slideB },
    { label: 'Slide B unchanged after lock', nowMs: 4600, expectedStatus: 'unchanged', grayscale: slideB },
    { label: 'Slide C transition starts', nowMs: 5200, expectedStatus: 'settling', grayscale: slideC },
    { label: 'Slide C locked (+1800ms)', nowMs: 7000, expectedStatus: 'locked', grayscale: slideC },
  ];
}
