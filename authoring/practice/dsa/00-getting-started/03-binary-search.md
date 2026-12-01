---
kind: code
title: Binary search
module: Getting Started
difficulty: Easy
tags:
  - binary search
  - arrays
starter: dsa/starters/start-here/ex3-binary-search.c
examples:
  - input: a = {1, 3, 4, 7, 9, 12}, key = 9
    output: '4'
  - input: a = {1, 3, 4, 7, 9, 12}, key = 8
    output: '-1'
  - input: a = {5}, n = 0, key = 5
    output: '-1'
    why: The empty array contains nothing.
constraints:
  - '`a` is sorted ascending, distinct values.'
  - O(log n) time. Compute the middle as `lo + (hi - lo) / 2` to avoid overflow.
hints:
  - Keep a half-open range `[lo, hi)` and shrink it until it is empty.
  - The first and the last element are the classic places where the loop condition goes wrong.
---

Return the index of `key` in the sorted array `a`, or -1 if it is not there.

## Explanation

**Idea: halve the search range each step.** Keep the range that could still contain `key`: `lo = 0`, `hi = n - 1`. Look at the middle element. If it is `key`, return its index. If it is smaller than `key`, everything to its left is smaller too (the array is sorted), so continue with `lo = mid + 1`. Otherwise continue with `hi = mid - 1`. When `lo > hi` the range is empty and `key` is not there: return -1.

**Getting the details right.** The loop condition is `lo <= hi`, not `lo < hi`: with `<`, a range of exactly one element is never examined, so searching for the last remaining candidate fails (the tests include this case). Compute the middle as `mid = lo + (hi - lo) / 2`; the shorter `(lo + hi) / 2` can overflow `int` for very large arrays.

**Cost.** Each step halves the range, so at most about log₂ n + 1 steps: O(log n) time, O(1) memory. A million elements need at most 20 comparisons.
