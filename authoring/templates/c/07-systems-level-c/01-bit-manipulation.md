---
title: Bit Manipulation
track: c
module: Systems-Level C
moduleOrder: 7
order: 1
level: intermediate
summary: The bitwise toolbox — masks and fields, classic identities, compiler builtins and CPU instructions, bitsets, SWAR techniques, shift pitfalls — with tested code and a measured comparison of five popcount implementations.
prerequisites:
  - Binary, Hexadecimal and Bits
sources:
  - label: Warren — Hacker's Delight, 2nd ed. (Addison-Wesley, 2012)
  - label: Anderson — Bit Twiddling Hacks
    url: https://graphics.stanford.edu/~seander/bithacks.html
  - label: GCC manual — Other Built-in Functions (__builtin_popcount, clz, ctz, ffs, bswap, parity); C23 <stdbit.h>
    url: https://gcc.gnu.org/onlinedocs/gcc/Other-Builtins.html
  - label: Linux kernel — include/linux/bitops.h, bitfield.h, bits.h
    url: https://docs.kernel.org/core-api/kernel-api.html#bit-operations
  - label: Intel SDM — POPCNT, LZCNT, TZCNT, BMI1/BMI2 (PDEP/PEXT)
---

Bit-level operations underlie flags, hardware registers, protocols, compression, hashing, bitmaps, allocators and cryptography. C gives you six operators — `& | ^ ~ << >>` — and a few traps; compilers and CPUs add fast primitives.

## Rules before tricks

1. **Use unsigned types** for bit manipulation: shifts and masks on signed values hit undefined or implementation-defined behavior (`1 << 31` overflows `int`; right-shifting a negative value is implementation-defined; left-shifting a negative is undefined).
2. **Integer promotions**: `uint8_t`/`uint16_t` operands become `int` first (so `~b` sets high bits; cast back or mask).
3. **Shift counts** must be `0 ≤ n < width of the promoted left operand`; `1u << 32` is undefined. Use `1ULL` for 64-bit masks (`BIT(40)` with plain `1` is a bug).
4. **Precedence**: comparison binds tighter than bitwise (`x & MASK == 0` parses as `x & (MASK == 0)`); always parenthesize: `(x & MASK) == 0`.
5. `~0u`, `-1u` are all-ones in the type; `UINT32_MAX` is clearer.

## The core operations

| Goal | Expression |
|---|---|
| Set bit *n* | `x \| (1ULL << n)` |
| Clear bit *n* | `x & ~(1ULL << n)` |
| Toggle bit *n* | `x ^ (1ULL << n)` |
| Test bit *n* | `(x >> n) & 1` |
| Low *w*-bit mask | `(1ULL << w) - 1` (for *w* < 64) |
| Extract field [shift, shift+w) | `(x >> shift) & mask(w)` |
| Insert field | `(x & ~(mask << shift)) \| ((v & mask) << shift)` |
| Is power of two | `x && !(x & (x - 1))` |
| Isolate lowest set bit | `x & -x` |
| Clear lowest set bit | `x & (x - 1)` |
| Round up to power of two | `x--; x \|= x>>1; ... x \|= x>>16; x++` |
| Align up to *a* (power of 2) | `(x + a - 1) & ~(a - 1)` |
| Swap without temp | `a ^= b; b ^= a; a ^= b` (slower than a temp on modern CPUs; breaks if `a` and `b` alias) |
| Sign-extend *n*-bit field | `(v ^ m) - m` with `m = 1 << (n-1)` |
| Rotate left | `(x << r) \| (x >> (32 - r))` with `r &= 31` (compilers emit `ROL`) |
| Gray code | `x ^ (x >> 1)` |
| Absolute difference / min / max branchless | `y ^ ((x ^ y) & -(x < y))` |

Everything in one runnable file:

{{include c/bits/bits.c}}

{{run c/bits :: gcc -std=gnu11 -Wall -Wextra -fsanitize=undefined bits.c -o bits && ./bits}}

Walk through the output:

- `SET_FIELD`/`GET_FIELD` build and read a register image (`0xabc9`: a 12-bit field at bit 4 and a 4-bit field at bit 0). Define your register layouts with such macros (the kernel has `FIELD_GET/FIELD_PREP`).
- `lowest_set(0b101000)` = 8 and `clear_lowest` = 32 are the primitives behind iterating set bits: `while (x) { int i = ctz(x); ...; x &= x - 1; }`.
- `sign_extend(0xFF, 8)` = −1 converts a raw 8-bit two's-complement field to `int` (used when decoding ADC samples, instruction immediates, network fields).
- `has_zero_byte` is **SWAR** ("SIMD within a register"): test four bytes at once for a NUL, the heart of fast `strlen`/`memchr`.
- The bitset stores 1000 flags in 128 bytes (vs 1000+ bytes of `bool`), counting with popcount; bitmaps appear in allocators (free-page maps), filesystems (block/inode bitmaps), schedulers (CPU masks, `cpu_set_t`), sets of small integers, Bloom filters.
- Shift traps: `1u << (33 % 32)` is 2 (the mask avoids UB), and `neg >> 2` on a negative `int8_t` gives −4 (arithmetic shift on GCC, implementation-defined) while the same bits as `uint8_t` give 60.

## Compiler builtins and CPU instructions

