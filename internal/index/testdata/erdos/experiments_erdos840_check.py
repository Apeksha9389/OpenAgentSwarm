"""Check the finite smoothing inequality using only integer arithmetic."""

from collections import Counter
from fractions import Fraction
from itertools import combinations_with_replacement
from math import isqrt


def box_sum(values, width):
    """Convolve a finite integer sequence with width consecutive ones."""
    running = 0
    for i in range(len(values) + width - 1):
        if i < len(values):
            running += values[i]
        if i >= width:
            running -= values[i - width]
        yield running


def check_smoothing(points, n, width):
    assert points and all(1 <= point <= n for point in points)
    ordered = Counter(a + b for a in points for b in points)
    unordered = Counter(a + b for a, b in combinations_with_replacement(sorted(points), 2))
    k = len(points)
    excess = k * (k + 1) // 2 - len(unordered)
    assert excess == sum(count - 1 for count in unordered.values())
    assert all(ordered[s] <= 2 * count for s, count in unordered.items())

    # Two discrete boxes give the exact continuous tent values at integer knots,
    # multiplied by width**2 and shifted by width - 1.
    base = [int(s in unordered) for s in range(2, 2 * n + 1)]
    error = [max(0, unordered[s] - 1) for s in range(2, 2 * n + 1)]
    representations = [ordered[s] for s in range(2, 2 * n + 1)]
    smoothed = [
        list(box_sum(list(box_sum(values, width)), width))
        for values in (base, error, representations)
    ]
    for base_value, error_value, ordered_value in zip(*smoothed):
        assert base_value <= width**2
        assert error_value <= width * excess
        assert ordered_value <= 2 * (base_value + error_value)

    peak = max(smoothed[2])
    scaled_peak = Fraction(2 * (n - 1 + width) * peak, width**2)
    bound = 4 * (n - 1 + width) * (1 + Fraction(excess, width))
    assert Fraction(32, 25) * k**2 <= scaled_peak <= bound
    return excess, max(ordered.values()), Fraction(peak, width**2)


def erdos_turan(prime):
    return {1 + 2 * prime * i + i * i % prime for i in range(prime)}


def main():
    for mask in range(1, 1 << 8):
        points = {i + 1 for i in range(8) if (mask >> i) & 1}
        for width in (1, 2, 5, 9):
            check_smoothing(points, 8, width)
    print("All 255 nonempty subsets of [1,8] passed at four widths.")

    print("family       N       k     excess   raw peak   H    smoothed peak")
    for prime in (5, 11, 31, 101):
        sidon = erdos_turan(prime)
        span = max(sidon)
        reflected = sidon | {3 * span + 1 - a for a in sidon}
        for family, points, n, expected_excess in (
            ("Sidon", sidon, span, 0),
            ("reflected", reflected, 3 * span, prime - 1),
        ):
            width = 1 + isqrt(n * max(1, expected_excess))
            excess, raw_peak, peak = check_smoothing(points, n, width)
            assert excess == expected_excess
            if family == "reflected":
                assert raw_peak == 2 * prime
            print(f"{family:9} {n:7} {len(points):5} {excess:8} {raw_peak:10} {width:5}   {peak}")


if __name__ == "__main__":
    main()
