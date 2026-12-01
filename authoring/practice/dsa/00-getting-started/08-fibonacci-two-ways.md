---
kind: code
title: Fibonacci, recursive and iterative
module: Getting Started
difficulty: Easy
tags:
  - recursion
  - iteration
starter: dsa/starters/start-here/ex8-fibonacci.c
examples:
  - input: fib_iter(10)
    output: '55'
  - input: fib_iter(50)
    output: '12586269025'
  - input: fib_rec(25)
    output: '75025'
constraints:
  - '`0 <= n <= 90` for `fib_iter`; `0 <= n <= 25` for `fib_rec`.'
  - Return type is `long long`.
hints:
  - 'The iterative version needs only two variables: the previous and the current value.'
  - 'The recursive version makes about 240,000 calls for `n = 25`: that is why it is slow.'
---

Write `fib_rec` (a direct recursive definition) and `fib_iter` (a loop). `fib(0) = 0`, `fib(1) = 1`, `fib(n) = fib(n-1) + fib(n-2)`. They must agree for every `n` from 0 to 25, and `fib_iter` must handle `n = 50` without overflowing a `long long`.

## Explanation

**Recursive version.** `fib_rec(n)` returns `n` for 0 and 1, otherwise `fib_rec(n-1) + fib_rec(n-2)`. It is a direct copy of the definition, which makes it easy to trust, but it recomputes the same values again and again: `fib_rec(5)` computes `fib_rec(3)` twice and `fib_rec(2)` three times. The number of calls grows roughly like 1.6ⁿ, so `n = 50` would take billions of calls.

**Iterative version.** Keep only the last two values. Start with `a = 0` (fib 0) and `b = 1` (fib 1); each step replaces them with `b` and `a + b`. After `n` steps, `a` holds fib(n). That is `n` additions and two variables.

**Why `long long`.** fib(50) = 12 586 269 025, larger than a 32-bit `int` can hold (about 2.1 × 10⁹), so the values must be `long long` (at least 64 bits), which holds fib(n) up to n = 92.

**Cost.** Recursive: exponential time, O(2ⁿ) as an upper bound, and O(n) stack depth. Iterative: O(n) time and O(1) memory. This gap is the reason memoization and dynamic programming exist.
