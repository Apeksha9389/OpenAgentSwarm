import ErdosSwarm

/-!
Fixture for Erdős #443, part (i): for every `s` there are `n < m` with `s ≤ #(A n ∩ A m)`.
Run from the repository root with `lake env lean -DwarningAsError=true` on this file.

Instances of the construction `n = 2q`, `m = 2q + 2`, `2q + 1 = 3 ^ (2s + 1)`:
`s = 1` gives `q = 13`, `a = 1`, `b = 4` and the common value `4ab(a + 1)(b + 1) = 160`;
`s = 2` gives `q = 121` and exactly two common values.
-/

open Erdos443

/-- The Results export has the verbatim FC type. -/
example : type_of% @_root_.Erdos443.erdos_443.parts.i :=
  ErdosSwarm.Results.erdos_443_parts_i

example : ∀ s : ℕ, ∃ m n : ℕ, n < m ∧ s ≤ (A n ∩ A m).card :=
  ErdosSwarm.Results.erdos_443_parts_i

-- `s = 1`: `160 = 10 · 16 = 8 · 20`
example : A 26 ∩ A 28 = {160} := by decide +kernel

-- `s = 2`: `A 242 ∩ A 244 = {13120, 14560}`
example : (A 242 ∩ A 244).card = 2 := by decide +kernel
example : A 242 ∩ A 244 = {13120, 14560} := by decide +kernel

-- the key membership lemma at `a = 1`, `b = 4`, `q = 13`
example : 160 ∈ A 26 ∩ A 28 := by
  simpa using ErdosSwarm.Erdos443.mem_inter (a := 1) (b := 4) (q := 13) rfl le_rfl (by norm_num)

/--
info: 'ErdosSwarm.Erdos443.parts_i' depends on axioms: [propext, Classical.choice, Quot.sound]
-/
#guard_msgs in
#print axioms ErdosSwarm.Erdos443.parts_i

/--
info: 'ErdosSwarm.Results.erdos_443_parts_i' depends on axioms: [propext, Classical.choice, Quot.sound]
-/
#guard_msgs in
#print axioms ErdosSwarm.Results.erdos_443_parts_i
