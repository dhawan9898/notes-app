---
kind: code
title: Most frequent value
module: Getting Started
difficulty: Easy
tags:
  - counting
  - arrays
starter: dsa/starters/start-here/ex10-mode.c
examples:
  - input: '{4, 7, 4, 2, 7, 7, 9}'
    output: '7'
  - input: '{3, 1, 3, 1}'
    output: '1'
    why: 'Tie between 1 and 3: the smaller wins.'
  - input: '{0, 0, 5}'
    output: '0'
constraints:
  - '`1 <= n`; every value is in `0..99`.'
  - O(n + 100) time.
hints:
  - A counting array of 100 `int`s, indexed by the value.
  - Scan the counters in increasing order and replace the best only on a strictly larger count.
---

Given `n > 0` values between 0 and 99, return the value that occurs most often. On a tie, return the **smallest** of the most frequent values.

## Explanation

**Idea: count, then pick.** The values are known to lie between 0 and 99, so a table `count[100]` can hold how often each one occurs. First pass: `count[a[i]]++` for every element. Second pass: walk the values from 0 upwards and remember the one with the largest count.

**The tie rule.** Walking from the smallest value up and replacing the best only when a count is *strictly* greater means that, among equally frequent values, the first one met (the smallest) is kept. Using `>=` would keep the largest instead, which is the classic wrong answer the tests check for.

**Why not sort or compare every pair.** Comparing every pair is O(n²). Sorting and counting runs is O(n log n). The small, known range of values makes counting linear.

**Cost.** O(n) to count plus 100 steps to pick: O(n) time and O(1) extra memory (the table size does not depend on n).
