---
kind: code
title: Remove duplicates in place
module: Getting Started
difficulty: Easy
tags:
  - two pointers
  - in place
starter: dsa/starters/start-here/ex6-dedupe.c
examples:
  - input: a = {1, 1, 2, 2, 2, 3, 5, 5}
    output: returns 4, a starts with {1, 2, 3, 5}
  - input: a = {7, 7, 7}
    output: returns 1, a starts with {7}
  - input: n = 0
    output: returns 0
constraints:
  - The array is sorted; `n >= 0`.
  - O(n) time, O(1) extra memory.
hints:
  - 'A write index trails a read index: copy `a[r]` only when it differs from the last value written.'
  - Handle `n == 0` before touching `a[0]`.
---

Remove duplicates from the sorted array `a` **in place** and return the new length. The first `new length` elements must hold each distinct value once, in order.

## Explanation

**Idea: a read pointer and a write pointer.** Because the array is sorted, equal values sit next to each other. Keep `w` = the number of distinct values kept so far (they occupy `a[0 .. w-1]`). Scan with `r` from the second element; whenever `a[r]` differs from the last kept value `a[w-1]`, it is a new value, so write it to `a[w]` and increase `w`. At the end, `w` is the new length.

**Why it works.** The write position never overtakes the read position (`w <= r`), so nothing unread is ever overwritten, and comparing with the last *kept* value (not with `a[r-1]`) is what makes a run of equal values collapse to one.

**Common mistakes.** Not handling `n == 0` (there is no first element to keep). Allocating a second array, which the problem forbids. Shifting the rest of the array left on every duplicate, which works but costs O(n²).

**Cost.** One pass: O(n) time and O(1) extra memory.