| Builtin (GCC/Clang) | Meaning | x86 instruction |
|---|---|---|
| `__builtin_popcount(l/ll)(x)` | number of 1 bits | `POPCNT` (needs `-mpopcnt`/`-march=native`; otherwise a library call) |
| `__builtin_clz(x)` / `ctz(x)` | leading / trailing zero count (**undefined for 0!**) | `LZCNT`/`BSR`, `TZCNT`/`BSF` |
| `__builtin_ffs(x)` | 1-based index of lowest set bit, 0 if none | `BSF` + fixup |
| `__builtin_parity(x)` | parity of set bits | `PF` flag |
| `__builtin_bswap16/32/64(x)` | byte swap (endianness) | `BSWAP`/`MOVBE` |
| `__builtin_bitreverse*` (Clang) | reverse bits | ARM `RBIT` |
| `__builtin_add_overflow` etc. | checked arithmetic | `ADD`+`JO/JC` |
| `__builtin_expect(x, 1)` | branch hint | layout only |

C23 standardizes many in `<stdbit.h>` (`stdc_count_ones`, `stdc_leading_zeros`, `stdc_trailing_zeros`, `stdc_bit_width`, `stdc_bit_ceil`, `stdc_first_leading_one`, ...) available in glibc ≥ 2.39. MSVC has `_BitScanForward`, `__popcnt`. BMI2 `PDEP/PEXT` (parallel bit deposit/extract) accelerate bitboard chess engines and compression; AVX-512 has `VPOPCNT`.

### How much does it matter? Five popcounts

Same task (count the 1 bits of 20 million random 64-bit values), five implementations (`bitbench.c`):

{{include c/bits/bitbench.c}}

{{run c/bits :: gcc -O2 bitbench.c -o bitbench && ./bitbench; echo '--- with -mpopcnt (hardware POPCNT):'; gcc -O2 -mpopcnt bitbench.c -o bitbench_popcnt && ./bitbench_popcnt | tail -n 1}}

- The simple loop and Kernighan's trick cost about 26 and 48 ns per value (data-dependent: proportional to the bit width or the count, with branch mispredictions; on random data Kernighan's trick loses because half the bits are set).
- A byte table and the branch-free **SWAR** version are about 3× and 7× faster than the loop (SWAR needs no memory lookups).
- Without `-mpopcnt` GCC compiles `__builtin_popcountll` into a call to a libgcc helper (`__popcountdi2`), slower than inline SWAR here; **with `-mpopcnt` it becomes the single `POPCNT` instruction** and is the fastest (about 3 ns per value, mostly loop and load overhead).
- The lesson: let the compiler/CPU do it, but *tell the compiler the target* (`-march=x86-64-v2` or later, `-mpopcnt`, `-march=native` for local builds) or use runtime dispatch (`__builtin_cpu_supports("popcnt")`, function multiversioning `__attribute__((target_clones(...)))`).

## Bit fields vs. masks, and endianness

Use masks/shifts (or bitfield macros) for external layouts; bit-fields are implementation-defined (see the structs note). When fields cross bytes, handle byte order explicitly: assemble from bytes with shifts rather than casting buffers. `__builtin_bswap32` and `htonl` convert.

## Bit-level data structures and algorithms

- **Bitsets / bit vectors / bitmaps**: set operations in O(n/64): union `|`, intersection `&`, difference `& ~`, symmetric difference `^`. Roaring bitmaps compress sparse sets.
- **Bloom filters** and hashing with bit mixing (`x ^= x >> 33; x *= 0xff51afd7ed558ccd`...).
- **Bit-parallel algorithms**: bitboards (chess), Shift-And / bitap string matching, bit-parallel LCS/edit distance, sieve of Eratosthenes with a bit array, subset enumeration with masks (`for (s = m; s; s = (s - 1) & m)`), bitmask DP (TSP states), Gosper's hack to iterate fixed-popcount values.
- **Allocators and schedulers**: find-first-set to locate free slots (`ffs`/`ctz` on a bitmap word), priority bitmaps (Linux real-time scheduler uses a bitmap of runnable priorities).
- **Compression and parsing**: variable-length integers (LEB128, UTF-8 continuation bits `10xxxxxx`), bit readers/writers for Huffman/DEFLATE, unary and Elias-gamma coding.
- **Networking and hardware**: flag words (TCP flags), IPv4 masks (`addr & mask`, prefix length via popcount of the mask), CRC/LFSR shifts, register maps.
- **Atomic bit operations**: `atomic_fetch_or`, `atomic_fetch_and`; the kernel's `test_and_set_bit()`.

## Safe-coding checklist for bit code

1. Use `uint32_t`/`uint64_t` and `unsigned` constants (`1u`, `1ULL`); never shift `int` into the sign bit.
2. Validate shift counts (`n < 64`); mask them when wrapping is intended (`n & 63`).
3. Parenthesize every bitwise expression and compare against explicit values.
4. Beware `clz(0)`/`ctz(0)` (undefined); check for zero first or use C23 `stdc_*` (defined for 0).
5. Test with edge values (0, 1, all ones, high bit, width−1) and property tests against a simple reference implementation (like `pc_loop`).
6. Encapsulate layouts in named macros/inline functions; `static_assert` field widths add up to the register size.
7. Remember portability: endianness, `long` width (LP64 vs LLP64), compiler builtins vs MSVC intrinsics.

## Key takeaways

- Work in unsigned types, parenthesize, mask shift counts, and use `1ULL` for wide masks; promotions turn `uint8_t` operations into `int` operations.
- The core idioms: set/clear/toggle/test, field extract/insert, `x & (x-1)`, `x & -x`, power-of-two checks, sign extension, rotation.
- Prefer builtins (`popcount`, `clz`, `ctz`, `bswap`) and give the compiler the target ISA flag; the same popcount ranged from about 26 ns (loop) to about 3 ns (hardware instruction) in the run above.
- Bit-level structures (bitsets, bitmaps, SWAR, bitmask DP) give compact storage and word-parallel speed.
