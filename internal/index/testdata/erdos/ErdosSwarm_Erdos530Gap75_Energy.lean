import ErdosSwarm.Erdos530Gap75.Data
import ErdosSwarm.Erdos530Gap78.Energy

/-!
# Missing energy for the 74/75 cover in Erdős #530

In §1 of `experiments/erdos530/upper-smaller-k3/NOTES.md`, the kernel is a weighted sum of
eight normalized tents. At mesh spacing `32/M`, each tent has right-endpoint sum at most
`M/64`, independently of its width. The same bound holds for the kernel because its
coefficients sum to one.
-/

namespace ErdosSwarm.Erdos530Gap75

open Finset

/-- The right-endpoint sum of a unit-integral tent of any positive width on the mesh
`32/M` is at most its positive half-integral divided by the mesh spacing. -/
theorem tent_sum_le {M : ℕ} (hM : 0 < M) {h : ℝ} (hh : 0 < h) :
    ∑ d ∈ Icc 1 M, tent h (32 * (d : ℝ) / M) ≤ (M : ℝ) / 64 := by
  have hM' : (0 : ℝ) < M := by exact_mod_cast hM
  have hstep : 0 < 32 / ((M : ℝ) * h) := by positivity
  have htent (d : ℕ) : tent h (32 * (d : ℝ) / M) =
      max 0 (1 - (d : ℝ) * (32 / (M * h))) / h := by
    rw [tent, abs_of_nonneg (by positivity : 0 ≤ 32 * (d : ℝ) / M), div_div,
      ← mul_div_assoc, mul_comm (d : ℝ) 32]
  simp_rw [htent]
  rw [← sum_div, div_le_iff₀ hh]
  calc
    _ ≤ 1 / (2 * (32 / ((M : ℝ) * h))) := Erdos530Gap78.tent_sum_le _ hstep M
    _ = M / 64 * h := by
      field_simp
      norm_num

/-- The right-endpoint sum of the eight tents in the kernel (1) of the note. -/
theorem kernel_sum_le {M : ℕ} (hM : 0 < M) :
    ∑ d ∈ Icc 1 M, kernel (32 * (d : ℝ) / M) ≤ (M : ℝ) / 64 := by
  let B := (M : ℝ) / 64
  calc
    _ ≤ B / 4 + (4 * B + 2 * B + 7 * B + 10 * B + 5 * B + 37 * B + 10 * B) / 100 := by
      simp only [kernel, sum_add_distrib, ← sum_div, ← mul_sum]
      gcongr <;> exact tent_sum_le hM (by norm_num)
    _ = B := by ring

/-- The missing-energy inequality in §1 of the note, before (3). Sidon uniqueness
accounts for the positive differences and the diagonal contributes `S.card * kernel 0`. -/
theorem missing_energy : MissingEnergy := by
  intro M S hM hS hsid
  exact Erdos530Gap78.missing_energy_of_kernel kernel kernel_neg hS hsid (kernel_sum_le hM)

end ErdosSwarm.Erdos530Gap75
