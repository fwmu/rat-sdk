/-
  What `Seen` promises, for every possible input. Read `OnlyWhatWasShown` and the two theorems at the end. Lean checks the rest.
-/
import Seen
import LeanSVM.Verify.Specs
import LeanSVM.Verify.HandlerCpiWriteback
import LeanSVM.Verify.InputCpiSpecs

open LeanSVM LeanSVM.Verify

namespace Seen

/-- Squads, as four numbers. -/
def squads : Pubkey := ⟨0x6823e247cec48106, 0x09af87c85e55b1b8, 0xf5a36cb6fb7efc2e, 0xa8b79cacd468bf2f⟩

/-- `p` and `c` are accounts in the runtime's layout: the owner is at 40, the data's length at 80, and the data at 88. -/
structure OnlyWhatWasShown (s : SvmState) (p c shown len : Ptr) : Prop where
  /-- Squads owns both accounts. -/
  proposal_is_from_squads : readPubkey s (p + 40) = squads
  content_is_from_squads : readPubkey s (c + 40) = squads
  /-- The first is a proposal. The second says what a proposal does: a transaction, or new settings. -/
  is_proposal : s.readU64 (p + 88) = 0x21358874bbbd5e1a
  is_content : s.readU64 (c + 88) = 0xcfa20e5164a2faa8 ∨ s.readU64 (c + 88) = 0x708b8b712304085e
  /-- They belong to the same multisig, and have the same number in it. -/
  same_multisig : readPubkey s (p + 96) = readPubkey s (c + 96)
  same_number : s.readU64 (p + 128) = s.readU64 (c + 160)
  /-- What was shown is as long as what is on chain, and no byte differs. -/
  same_length : s.readU64 (c + 80) = len
  same_bytes : ∀ i < len.toNat, s.mem (c + 88 + UInt64.ofNat i) = s.mem (shown + UInt64.ofNat i)

theorem bytes_of_word {s : SvmState} {a b : Ptr} (h : s.readU64 a = s.readU64 b) {k : Nat} (hk : k < 8) :
    s.mem (a + UInt64.ofNat k) = s.mem (b + UInt64.ofNat k) := by
  have := congrArg (fun w => (u64ToLeBytes w)[k]?) h
  rw [HandlerCpiWriteback.u64ToLeBytes_readU64_get _ _ _ hk, HandlerCpiWriteback.u64ToLeBytes_readU64_get _ _ _ hk] at this
  exact Option.some.inj this

