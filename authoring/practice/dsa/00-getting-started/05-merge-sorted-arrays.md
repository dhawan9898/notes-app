---
kind: code
title: Merge two sorted arrays
module: Getting Started
difficulty: Easy
tags:
  - merge
  - arrays
starter: dsa/starters/start-here/ex5-merge.c
examples:
  - input: a = {1, 3, 4, 7, 9, 12}, b = {2, 3, 10}
    output: '{1, 2, 3, 3, 4, 7, 9, 10, 12}'
  - input: a = {20, 30}, b = {}
    output: '{20, 30}'
constraints:
  - Either array can be empty.
  - 'O(na + nb) time: do not sort the result afterwards.'
hints:
  - Keep one index per input and always copy the smaller current element.
  - When one input runs out, copy the rest of the other.
---

Merge the sorted arrays `a` (length `na`) and `b` (length `nb`) into `out`, which has room for `na + nb` elements, in a single pass.

## Explanation

**Idea: always take the smaller front element.** Keep one index into each input (`i` for `a`, `j` for `b`) and one into `out` (`k`). While both inputs still have elements, compare `a[i]` with `b[j]`, copy the smaller one to `out[k]` and advance that input's index. When one input runs out, copy whatever is left of the other; it is already sorted and every remaining value is at least as large as anything already written.

**Why it is correct.** The smallest value not yet written is always at the front of one of the two inputs, because each input is sorted. Taking it keeps `out` sorted at every step.

**Common mistakes.** Forgetting the two "copy the rest" loops, so the tail of the longer array is lost. Using `<` instead of `<=` is still correct here, but `<=` (take from `a` on ties) is what makes merge sort *stable*: equal values keep their original order.

**Cost.** Every element is copied exactly once: O(n + m) time. The output array itself needs n + m slots; apart from it the function uses O(1) memory.
