---
kind: code
title: Reverse a linked list
module: Getting Started
difficulty: Easy
tags:
  - linked list
  - pointers
starter: dsa/starters/start-here/ex9-reverse-list.c
examples:
  - input: 1 -> 2 -> 3 -> 4
    output: 4 -> 3 -> 2 -> 1
  - input: single node 9
    output: 9 (next is NULL)
  - input: 'NULL'
    output: 'NULL'
constraints:
  - The list may be empty.
  - O(n) time, O(1) extra memory.
hints:
  - 'Walk the list with three pointers: previous, current and next.'
  - Save `current->next` before overwriting it.
---

Reverse a singly linked list **in place** by changing the `next` pointers and return the new head. Do not allocate any nodes.

## Explanation

**Idea: turn each arrow around, one node at a time.** Walk the list with `head` and keep `prev`, the part already reversed (it starts as `NULL`). For each node: save `next = head->next` *first*, then point `head->next` back at `prev`, then move `prev` to this node and `head` to the saved `next`. When `head` becomes `NULL`, `prev` is the first node of the reversed list.

**Why the order matters.** Overwriting `head->next` destroys your only link to the rest of the list, so it must be saved before the overwrite. Drawing three boxes and the arrows on paper for one step makes this obvious.

**Common mistakes.** Returning `head` (which is `NULL` at the end) instead of `prev`. Forgetting that the old first node must end up pointing to `NULL`; starting with `prev = NULL` does this for free. Allocating new nodes, which the problem forbids.

**Cost.** Each node is visited once: O(n) time and O(1) extra memory.
