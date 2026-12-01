---
kind: code
title: Valid palindrome
module: Getting Started
difficulty: Easy
tags:
  - strings
  - two pointers
starter: dsa/starters/start-here/ex2-palindrome.c
examples:
  - input: '"A man, a plan, a canal: Panama"'
    output: '1'
  - input: '"hello"'
    output: '0'
  - input: '"!!"'
    output: '1'
    why: 'No letters at all: an empty comparison is trivially a palindrome.'
constraints:
  - '`s` is NUL-terminated and may be empty.'
  - Pass `unsigned char` values to `<ctype.h>` functions.
hints:
  - Move two indices inward, skipping characters that are not alphanumeric (`isalnum`).
  - Compare with `tolower` on both sides.
---

Is a sentence a palindrome if you ignore case and everything that is not a letter or a digit? Write `int is_palindrome(const char *s)` returning 1 or 0.

## Explanation

**Idea: two pointers that walk towards each other.** Put `i` on the first character and `j` on the last. Move `i` forward past anything that is not a letter or a digit (`isalnum`), and move `j` backward the same way. Compare the two characters after `tolower`; if they differ, the text is not a palindrome. Otherwise step both inwards and repeat until they meet.

**Why it works.** A palindrome reads the same from both ends, so the k-th kept character from the left must equal the k-th kept character from the right. The pointers compare exactly those pairs, without building a cleaned-up copy of the string.

**Common mistakes.** Skipping digits as well as punctuation (`isalpha` instead of `isalnum`): then `"1a2"` looks like a palindrome. Passing a plain `char` to `isalnum`/`tolower`: on platforms where `char` is signed, bytes above 127 become negative, which is undefined behavior, so cast to `unsigned char` first. Forgetting the empty string and a string with no letters at all, which are both palindromes.

**Cost.** Each character is looked at once: O(n) time and O(1) extra memory.
