---
kind: code
title: Largest element
module: Getting Started
difficulty: Easy
tags:
  - arrays
  - loops
starter: c/starters/start-here/ex4-max.c
examples:
  - input: v = {4, 9, -2, 7}
    output: '9'
  - input: v = {-5, -1, -7}
    output: '-1'
    why: 'All elements are negative: starting the running maximum at 0 would give the wrong answer.'
constraints:
  - '`count >= 1`.'
  - Elements can be any `int`, including negative values.
  - The largest element may be the last one, or the only one.
hints:
  - Start the running maximum with `v[0]`, not with 0.
  - Loop from index 1 and replace the maximum when `v[i]` is larger.
---

Write `int max_of(const int *v, int count)` that returns the largest element of the array `v`.

## Explanation

**Idea: remember the best so far.** Start with the first element as the current best, then look at the remaining elements one by one and replace the best whenever an element is larger. After the loop, the best is the largest element.

**Why start with the first element and not 0.** If every element is negative, a best that starts at 0 would wrongly return 0, a value that is not even in the array. Starting from `v[0]` means the answer is always one of the elements. (The problem guarantees `count >= 1`, so `v[0]` exists.)

**Common mistakes.** Looping to `i <= count`, which reads one element past the end of the array: C does not check bounds, so this is undefined behavior rather than an error message. Returning the *index* of the largest element instead of its value.

**Cost.** One pass over the array: O(n) time and O(1) memory.