theorem step_on (a k : Ptr) (i : Nat) (h : k.toNat ≤ i) : a + UInt64.ofNat i = a + k + UInt64.ofNat (i - k.toNat) := by
  rw [UInt64.add_assoc]; congr 1
  apply UInt64.toNat_inj.mp
  simp only [UInt64.toNat_add, UInt64.toNat_ofNat']
  have := k.toNat_lt
  omega

theorem same_sound : ∀ (m : Nat) (a b n : UInt64) (s s' : SvmState), n.toNat = m → same a b n s = .ok true s' →
    s' = s ∧ ∀ i < n.toNat, s.mem (a + UInt64.ofNat i) = s.mem (b + UInt64.ofNat i) := by
  intro m
  induction m using Nat.strongRecOn with
  | ind m ih =>
    intro a b n s s' hm h
    unfold same at h
    by_cases zero : n = 0
    · subst zero
      simp only [↓reduceDIte, Pure.pure, SolanaM.pure, SvmStep.ok.injEq, true_and] at h
      exact ⟨h.symm, fun i hi => absurd hi (by simp)⟩
    · by_cases eight : 8 ≤ n
      · simp only [dif_neg zero, dif_pos eight] at h
        replace h := of_inputAddr_bind (of_inputAddr_bind h)
        simp only [Bind.bind, SolanaM.bind, rawLoadU64] at h
        by_cases eq : s.readU64 (a + (n - 8)) = s.readU64 (b + (n - 8))
        · simp only [eq, bne_self_eq_false, Bool.false_eq_true, ↓reduceIte] at h
          have lt := less (k := 8) (by decide) eight
          obtain ⟨rfl, rest⟩ := ih _ (hm ▸ lt) _ _ _ _ _ rfl h
          refine ⟨rfl, fun i hi => ?_⟩
          by_cases early : i < (n - 8).toNat
          · exact rest i early
          · have e : (8 : UInt64).toNat = 8 := rfl
            have size := UInt64.toNat_sub_of_le _ _ eight
            rw [step_on a (n - 8) i (by omega), step_on b (n - 8) i (by omega)]
            exact bytes_of_word eq (by omega)
        · simp [bne_iff_ne.mpr eq, Pure.pure, SolanaM.pure] at h
      · simp only [dif_neg zero, dif_neg eight] at h
        replace h := of_inputAddr_bind (of_inputAddr_bind h)
        simp only [Bind.bind, SolanaM.bind, rawLoadU8] at h
        by_cases eq : s.readU8 (a + (n - 1)) = s.readU8 (b + (n - 1))
        · simp only [eq, bne_self_eq_false, Bool.false_eq_true, ↓reduceIte] at h
          have one := one_le zero
          have lt := less (k := 1) (by decide) one
          obtain ⟨rfl, rest⟩ := ih _ (hm ▸ lt) _ _ _ _ _ rfl h
          refine ⟨rfl, fun i hi => ?_⟩
          by_cases early : i < (n - 1).toNat
          · exact rest i early
          · have e : (1 : UInt64).toNat = 1 := rfl
            have size := UInt64.toNat_sub_of_le _ _ one
            have last : i - (n - 1).toNat = 0 := by omega
            have z : ∀ q : UInt64, q + UInt64.ofNat 0 = q := fun q => UInt64.add_zero q
            rw [step_on a (n - 1) i (by omega), step_on b (n - 1) i (by omega), last, z, z]
            exact eq
        · simp [bne_iff_ne.mpr eq, Pure.pure, SolanaM.pure] at h

theorem isSquads_sound {p : Ptr} {s s' : SvmState} (h : isSquads p s = .ok true s') : s' = s ∧ readPubkey s p = squads := by
  unfold isSquads at h
  simp only [Bind.bind, SolanaM.bind, rawLoadU64, Pure.pure, SolanaM.pure] at h
  by_cases h0 : s.readU64 p = 0x6823e247cec48106 <;>
  by_cases h1 : s.readU64 (p + 8) = 0x09af87c85e55b1b8 <;>
  by_cases h2 : s.readU64 (p + 16) = 0xf5a36cb6fb7efc2e <;>
  by_cases h3 : s.readU64 (p + 24) = 0xa8b79cacd468bf2f <;>
  simp_all [readPubkey, squads, SolanaM.pure, SolanaM.bind, rawLoadU64]

/-- If the check passes, the proposal on chain is the one that was shown, and nothing was changed. -/
theorem check_sound {p c shown len : Ptr} {s s' : SvmState} (h : check p c shown len s = .ok () s') :
    s' = s ∧ OnlyWhatWasShown s p c shown len := by
  unfold check at h
  simp only [bind_ok_iff, require_ok_iff, rawLoadU64_ok_iff, pubkeyEq_ok_iff] at h
  obtain ⟨b1, t1, o1, _, _, ⟨r1, rfl⟩, b2, t2, o2, _, _, ⟨r2, rfl⟩, h⟩ := h
  subst r1 r2
  obtain ⟨rfl, o1⟩ := isSquads_sound o1
  obtain ⟨rfl, o2⟩ := isSquads_sound o2
  obtain ⟨_, _, ⟨rfl, rfl⟩, _, _, ⟨_, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨_, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨k1, rfl⟩,
    _, _, ⟨rfl, rfl⟩, _, _, ⟨k2, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨m, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨e, rfl⟩,
    _, _, ⟨l, rfl⟩, b, t, eq, r, rfl⟩ := h
  subst r
  obtain ⟨rfl, bytes⟩ := same_sound _ _ _ _ _ _ rfl eq
  simp only [beq_iff_eq, decide_eq_true_eq] at l
  exact ⟨rfl, o1, o2, by simpa using k1, by simpa using k2, by simpa using m, by simpa using e, l, by rw [← l]; exact bytes⟩

/-- **The whole program.** `accs` are the accounts that the runtime hands over, and `len` is the length of the instruction's data.
If `Seen` lets a transaction go on, there are two accounts, and the second one holds exactly the bytes that were signed. -/
theorem seen_sound {input : Ptr} {s s' : SvmState} {accs : List SerializedAccSpec} {len : UInt64}
    (valid : ValidSerializedInput s input accs len) (h : entrypoint input s = .ok () s') :
    s' = s ∧ accs.length = 2 ∧
      OnlyWhatWasShown s (accPtr input accs 0) (accPtr input accs 1) (afterAccsPtr input accs + 8) len := by
  unfold entrypoint at h
  simp only [bind_ok_iff, require_ok_iff, rawLoadU64_ok_iff] at h
  obtain ⟨n, _, ⟨rfl, rfl⟩, _, _, ⟨few, rfl⟩, ⟨p, c, shown, pid⟩, _, parsed, h⟩ := h
  obtain ⟨rfl, two, rfl, rfl, rfl, rfl, _, _⟩ := valid.parseStrict2_ok parsed
  obtain ⟨rfl, all⟩ := check_sound h
  refine ⟨rfl, ?_, all⟩
  have few := UInt64.le_iff_toNat_le.mp (of_decide_eq_true few)
  rw [valid.numAccsEq, UInt64.toNat_ofNat', Nat.mod_eq_of_lt valid.lenLt64] at few
  have : (2 : UInt64).toNat = 2 := rfl
  omega

end Seen

#print axioms Seen.seen_sound
