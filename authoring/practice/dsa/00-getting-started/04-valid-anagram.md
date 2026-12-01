---
kind: code
title: Anagrams
module: Getting Started
difficulty: Easy
tags:
  - counting
  - strings
starter: dsa/starters/start-here/ex4-anagram.c
examples:
  - input: '"listen", "silent"'
    output: '1'
  - input: '"aab", "abb"'
    output: '0'
    why: Same letters, different counts.
  - input: '"Dusty", "study"'
    output: '1'
constraints:
  - Only letters `a`–`z` or `A`–`Z`; both strings may be empty.
  - O(n) time, O(1) extra memory (26 counters).
hints:
  - Count letters of the first word up, letters of the second word down.
  - They are anagrams if every counter ends at zero.
---

Are two words made of exactly the same letters, with the same counts? Case does not matter. The words contain only the letters a to z.

## Explanation

**Idea: count the letters.** Two words are anagrams exactly when every letter occurs the same number of times in both. Keep a table of 26 counters. Walk the first word and add 1 for each letter (`tolower(c) - 'a'` gives its index); walk the second word and subtract 1. If every counter is back to 0, the counts matched.

**Why a table and not sorting.** Sorting both words and comparing also works, but it costs O(n log n) and changes (or copies) the input. The alphabet is fixed and small, so counting is simpler and linear.

**Common mistakes.** Only checking that each letter of one word appears in the other ("aab" and "abb" contain the same letters but not the same counts). Forgetting that words of different lengths can never be anagrams; the counting method handles it automatically because some counter stays non-zero.

**Cost.** O(n) time for words of total length n, and O(1) extra memory: the table has 26 entries whatever the input size.
