import type {
  StudySession,
  TranscribeResponse,
  VisionResponse,
} from '../types';

export const DEMO_SESSION_ID = 'demo-lecture-dsa-dp-01' as const;

/**
 * Precomputed SHA-256 digests matching apps/worker/src/cache.ts exactly.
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
 * Precomputed SHA-256 digests matching apps/worker/src/cache.ts exactly.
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

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const THUMB_SLIDING_WINDOW = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <rect width="640" height="360" fill="#0f172a"/>
  <rect x="0" y="0" width="640" height="34" fill="#1e293b"/>
  <circle cx="20" cy="17" r="5" fill="#ef4444"/>
  <circle cx="38" cy="17" r="5" fill="#f59e0b"/>
  <circle cx="56" cy="17" r="5" fill="#22c55e"/>
  <text x="82" y="21" font-family="ui-monospace,Consolas,monospace" font-size="12" fill="#94a3b8">sliding_window.py — Lecture 04</text>
  <rect x="498" y="8" width="128" height="18" rx="4" fill="#0ea5e9" fill-opacity="0.18"/>
  <text x="562" y="21" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="11" fill="#38bdf8">02:14 • O(n)</text>

  <g font-family="ui-monospace,Consolas,monospace" font-size="14">
    <text x="24" y="72" fill="#475569">1</text>
    <text x="50" y="72" fill="#c084fc">def</text><text x="82" y="72" fill="#38bdf8">max_subarray_sum</text><text x="226" y="72" fill="#e2e8f0">(nums, k):</text>
    <text x="24" y="98" fill="#475569">2</text>
    <text x="72" y="98" fill="#e2e8f0">window_sum = </text><text x="182" y="98" fill="#fbbf24">sum</text><text x="210" y="98" fill="#e2e8f0">(nums[:k])</text>
    <text x="24" y="124" fill="#475569">3</text>
    <text x="72" y="124" fill="#e2e8f0">best = window_sum</text>
    <text x="24" y="150" fill="#475569">4</text>
    <text x="72" y="150" fill="#c084fc">for</text><text x="104" y="150" fill="#e2e8f0">right </text><text x="156" y="150" fill="#c084fc">in</text><text x="178" y="150" fill="#fbbf24">range</text><text x="224" y="150" fill="#e2e8f0">(k, </text><text x="256" y="150" fill="#fbbf24">len</text><text x="282" y="150" fill="#e2e8f0">(nums)):</text>
    <text x="24" y="176" fill="#475569">5</text>
    <text x="96" y="176" fill="#e2e8f0">window_sum += nums[right] - nums[right - k]</text>
    <text x="24" y="202" fill="#475569">6</text>
    <text x="96" y="202" fill="#c084fc">if</text><text x="120" y="202" fill="#e2e8f0">window_sum &gt; best: best = window_sum</text>
    <text x="24" y="228" fill="#475569">7</text>
    <text x="72" y="228" fill="#c084fc">return</text><text x="128" y="228" fill="#e2e8f0">best</text>
  </g>

  <g transform="translate(50,264)">
    <rect x="0" y="0" width="54" height="44" rx="6" fill="#1e293b" stroke="#334155"/>
    <text x="27" y="28" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="16" fill="#64748b">2</text>
    <rect x="64" y="0" width="182" height="44" rx="8" fill="#0ea5e9" fill-opacity="0.16" stroke="#38bdf8" stroke-width="2"/>
    <rect x="64" y="0" width="54" height="44" rx="6" fill="none"/>
    <text x="91" y="28" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="16" fill="#e0f2fe">1</text>
    <text x="155" y="28" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="16" fill="#e0f2fe">5</text>
    <text x="219" y="28" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="16" fill="#e0f2fe">1</text>
    <rect x="256" y="0" width="54" height="44" rx="6" fill="#1e293b" stroke="#334155"/>
    <text x="283" y="28" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="16" fill="#94a3b8">3</text>
    <rect x="320" y="0" width="54" height="44" rx="6" fill="#1e293b" stroke="#334155"/>
    <text x="347" y="28" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="16" fill="#94a3b8">2</text>
    <text x="155" y="66" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="#38bdf8">Active Window (k = 3) • sum = 7</text>
    <text x="455" y="26" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="12" fill="#4ade80">+ right   − left</text>
    <text x="455" y="46" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" fill="#94a3b8">Space O(1)</text>
  </g>
</svg>`);

const THUMB_MASTER_THEOREM = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <defs>
    <pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
      <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#1e293b" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="640" height="360" fill="#0b1120"/>
  <rect width="640" height="360" fill="url(#grid)"/>
  <text x="28" y="36" font-family="Georgia,serif" font-size="15" font-style="italic" fill="#fbbf24">iPad Notes — Recurrences &amp; Master Theorem</text>
  <text x="598" y="36" text-anchor="end" font-family="ui-monospace,Consolas,monospace" font-size="12" fill="#94a3b8">09:42</text>

  <rect x="44" y="66" width="552" height="92" rx="12" fill="#172036" fill-opacity="0.9" stroke="#334155"/>
  <text x="320" y="122" text-anchor="middle" font-family="Georgia,serif" font-size="28" font-style="italic" fill="#f8fafc">
    T(n) = 2T(n/2) + Θ(n)  ⇒  O(n log n)
  </text>

  <g font-family="Georgia,serif" font-size="18" fill="#cbd5e1">
    <text x="68" y="204">a = <tspan fill="#38bdf8" font-weight="bold">2</tspan></text>
    <text x="168" y="204">b = <tspan fill="#38bdf8" font-weight="bold">2</tspan></text>
    <text x="278" y="204">n<tspan baseline-shift="super" font-size="12">log₂ 2</tspan> = <tspan fill="#4ade80" font-weight="bold">n</tspan></text>
    <text x="415" y="204">f(n) = <tspan fill="#fbbf24" font-weight="bold">Θ(n)</tspan></text>
  </g>

  <g transform="translate(220,234)">
    <rect x="52" y="0" width="96" height="28" rx="6" fill="#0ea5e9" fill-opacity="0.2" stroke="#38bdf8"/>
    <text x="100" y="19" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="12" fill="#e0f2fe">cn</text>
    <line x1="80" y1="28" x2="36" y2="54" stroke="#64748b" stroke-width="1.5"/>
    <line x1="120" y1="28" x2="164" y2="54" stroke="#64748b" stroke-width="1.5"/>
    <rect x="0" y="54" width="72" height="26" rx="6" fill="#1e293b" stroke="#475569"/>
    <text x="36" y="71" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="11" fill="#cbd5e1">cn/2</text>
    <rect x="128" y="54" width="72" height="26" rx="6" fill="#1e293b" stroke="#475569"/>
    <text x="164" y="71" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="11" fill="#cbd5e1">cn/2</text>
    <text x="275" y="46" font-family="system-ui,sans-serif" font-size="13" fill="#4ade80">Case 2: Balanced</text>
    <text x="275" y="66" font-family="system-ui,sans-serif" font-size="12" fill="#94a3b8">log₂ n levels × Θ(n)</text>
  </g>
</svg>`);

const THUMB_BFS_GRAPH = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <rect width="640" height="360" fill="#1c1f26"/>
  <text x="28" y="34" font-family="system-ui,sans-serif" font-size="14" fill="#9ca3af" opacity="0.8">Whiteboard — BFS vs DFS (low contrast capture)</text>
  <rect x="466" y="16" width="148" height="24" rx="12" fill="#f59e0b" fill-opacity="0.2" stroke="#f59e0b" stroke-opacity="0.6"/>
  <text x="540" y="32" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="11" fill="#fcd34d">OCR 48% • Review</text>

  <g stroke="#6b7280" stroke-width="2.5" opacity="0.72">
    <line x1="150" y1="90" x2="90" y2="178"/>
    <line x1="150" y1="90" x2="210" y2="178"/>
    <line x1="90" y1="178" x2="60" y2="270"/>
    <line x1="90" y1="178" x2="145" y2="270"/>
    <line x1="210" y1="178" x2="245" y2="270"/>
  </g>
  <g fill="#262b35" stroke="#9ca3af" stroke-width="2" font-family="ui-monospace,Consolas,monospace" font-size="15">
    <circle cx="150" cy="90" r="22"/><text x="150" y="96" text-anchor="middle" fill="#d1d5db" stroke="none">A</text>
    <circle cx="90" cy="178" r="22"/><text x="90" y="184" text-anchor="middle" fill="#d1d5db" stroke="none">B</text>
    <circle cx="210" cy="178" r="22"/><text x="210" y="184" text-anchor="middle" fill="#d1d5db" stroke="none">C</text>
    <circle cx="60" cy="270" r="22"/><text x="60" y="276" text-anchor="middle" fill="#d1d5db" stroke="none">D</text>
    <circle cx="145" cy="270" r="22"/><text x="145" y="276" text-anchor="middle" fill="#d1d5db" stroke="none">E</text>
    <circle cx="245" cy="270" r="22"/><text x="245" y="276" text-anchor="middle" fill="#d1d5db" stroke="none">F</text>
  </g>

  <g font-family="Georgia,serif" font-size="16" fill="#9ca3af" opacity="0.78">
    <text x="340" y="114">BFS → Queue (FIFO)</text>
    <text x="340" y="144" font-family="ui-monospace,Consolas,monospace" font-size="13">A, B, C, D, E, F</text>
    <line x1="340" y1="172" x2="585" y2="172" stroke="#4b5563" stroke-dasharray="5 5"/>
    <text x="340" y="212">DFS → Stack (LIFO)</text>
    <text x="340" y="242" font-family="ui-monospace,Consolas,monospace" font-size="13">A, B, D, E, C, F</text>
    <text x="340" y="294" font-size="13" fill="#6b7280">Time: O(V + E)  Space: O(V)</text>
  </g>
</svg>`);

const THUMB_DP_KNAPSACK = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <rect width="640" height="360" fill="#0f172a"/>
  <rect x="0" y="0" width="640" height="34" fill="#1e293b"/>
  <text x="22" y="22" font-family="system-ui,sans-serif" font-size="13" font-weight="bold" fill="#e2e8f0">0/1 Knapsack — 2D DP Table</text>
  <text x="616" y="22" text-anchor="end" font-family="ui-monospace,Consolas,monospace" font-size="11" fill="#38bdf8">27:30 • C++</text>

  <text x="320" y="66" text-anchor="middle" font-family="Georgia,serif" font-size="16" font-style="italic" fill="#fde68a">
    dp[i][w] = max(dp[i-1][w],  vᵢ + dp[i-1][w - wᵢ])
  </text>

  <g transform="translate(36,88)" font-family="ui-monospace,Consolas,monospace" font-size="12">
    <rect x="0" y="0" width="240" height="156" rx="6" fill="#172036" stroke="#334155"/>
    <text x="20" y="24" fill="#64748b">i\w</text>
    <text x="64" y="24" fill="#94a3b8">0</text><text x="100" y="24" fill="#94a3b8">1</text>
    <text x="136" y="24" fill="#94a3b8">2</text><text x="172" y="24" fill="#94a3b8">3</text>
    <text x="208" y="24" fill="#94a3b8">4</text>
    <line x1="0" y1="34" x2="240" y2="34" stroke="#334155"/>

    <text x="22" y="60" fill="#94a3b8">0</text>
    <text x="64" y="60" fill="#cbd5e1">0</text><text x="100" y="60" fill="#cbd5e1">0</text>
    <text x="136" y="60" fill="#cbd5e1">0</text><text x="172" y="60" fill="#cbd5e1">0</text>
    <text x="208" y="60" fill="#cbd5e1">0</text>

    <text x="22" y="96" fill="#94a3b8">1</text>
    <text x="64" y="96" fill="#cbd5e1">0</text><text x="100" y="96" fill="#38bdf8">1</text>
    <text x="136" y="96" fill="#38bdf8">1</text><text x="172" y="96" fill="#38bdf8">1</text>
    <text x="208" y="96" fill="#38bdf8">1</text>

    <text x="22" y="132" fill="#94a3b8">2</text>
    <text x="64" y="132" fill="#cbd5e1">0</text><text x="100" y="132" fill="#cbd5e1">1</text>
    <text x="136" y="132" fill="#cbd5e1">1</text><text x="172" y="132" fill="#4ade80">4</text>
    <rect x="192" y="112" width="38" height="28" rx="4" fill="#22c55e" fill-opacity="0.22" stroke="#4ade80"/>
    <text x="211" y="131" text-anchor="middle" fill="#4ade80" font-weight="bold">5</text>
  </g>

  <g transform="translate(302,88)" font-family="ui-monospace,Consolas,monospace" font-size="11.5">
    <rect x="0" y="0" width="302" height="156" rx="6" fill="#0b1120" stroke="#334155"/>
    <text x="14" y="28" fill="#c084fc">for</text><text x="40" y="28" fill="#e2e8f0">(int i=1; i&lt;=n; ++i)</text>
    <text x="24" y="52" fill="#c084fc">for</text><text x="50" y="52" fill="#e2e8f0">(int w=0; w&lt;=W; ++w) {</text>
    <text x="36" y="76" fill="#e2e8f0">dp[i][w] = dp[i-1][w];</text>
    <text x="36" y="100" fill="#c084fc">if</text><text x="56" y="100" fill="#e2e8f0">(wt[i-1] &lt;= w)</text>
    <text x="48" y="124" fill="#38bdf8">dp[i][w] = max(dp[i][w], ...);</text>
    <text x="24" y="144" fill="#e2e8f0">}</text>
  </g>

  <text x="320" y="294" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12.5" fill="#94a3b8">
    Time Complexity: <tspan fill="#38bdf8">O(nW)</tspan>   •   Space: <tspan fill="#4ade80">O(nW) → O(W)</tspan> rolling array
  </text>
</svg>`);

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

function buildBaseDemoSession(): StudySession {
  const baseTime = Date.now() - 1000 * 60 * 18;
  return {
    id: DEMO_SESSION_ID,
    title: 'DSA & DP Revision — Sliding Window, Graphs & Knapsack',
    source: 'demo-fixture',
    sourceUrl: 'https://www.youtube.com/watch?v=demo-framenote-dsa',
    createdAt: baseTime,
    updatedAt: baseTime + 1000 * 60 * 15,
    cards: [
      {
        id: 'demo-card-01',
        sessionId: DEMO_SESSION_ID,
        timestampSec: 134, // 02:14
        capturedAt: baseTime + 1000 * 60,
        frameHash: DEMO_FRAME_HASHES.slidingWindow,
        imageKey: 'demo-img-sliding-window',
        thumbnailDataUrl: THUMB_SLIDING_WINDOW,
        provenance: 'local-ocr',
        category: 'code',
        ocrConfidence: 91,
        needsVisionReview: false,
        visionStatus: 'idle',
        title: 'Sliding Window Maximum Subarray',
        markdown: [
          'Fixed-size sliding window in Python ($O(n)$ time, $O(1)$ space):',
          '',
          '```python',
          'def max_subarray_sum(nums, k):',
          '    window_sum = sum(nums[:k])',
          '    best = window_sum',
          '    for right in range(k, len(nums)):',
          '        window_sum += nums[right] - nums[right - k]',
          '        if window_sum > best: best = window_sum',
          '    return best',
          '```',
        ].join('\n'),
        codeBlocks: [
          {
            language: 'python',
            code: [
              'def max_subarray_sum(nums, k):',
              '    window_sum = sum(nums[:k])',
              '    best = window_sum',
              '    for right in range(k, len(nums)):',
              '        window_sum += nums[right] - nums[right - k]',
              '        if window_sum > best: best = window_sum',
              '    return best',
            ].join('\n'),
          },
        ],
        latexBlocks: [],
        audioNotes: structuredClone(DEMO_AUDIO_FIXTURES[DEMO_AUDIO_HASHES.slidingWindow].segments),
        rawOcrText:
          'def max_subarray_sum(nums, k):\n  window_sum = sum(nums[:k])\n  best = window_sum\n  for right in range(k, len(nums)):\n    window_sum += nums[right] - nums[right - k]\n    if window_sum > best: best = window_sum\n  return best',
        darkModeInverted: true,
      },
      {
        id: 'demo-card-02',
        sessionId: DEMO_SESSION_ID,
        timestampSec: 582, // 09:42
        capturedAt: baseTime + 1000 * 60 * 5,
        frameHash: DEMO_FRAME_HASHES.masterTheorem,
        imageKey: 'demo-img-master-theorem',
        thumbnailDataUrl: THUMB_MASTER_THEOREM,
        provenance: 'vision-ai',
        category: 'math',
        ocrConfidence: 94,
        needsVisionReview: false,
        visionStatus: 'done',
        title: 'Master Theorem Recurrence',
        markdown: [
          'For balanced divide-and-conquer recurrences such as merge sort:',
          '',
          '$$T(n) = 2T(n/2) + \\Theta(n) \\implies O(n \\log n)$$',
          '',
          '- $a = 2$, $b = 2 \\implies n^{\\log_2 2} = n$',
          '- $f(n) = \\Theta(n)$ matches the critical bound (**Case 2**).',
        ].join('\n'),
        codeBlocks: [],
        latexBlocks: ['T(n) = 2T(n/2) + \\Theta(n) \\implies O(n \\log n)'],
        audioNotes: structuredClone(DEMO_AUDIO_FIXTURES[DEMO_AUDIO_HASHES.masterTheorem].segments),
        rawOcrText: 'T(n) = 2T(n/2) + O(n) => O(n log n) | a=2 b=2 Case 2',
        darkModeInverted: false,
      },
      {
        id: 'demo-card-03',
        sessionId: DEMO_SESSION_ID,
        timestampSec: 1085, // 18:05
        capturedAt: baseTime + 1000 * 60 * 9,
        frameHash: DEMO_FRAME_HASHES.bfsGraph,
        imageKey: 'demo-img-bfs-graph',
        thumbnailDataUrl: THUMB_BFS_GRAPH,
        provenance: 'local-ocr',
        category: 'diagram',
        ocrConfidence: 48,
        needsVisionReview: true,
        visionStatus: 'idle',
        title: 'BFS vs DFS Graph Traversal (Needs Review)',
        markdown: [
          '_Low-contrast whiteboard detected (48% OCR confidence). Click **Retry with Vision** to recover the full table & code._',
          '',
          '```text',
          'BF5 -> Qu3ue (FlF0) : A B C ? E F',
          'DF5 -> St@ck (L1F0) : A B D E ? F',
          'Time: O(V+E)',
          '```',
        ].join('\n'),
        codeBlocks: [],
        latexBlocks: [],
        audioNotes: structuredClone(DEMO_AUDIO_FIXTURES[DEMO_AUDIO_HASHES.bfsGraph].segments),
        rawOcrText: 'BF5 -> Qu3ue (FlF0) : A B C ? E F\nDF5 -> St@ck (L1F0) : A B D E ? F\nTime: O(V+E)',
        darkModeInverted: false,
      },
      {
        id: 'demo-card-04',
        sessionId: DEMO_SESSION_ID,
        timestampSec: 1650, // 27:30
        capturedAt: baseTime + 1000 * 60 * 14,
        frameHash: DEMO_FRAME_HASHES.dpKnapsack,
        imageKey: 'demo-img-dp-knapsack',
        thumbnailDataUrl: THUMB_DP_KNAPSACK,
        provenance: 'local-ocr',
        category: 'mixed',
        ocrConfidence: 78,
        needsVisionReview: false,
        visionStatus: 'idle',
        title: '0/1 Knapsack 2D DP Table',
        markdown: [
          'Core recurrence for 0/1 Knapsack with capacity $W$:',
          '',
          '$$dp[i][w] = \\max\\big(dp[i-1][w],\\; v_i + dp[i-1][w - w_i]\\big)$$',
          '',
          '```cpp',
          'for (int i = 1; i <= n; ++i) {',
          '    for (int w = 0; w <= W; ++w) {',
          '        dp[i][w] = dp[i - 1][w];',
          '        if (wt[i - 1] <= w)',
          '            dp[i][w] = max(dp[i][w], val[i - 1] + dp[i - 1][w - wt[i - 1]]);',
          '    }',
          '}',
          '```',
          '',
          '- Time: $O(nW)$  •  Space: $O(nW)$ (reducible to $O(W)$ rolling array).',
        ].join('\n'),
        codeBlocks: [
          {
            language: 'cpp',
            code: [
              'for (int i = 1; i <= n; ++i) {',
              '    for (int w = 0; w <= W; ++w) {',
              '        dp[i][w] = dp[i - 1][w];',
              '        if (wt[i - 1] <= w)',
              '            dp[i][w] = max(dp[i][w], val[i - 1] + dp[i - 1][w - wt[i - 1]]);',
              '    }',
              '}',
            ].join('\n'),
          },
        ],
        latexBlocks: ['dp[i][w] = \\max\\big(dp[i-1][w],\\; v_i + dp[i-1][w - w_i]\\big)'],
        audioNotes: structuredClone(DEMO_AUDIO_FIXTURES[DEMO_AUDIO_HASHES.dpKnapsack].segments),
        rawOcrText:
          'dp[i][w] = max(dp[i-1][w], v_i + dp[i-1][w - w_i])\nfor (int i=1; i<=n; ++i) for (int w=0; w<=W; ++w) ...',
        darkModeInverted: true,
      },
    ],
  };
}

/**
 * Returns a fresh deep-cloned copy of the 4-card demo StudySession.
 */
export function createDemoSession(): StudySession {
  return structuredClone(buildBaseDemoSession());
}
