# FrameNote Evaluation Scorecard

Generated: 2026-12-26T11:04:11.000Z
Status: **PASS**

## Summary Metrics

| Metric | Value | Threshold |
| --- | ---: | ---: |
| Total Labeled Frames | 30 | 30 |
| Dark-Mode Detection Accuracy | 100.0% | - |
| Category Classification Accuracy | 96.7% | - |
| Tier 2 Vision Precision | 100.0% | - |
| Tier 2 Vision Recall | 100.0% | - |
| Tier 2 Vision F1 | 1.000 | >= 0.80 |
| Dedup Stability Accuracy | 100.0% (10/10) | - |
| **Weighted Overall Accuracy** | **98.8%** | **>= 85.0%** |

## Average OCR Confidence by Domain

| Domain | Avg Confidence |
| --- | ---: |
| coding | 81.8% |
| slide | 91% |
| math-diagram | 56.7% |

## Tier 2 Vision Escalation Confusion Matrix

- TP: 12 | FP: 0 | FN: 0 | TN: 18

## Dedup Stability Sequence

| Time (ms) | Step | Expected | Actual | Diff | Pass |
| ---: | --- | --- | --- | ---: | :---: |
| 0 | Initial slide A | locked | locked | 1.0000 | OK |
| 600 | Cursor blink ON on slide A | unchanged | unchanged | 0.0094 | OK |
| 1200 | Cursor blink OFF on slide A | unchanged | unchanged | 0.0047 | OK |
| 1800 | Half-typed transition starts | settling | settling | 1.0000 | OK |
| 2400 | Major edit resets settle window to slide B | settling | settling | 1.0000 | OK |
| 3200 | Slide B still settling (+800ms) | settling | settling | 1.0000 | OK |
| 4000 | Slide B locked (+1600ms) | locked | locked | 1.0000 | OK |
| 4600 | Slide B unchanged after lock | unchanged | unchanged | 0.0000 | OK |
| 5200 | Slide C transition starts | settling | settling | 1.0000 | OK |
| 7000 | Slide C locked (+1800ms) | locked | locked | 1.0000 | OK |

## Per-Frame Results

| ID | Domain | Label | Dark (exp/act) | Category (exp/act) | Vision (exp/act) | Conf | Lum |
| --- | --- | --- | :---: | :---: | :---: | ---: | ---: |
| code-01 | coding | Python Sliding Window Max (High Conf) | Y/Y OK | code/code OK | N/N OK | 91% | 60.6 |
| code-02 | coding | C++ 0/1 Knapsack DP (High Conf) | Y/Y OK | code/mixed X | N/N OK | 88.8% | 57.7 |
| code-03 | coding | TypeScript LRU Cache (High Conf) | Y/Y OK | code/code OK | N/N OK | 91% | 49.4 |
| code-04 | coding | Java Binary Search (High Conf) | Y/Y OK | code/code OK | N/N OK | 89.4% | 68.6 |
| code-05 | coding | JavaScript Debounce Hook (High Conf) | Y/Y OK | code/code OK | N/N OK | 90.6% | 53.9 |
| code-06 | coding | Python Topological Sort (High Conf) | Y/Y OK | code/code OK | N/N OK | 83.4% | 60.4 |
| code-07 | coding | C++ Fast I/O Template (High Conf) | Y/Y OK | code/code OK | N/N OK | 84.6% | 56.3 |
| code-08 | coding | TypeScript Async Fetcher (Low Conf / Blurry) | Y/Y OK | code/code OK | Y/Y OK | 54.5% | 43.7 |
| code-09 | coding | Python Merge Intervals (Low Conf / Motion Blur) | Y/Y OK | code/code OK | Y/Y OK | 52.6% | 53.7 |
| code-10 | coding | JavaScript Two Sum Map (Light Theme VS Code) | N/N OK | code/code OK | N/N OK | 92.4% | 220.2 |
| slide-01 | slide | Dynamic Programming Fundamentals Slide | N/N OK | slide/slide OK | N/N OK | 93.2% | 212.9 |
| slide-02 | slide | Sorting Complexity Comparison Table | N/N OK | slide/slide OK | N/N OK | 92% | 212 |
| slide-03 | slide | ACID Database Transactions Slide | N/N OK | slide/slide OK | N/N OK | 96.1% | 215 |
| slide-04 | slide | CAP Theorem Tradeoffs Slide | N/N OK | slide/slide OK | N/N OK | 91% | 208.3 |
| slide-05 | slide | Virtual Memory & Paging Slide | N/N OK | slide/slide OK | N/N OK | 90.3% | 215.8 |
| slide-06 | slide | TCP Three-Way Handshake Slide | N/N OK | slide/slide OK | N/N OK | 89.7% | 209.1 |
| slide-07 | slide | Greedy vs DP Comparison Slide | N/N OK | slide/slide OK | N/N OK | 92.7% | 213.6 |
| slide-08 | slide | Transformer Self-Attention Concepts Slide | N/N OK | slide/slide OK | N/N OK | 88.8% | 210.7 |
| slide-09 | slide | B-Tree Database Indexing Slide | N/N OK | slide/slide OK | N/N OK | 86.8% | 208.9 |
| slide-10 | slide | Dark-Theme Lecture Slide (Summary) | Y/Y OK | slide/slide OK | N/N OK | 89.7% | 62.6 |
| math-01 | math-diagram | Master Theorem Recurrence (iPad Dark Blackboard) | Y/Y OK | math/math OK | Y/Y OK | 54.2% | 36.4 |
| math-02 | math-diagram | 0/1 Knapsack Recurrence (GoodNotes Light) | N/N OK | math/math OK | Y/Y OK | 58.4% | 234.8 |
| math-03 | math-diagram | Gaussian Integral Derivation (iPad Light) | N/N OK | math/math OK | Y/Y OK | 49.3% | 234.8 |
| math-04 | math-diagram | Gradient Descent Update Rule (Dark Canvas) | Y/Y OK | math/math OK | Y/Y OK | 61.2% | 38.8 |
| math-05 | math-diagram | Geometric Series Sum Proof (iPad Light) | N/N OK | math/math OK | Y/Y OK | 70.7% | 236.9 |
| math-06 | math-diagram | BFS vs DFS Graph Diagram (iPad Light) | N/N OK | diagram/diagram OK | Y/Y OK | 47.4% | 238.9 |
| math-07 | math-diagram | Microservices Architecture Diagram (Light) | N/N OK | diagram/diagram OK | Y/Y OK | 68.2% | 241.1 |
| math-08 | math-diagram | Neural Net Layer Flow Diagram (Dark) | Y/Y OK | diagram/diagram OK | Y/Y OK | 46.8% | 31.1 |
| math-09 | math-diagram | Binary Tree Traversal Diagram (Dark) | Y/Y OK | diagram/diagram OK | Y/Y OK | 51.6% | 32.9 |
| math-10 | math-diagram | System Design Cache Topology (Light) | N/N OK | diagram/diagram OK | Y/Y OK | 59% | 238.3 |
