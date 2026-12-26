export type FrameContentCategory = 'code' | 'math' | 'slide' | 'diagram' | 'mixed';

export interface CodeSnippet {
  language: string;
  code: string;
}

export interface AudioNoteSegment {
  startSec: number;
  endSec: number;
  text: string;
  language?: string;
  provider: 'cloudflare-whisper' | 'sarvam-ai' | 'demo-fixture';
}

export interface VisionRequest {
  imageBase64: string;
  mimeType: string;
  frameHash: string;
  timestampSec?: number;
  rawOcrText?: string;
  ocrConfidence?: number;
  bypassCache?: boolean;
}

export interface VisionResponse {
  frameHash: string;
  title: string;
  category: FrameContentCategory;
  markdown: string;
  codeBlocks: CodeSnippet[];
  latexBlocks: string[];
  confidence: number;
  cached: boolean;
  model: string;
  source: 'cloudflare-ai' | 'demo-fixture';
}

export interface TranscribeRequest {
  audioBase64: string;
  mimeType: string;
  audioHash: string;
  startSec: number;
  durationSec?: number;
  languageHint?: 'auto' | 'hi' | 'en';
}

export interface TranscribeResponse {
  audioHash: string;
  segments: AudioNoteSegment[];
  fullText: string;
  language: string;
  provider: 'cloudflare-whisper' | 'sarvam-ai' | 'demo-fixture';
  cached: boolean;
  chunksProcessed: number;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  visionModel: string;
  sttProvider: 'cloudflare-whisper' | 'sarvam-ai';
  sttModel: string;
  cacheEntries: number;
  fixtureCacheEntries: number;
  timestamp: string;
}

/**
 * Deterministic SHA-256 hex digest using Web Crypto API.
 */
