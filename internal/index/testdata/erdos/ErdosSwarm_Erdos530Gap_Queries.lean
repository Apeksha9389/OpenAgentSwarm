import ErdosSwarm.Erdos530Gap.Data

/-!
# The five queries in the graph refinement for Erdős #530

Fixing one eligible face as a function of the pre-query state lets a list of yes-step
indices determine the whole terminal pair. Links are taken before any vertices leave.
The rule order is that of the graph refinement lemma in
`experiments/erdos530/upper-canonical-deletion/NOTES.md`, §1.
-/

namespace ErdosSwarm.Erdos530Gap.Refinement

open Finset

abbrev Faces := Finset (Finset ℕ)

structure State where
  fixed : Finset ℕ
  live : Finset ℕ
  edges : Faces
  triples : Faces

def State.leaf (s : State) : Leaf where
  fixed := s.fixed
  live := s.live
  graph :=
    { Adj := fun x y => x ≠ y ∧ {x, y} ∈ s.edges
      symm := ⟨fun x y ⟨hne, he⟩ => ⟨hne.symm, by simpa only [pair_comm y x] using he⟩⟩
      loopless := ⟨fun _ h => h.1 rfl⟩ }

def active (s : State) : Faces :=
  ((additiveQuadruples s.live).image fun (a, b, c, f) => {a, b, c, f}).filter
    fun q => ∀ t ∈ s.edges ∪ s.triples, ¬ t ⊆ q

inductive LinkAction where
  | removeVertices | insertEdges | insertTriples

structure Query where
  face : Finset ℕ
  link : Faces
  action : LinkAction

noncomputable def chooseQuery (s : State) (family : Faces) (width degree : ℕ)
    (action : LinkAction) : Option Query := by
  classical
  let containing (q : Finset ℕ) := family.filter fun t => q ⊆ t
  let candidates := (s.live.powersetCard width).filter fun q => degree ≤ (containing q).card
  exact if h : candidates.Nonempty then
    let q := Classical.choose h
    some ⟨q, (containing q).image (fun t => t \ q), action⟩
  else none

noncomputable def query (s : State) (l : ℕ) : Option Query :=
  [chooseQuery s s.edges 1 l .removeVertices,
   chooseQuery s s.triples 2 l .removeVertices,
   chooseQuery s s.triples 1 (l ^ 2) .insertEdges,
   chooseQuery s (active s) 2 (l ^ 2) .insertEdges,
   chooseQuery s (active s) 1 (l ^ 3) .insertTriples].findSome? id

def advance (s : State) (q : Query) (yes : Bool) : State :=
  let (remove, newEdges, newTriples) : Finset ℕ × Faces × Faces :=
    if yes then
      match q.action with
      | .removeVertices => (q.face ∪ q.link.biUnion id, ∅, ∅)
      | .insertEdges => (q.face, q.link, ∅)
      | .insertTriples => (q.face, ∅, q.link)
    else if q.face.card = 1 then (q.face, ∅, ∅) else (∅, {q.face}, ∅)
  let live := s.live \ remove
  let edges := (s.edges ∪ newEdges).filter fun t => t ⊆ live
  { fixed := if yes then s.fixed ∪ q.face else s.fixed
    live := live
    edges := edges
    triples := (s.triples ∪ newTriples).filter fun t => t ⊆ live ∧ ∀ e ∈ edges, ¬ e ⊆ t }

/-- The state and the indices of all effective yes answers after `i` steps.
After termination every additional step is the identity. -/
noncomputable def run (C : Finset ℕ) (l : ℕ) (answer : ℕ → Finset ℕ → Bool) :
    ℕ → State × Finset ℕ
  | 0 => (⟨∅, C, ∅, ∅⟩, ∅)
  | i + 1 =>
    let (s, Y) := run C l answer i
    match query s l with
    | none => (s, Y)
    | some q =>
      let yes := answer i q.face
      (advance s q yes, if yes then insert i Y else Y)

def steps (C : Finset ℕ) : ℕ := C.card + C.card.choose 2

noncomputable def level (m : ℝ) : ℕ := ⌈m ^ (1 / 4 : ℝ)⌉₊

noncomputable def follow (C : Finset ℕ) (l : ℕ) (I : Finset ℕ) : State × Finset ℕ :=
  run C l (fun _ q => decide (q ⊆ I)) (steps C)

noncomputable def decode (C : Finset ℕ) (l : ℕ) (Y : Finset ℕ) : Leaf :=
  (run C l (fun i _ => decide (i ∈ Y)) (steps C)).1.leaf

end ErdosSwarm.Erdos530Gap.Refinement
