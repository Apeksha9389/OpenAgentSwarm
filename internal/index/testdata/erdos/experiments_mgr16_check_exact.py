"""Cross-check canonical-prefix exhaustion against brute force on small moduli."""
from itertools import combinations, permutations
from math import gcd
from pathlib import Path
from subprocess import run
import sys


def legal(modulus, marks):
    differences = {(a - b) % modulus for a, b in permutations(marks, 2)}
    return 0 not in differences and len(differences) == len(marks) * (len(marks) - 1)


def canonical(modulus, marks, units):
    return min(tuple(sorted(u * (x - origin) % modulus for x in marks))
               for u in units for origin in marks)


def check(program):
    comparisons = 0
    for modulus in range(7, 25):
        units = [u for u in range(1, modulus) if gcd(u, modulus) == 1]
        for order in range(3, 6):
            if order * (order - 1) <= modulus - 1 - len(units):
                continue
            third_marks = set()
            for rest in combinations(range(1, modulus), order - 1):
                marks = (0, *rest)
                if legal(modulus, marks):
                    third_marks.add(canonical(modulus, marks, units)[2])
            for first, last in ((3, modulus - 1), (3, 3), (4, modulus - 1)):
                expect = any(first <= x <= last for x in third_marks)
                result = run([program, str(modulus), str(order), str(first), str(last)],
                             capture_output=True, text=True)
                if result.returncode != (0 if expect else 1):
                    raise ValueError(f"outcome disagrees for {(modulus, order, first, last)}")
                if expect:
                    found_modulus, *marks = map(int, result.stdout.split())
                    if (found_modulus != modulus or len(marks) != order
                            or not legal(modulus, marks)
                            or not first <= canonical(modulus, marks, units)[2] <= last):
                        raise ValueError(f"invalid witness for {(modulus, order, first, last)}")
                comparisons += 1
    print(f"{comparisons} exhaustive searches agreed with the independent brute force.")


if __name__ == "__main__":
    check(Path(sys.argv[1]).resolve())