export async function computeSha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : new Uint8Array(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Precomputed SHA-256 digests of canonical demo seed keys.
 * Must stay identical to apps/extension/lib/api/demo-fixtures.ts.
 *
 * Seeds:
 * - 'framenote-demo-frame:sliding-window-v1'
 * - 'framenote-demo-frame:master-theorem-v1'
 * - 'framenote-demo-frame:bfs-graph-v1'
 * - 'framenote-demo-frame:dp-knapsack-v1'
 */
export const DEMO_FRAME_HASHES = {
  slidingWindow: 'cbe51bab7b8f3537c1cc8c93bf2bfcd4fbd7c3b03c47523ccbf2341cd7293d24',
  masterTheorem: '28f357686a4a363cd9b8ffe2ad3439e6b6deca51b58834169cfdab18592a0093',
  bfsGraph: '436e1b9d3defa0fa19e6f653d6817b871c40c8e85b28b2a2c35ecb3229671b88',
  dpKnapsack: '33a7de357d7891af03d67aeb9766b4a6a0d59fa9bf59bc0ce291f6e11d4c0cac',
} as const;

/**
 * Precomputed SHA-256 digests of canonical demo audio seed keys.
 *
 * Seeds:
 * - 'framenote-demo-audio:sliding-window-v1'
 * - 'framenote-demo-audio:master-theorem-v1'
 * - 'framenote-demo-audio:bfs-graph-v1'
 * - 'framenote-demo-audio:dp-knapsack-v1'
 */
export const DEMO_AUDIO_HASHES = {
  slidingWindow: 'bf2e78441f9096d177704a745c97ff1fa46d8dbd2350aa6d329d0cf1e197ab0e',
  masterTheorem: 'c8d04adecb7fb6550e7a45466c800da90ab0abb32d59518aeba90bfc9a7c70d6',
  bfsGraph: 'b536278015597cfb6614eb4e30582e564129004580ef26cefaff89d537797282',
  dpKnapsack: '530741139c06b7e3ca3d2f284cfe1409ee790eb29c9e27c6b133713791f0f9d5',
} as const;

export const DEMO_VISION_FIXTURES: Record<string, VisionResponse> = {
  [DEMO_FRAME_HASHES.slidingWindow]: {
    frameHash: DEMO_FRAME_HASHES.slidingWindow,
    title: 'Sliding Window Maximum Subarray Sum',
    category: 'code',
    markdown: [
      'Maintain a fixed-size window of length $k$ to compute the maximum subarray sum in linear time.',
      '',
      '```python',
      'def max_subarray_sum(nums: list[int], k: int) -> int:',
      '    window_sum = sum(nums[:k])',
      '    best = window_sum',
      '    for right in range(k, len(nums)):',
      '        window_sum += nums[right] - nums[right - k]',
      '        if window_sum > best:',
      '            best = window_sum',
      '    return best',
      '```',
      '',
      '- **Time Complexity:** $O(n)$',
      '- **Space Complexity:** $O(1)$',
      '- **Key Trick:** Subtract the outgoing element `nums[right - k]` instead of recomputing the sum.',
    ].join('\n'),
    codeBlocks: [
      {
        language: 'python',
        code: [
          'def max_subarray_sum(nums: list[int], k: int) -> int:',
          '    window_sum = sum(nums[:k])',
          '    best = window_sum',
          '    for right in range(k, len(nums)):',
          '        window_sum += nums[right] - nums[right - k]',
          '        if window_sum > best:',
          '            best = window_sum',
          '    return best',
        ].join('\n'),
      },
    ],
    latexBlocks: ['O(n)', 'O(1)'],
    confidence: 96,
    cached: true,
    model: '@cf/meta/llama-3.2-11b-vision-instruct',
    source: 'demo-fixture',
  },
  [DEMO_FRAME_HASHES.masterTheorem]: {
    frameHash: DEMO_FRAME_HASHES.masterTheorem,
    title: 'Master Theorem — Balanced Divide & Conquer',
    category: 'math',
    markdown: [
      'For merge sort and similar balanced divide-and-conquer recurrences:',
      '',
      '$$T(n) = 2T\\!\\left(\\frac{n}{2}\\right) + \\Theta(n) \\implies T(n) = \\Theta(n \\log n)$$',
      '',
      'Comparing $f(n) = \\Theta(n)$ against the critical polynomial $n^{\\log_b a}$:',
      '',
      '$$a = 2,\\; b = 2 \\implies n^{\\log_2 2} = n^1 = n$$',
      '',
      '- Since $f(n) = \\Theta(n^{\\log_b a})$, **Case 2** of the Master Theorem applies.',
      '- Recursion tree depth is $\\log_2 n$, with $\\Theta(n)$ total work at every level.',
    ].join('\n'),
    codeBlocks: [],
    latexBlocks: [
      'T(n) = 2T\\!\\left(\\frac{n}{2}\\right) + \\Theta(n) \\implies T(n) = \\Theta(n \\log n)',
      'a = 2,\\; b = 2 \\implies n^{\\log_2 2} = n^1 = n',
    ],
    confidence: 95,
    cached: true,
    model: '@cf/meta/llama-3.2-11b-vision-instruct',
    source: 'demo-fixture',
  },
  [DEMO_FRAME_HASHES.bfsGraph]: {
    frameHash: DEMO_FRAME_HASHES.bfsGraph,
    title: 'BFS vs DFS Graph Traversal Comparison',
    category: 'diagram',
    markdown: [
      'Vision AI recovered the low-contrast whiteboard graph traversal diagram:',
      '',
      '| Strategy | Data Structure | Order | Shortest Path (Unweighted) |',
      '| --- | --- | --- | --- |',
      '| **BFS** | FIFO Queue | Level by level | Yes — $O(V + E)$ |',
      '| **DFS** | Call Stack / LIFO | Depth first | No — $O(V + E)$ |',
      '',
      '**BFS Visit Order (from `A`):** `A -> B -> C -> D -> E -> F`',
      '**DFS Visit Order (from `A`):** `A -> B -> D -> E -> C -> F`',
      '',
      '```python',
      'from collections import deque',
      '',
      'def bfs(graph: dict[str, list[str]], start: str) -> list[str]:',
      '    visited, order = {start}, []',
      '    queue = deque([start])',
      '    while queue:',
      '        node = queue.popleft()',
      '        order.append(node)',
      '        for nxt in graph[node]:',
      '            if nxt not in visited:',
      '                visited.add(nxt)',
      '                queue.append(nxt)',
      '    return order',
      '```',
      '',
      '- **Complexity:** Time $O(V + E)$, Space $O(V)$.',
    ].join('\n'),
    codeBlocks: [
      {
        language: 'python',
        code: [
          'from collections import deque',
          '',
          'def bfs(graph: dict[str, list[str]], start: str) -> list[str]:',
          '    visited, order = {start}, []',
          '    queue = deque([start])',
          '    while queue:',
          '        node = queue.popleft()',
          '        order.append(node)',
          '        for nxt in graph[node]:',
          '            if nxt not in visited:',
          '                visited.add(nxt)',
          '                queue.append(nxt)',
          '    return order',
        ].join('\n'),
      },
    ],
    latexBlocks: ['O(V + E)', 'O(V)'],
    confidence: 93,
    cached: true,
    model: '@cf/meta/llama-3.2-11b-vision-instruct',
    source: 'demo-fixture',
  },
  [DEMO_FRAME_HASHES.dpKnapsack]: {
    frameHash: DEMO_FRAME_HASHES.dpKnapsack,
    title: '0/1 Knapsack — 2D Dynamic Programming Transition',
    category: 'mixed',
    markdown: [
      'Given $n$ items with weights $w_i$, values $v_i$, and capacity $W$, maximize total value without repeating items.',
      '',
      '$$dp[i][w] = \\begin{cases} dp[i-1][w] & \\text{if } w_i > w \\\\ \\max\\big(dp[i-1][w],\\; v_i + dp[i-1][w - w_i]\\big) & \\text{otherwise} \\end{cases}$$',
      '',
      '```cpp',
      'int knapsack(int W, const vector<int>& wt, const vector<int>& val) {',
      '    int n = wt.size();',
      '    vector<vector<int>> dp(n + 1, vector<int>(W + 1, 0));',
      '    for (int i = 1; i <= n; ++i) {',
      '        for (int w = 0; w <= W; ++w) {',
      '            dp[i][w] = dp[i - 1][w];',
      '            if (wt[i - 1] <= w) {',
      '                dp[i][w] = max(dp[i][w], val[i - 1] + dp[i - 1][w - wt[i - 1]]);',
      '            }',
      '        }',
      '    }',
      '    return dp[n][W];',
      '}',
      '```',
      '',
      '- **Time:** $O(nW)$  |  **Space:** $O(nW)$ (reducible to $O(W)$ rolling array).',
    ].join('\n'),
    codeBlocks: [
      {
        language: 'cpp',
        code: [
          'int knapsack(int W, const vector<int>& wt, const vector<int>& val) {',
          '    int n = wt.size();',
          '    vector<vector<int>> dp(n + 1, vector<int>(W + 1, 0));',
          '    for (int i = 1; i <= n; ++i) {',
          '        for (int w = 0; w <= W; ++w) {',
          '            dp[i][w] = dp[i - 1][w];',
          '            if (wt[i - 1] <= w) {',
          '                dp[i][w] = max(dp[i][w], val[i - 1] + dp[i - 1][w - wt[i - 1]]);',
          '            }',
          '        }',
          '    }',
          '    return dp[n][W];',
          '}',
        ].join('\n'),
      },
    ],
    latexBlocks: [
      'dp[i][w] = \\begin{cases} dp[i-1][w] & \\text{if } w_i > w \\\\ \\max\\big(dp[i-1][w],\\; v_i + dp[i-1][w - w_i]\\big) & \\text{otherwise} \\end{cases}',
      'O(nW)',
      'O(W)',
    ],
    confidence: 95,
    cached: true,
    model: '@cf/meta/llama-3.2-11b-vision-instruct',
    source: 'demo-fixture',
  },
};

export const DEMO_AUDIO_FIXTURES: Record<string, TranscribeResponse> = {
  [DEMO_AUDIO_HASHES.slidingWindow]: {
    audioHash: DEMO_AUDIO_HASHES.slidingWindow,
    segments: [
      {
        startSec: 132,
        endSec: 148,
        text: 'Dekho brute force mein har subarray ka sum dobara nikaloge toh O(n*k) lagta hai — sliding window se bas right element add karo aur left element minus karo.',
        language: 'hi-en',
        provider: 'demo-fixture',
      },
    ],
    fullText:
      'Dekho brute force mein har subarray ka sum dobara nikaloge toh O(n*k) lagta hai — sliding window se bas right element add karo aur left element minus karo.',
    language: 'hi-en',
    provider: 'demo-fixture',
    cached: true,
    chunksProcessed: 1,
  },
  [DEMO_AUDIO_HASHES.masterTheorem]: {
    audioHash: DEMO_AUDIO_HASHES.masterTheorem,
    segments: [
      {
        startSec: 580,
        endSec: 598,
        text: 'Yahan a = 2 aur b = 2 hai, toh critical factor n log base 2 of 2 equals n. Chunki combine step bhi Theta(n) hai, directly Case 2 apply karke O(n log n) mil jayega.',
        language: 'hi-en',
        provider: 'demo-fixture',
      },
    ],
    fullText:
      'Yahan a = 2 aur b = 2 hai, toh critical factor n log base 2 of 2 equals n. Chunki combine step bhi Theta(n) hai, directly Case 2 apply karke O(n log n) mil jayega.',
    language: 'hi-en',
    provider: 'demo-fixture',
    cached: true,
    chunksProcessed: 1,
  },
  [DEMO_AUDIO_HASHES.bfsGraph]: {
    audioHash: DEMO_AUDIO_HASHES.bfsGraph,
    segments: [
      {
        startSec: 1083,
        endSec: 1102,
        text: 'BFS hamesha queue use karta hai aur level-by-level explore karta hai, isliye unweighted graph mein shortest path guaranteed hai. DFS stack use karke ek branch ko end tak jata hai.',
        language: 'hi-en',
        provider: 'demo-fixture',
      },
    ],
    fullText:
      'BFS hamesha queue use karta hai aur level-by-level explore karta hai, isliye unweighted graph mein shortest path guaranteed hai. DFS stack use karke ek branch ko end tak jata hai.',
    language: 'hi-en',
    provider: 'demo-fixture',
    cached: true,
    chunksProcessed: 1,
  },
  [DEMO_AUDIO_HASHES.dpKnapsack]: {
    audioHash: DEMO_AUDIO_HASHES.dpKnapsack,
    segments: [
      {
        startSec: 1648,
        endSec: 1666,
        text: 'Har item ke liye sirf do choice hain: skip karo ya pick karo agar weight capacity w ke andar ho. Dono ka max hi dp[i][w] mein store hota hai.',
        language: 'hi-en',
        provider: 'demo-fixture',
      },
    ],
    fullText:
      'Har item ke liye sirf do choice hain: skip karo ya pick karo agar weight capacity w ke andar ho. Dono ka max hi dp[i][w] mein store hota hai.',
    language: 'hi-en',
    provider: 'demo-fixture',
    cached: true,
    chunksProcessed: 1,
  },
};

export interface CacheLookupResult<T> {
  value: T;
  source: 'fixture' | 'memory' | 'edge';
}

function getEdgeCache(): Cache | null {
  try {
    if (typeof caches !== 'undefined' && 'default' in caches) {
      const candidate = (caches as unknown as { default?: Cache }).default;
      if (candidate && typeof candidate.match === 'function' && typeof candidate.put === 'function') {
        return candidate;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function makeEdgeCacheKey(namespace: 'vision' | 'audio', hash: string): Request {
  return new Request(`https://cache.framenote.internal/v3/${namespace}/${encodeURIComponent(hash)}`);
}

/**
 * 3-layer deterministic cache:
 *   1. Pre-seeded demo fixture map
 *   2. Isolate in-memory Map
 *   3. Cloudflare Edge Cache API (caches.default), safely guarded for Node/Vitest
 */
export class WorkerCache {
  private readonly memory = new Map<string, unknown>();

  async get<T>(namespace: 'vision' | 'audio', hash: string): Promise<CacheLookupResult<T> | null> {
    const fixtureMap = namespace === 'vision' ? DEMO_VISION_FIXTURES : DEMO_AUDIO_FIXTURES;
    if (Object.prototype.hasOwnProperty.call(fixtureMap, hash)) {
      const fixture = structuredClone(fixtureMap[hash]) as T;
      return { value: fixture, source: 'fixture' };
    }

    const memKey = `${namespace}:${hash}`;
    if (this.memory.has(memKey)) {
      return { value: structuredClone(this.memory.get(memKey)) as T, source: 'memory' };
    }

    const edge = getEdgeCache();
    if (edge) {
      try {
        const cachedResp = await edge.match(makeEdgeCacheKey(namespace, hash));
        if (cachedResp) {
          const parsed = (await cachedResp.json()) as T;
          this.memory.set(memKey, structuredClone(parsed));
          return { value: parsed, source: 'edge' };
        }
      } catch {
        // Ignore edge cache read failures and continue as cache miss.
      }
    }

    return null;
  }

  async set<T>(
    namespace: 'vision' | 'audio',
    hash: string,
    value: T,
    ttlSeconds = 86_400,
  ): Promise<void> {
    const memKey = `${namespace}:${hash}`;
    this.memory.set(memKey, structuredClone(value));

    const edge = getEdgeCache();
    if (edge) {
      try {
        const response = new Response(JSON.stringify(value), {
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${Math.max(1, Math.floor(ttlSeconds))}`,
          },
        });
        await edge.put(makeEdgeCacheKey(namespace, hash), response);
      } catch {
        // Edge cache write is best-effort.
      }
    }
  }

  stats(): { memoryEntries: number; fixtureEntries: number } {
    return {
      memoryEntries: this.memory.size,
      fixtureEntries:
        Object.keys(DEMO_VISION_FIXTURES).length + Object.keys(DEMO_AUDIO_FIXTURES).length,
    };
  }
}
