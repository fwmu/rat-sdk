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

theorem further (a : Ptr) (x y : Nat) : a + UInt64.ofNat x + UInt64.ofNat y = a + UInt64.ofNat (x + y) := by
  rw [UInt64.add_assoc, ← UInt64.ofNat_add]

theorem eight_times (q : UInt64) : q * 8 = UInt64.ofNat (8 * q.toNat) := by
  apply UInt64.toNat_inj.mp
  have e : (8 : UInt64).toNat = 8 := rfl
  simp only [UInt64.toNat_mul, UInt64.toNat_ofNat', e]
  omega

theorem words_sound (a b k : UInt64) : ∀ (m : Nat) (i : UInt64) (s s' : SvmState), (k - i).toNat = m → words a b i k s = .ok () s' →
    s' = s ∧ ∀ j, i.toNat ≤ j → j < k.toNat → s.readU64 (a + UInt64.ofNat (8 * j)) = s.readU64 (b + UInt64.ofNat (8 * j)) := by
  intro m
  induction m using Nat.strongRecOn with
  | ind m ih =>
    intro i s s' hm h
    unfold words at h
    by_cases done : i ≥ k
    · simp only [dif_pos done, Pure.pure, SolanaM.pure, SvmStep.ok.injEq, true_and] at h
      have := UInt64.le_iff_toNat_le.mp done
      exact ⟨h.symm, fun j _ _ => by omega⟩
    · simp only [dif_neg done] at h
      replace h := of_inputAddr_bind (of_inputAddr_bind h)
      simp only [bind_ok_iff, require_ok_iff, rawLoadU64_ok_iff] at h
      obtain ⟨_, _, ⟨rfl, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨eq, rfl⟩, h⟩ := h
      replace eq := eq_of_beq eq
      obtain ⟨next, lt⟩ := nearer done
      obtain ⟨rfl, rest⟩ := ih _ (hm ▸ lt) _ _ _ rfl h
      refine ⟨rfl, fun j hi hk => ?_⟩
      by_cases now : j = i.toNat
      · subst now
        rw [eight_times] at eq
        exact eq
      · exact rest j (by omega) hk

theorem bytes_sound (a b k : UInt64) : ∀ (m : Nat) (i : UInt64) (s s' : SvmState), (k - i).toNat = m → bytes a b i k s = .ok () s' →
    s' = s ∧ ∀ j, i.toNat ≤ j → j < k.toNat → s.mem (a + UInt64.ofNat j) = s.mem (b + UInt64.ofNat j) := by
  intro m
  induction m using Nat.strongRecOn with
  | ind m ih =>
    intro i s s' hm h
    unfold bytes at h
    by_cases done : i ≥ k
    · simp only [dif_pos done, Pure.pure, SolanaM.pure, SvmStep.ok.injEq, true_and] at h
      have := UInt64.le_iff_toNat_le.mp done
      exact ⟨h.symm, fun j _ _ => by omega⟩
    · simp only [dif_neg done] at h
      replace h := of_inputAddr_bind (of_inputAddr_bind h)
      simp only [bind_ok_iff, require_ok_iff, rawLoadU8_ok_iff] at h
      obtain ⟨_, _, ⟨rfl, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨eq, rfl⟩, h⟩ := h
      replace eq := eq_of_beq eq
      obtain ⟨next, lt⟩ := nearer done
      obtain ⟨rfl, rest⟩ := ih _ (hm ▸ lt) _ _ _ rfl h
      refine ⟨rfl, fun j hi hk => ?_⟩
      by_cases now : j = i.toNat
      · subst now
        rw [UInt64.ofNat_toNat]
        exact eq
      · exact rest j (by omega) hk

theorem same_sound {a b n : UInt64} {s s' : SvmState} (h : same a b n s = .ok () s') :
    s' = s ∧ ∀ i < n.toNat, s.mem (a + UInt64.ofNat i) = s.mem (b + UInt64.ofNat i) := by
  unfold same at h
  simp only [bind_ok_iff, require_ok_iff] at h
  obtain ⟨_, _, ⟨_, rfl⟩, _, _, w, h⟩ := h
  obtain ⟨rfl, w⟩ := words_sound _ _ _ _ _ _ _ rfl w
  obtain ⟨rfl, t⟩ := bytes_sound _ _ _ _ _ _ _ rfl h
  refine ⟨rfl, fun i hi => ?_⟩
  have q : (n / 8).toNat = n.toNat / 8 := UInt64.toNat_div n 8
  have r : (n &&& 7).toNat = n.toNat % 8 := by rw [UInt64.toNat_and]; exact Nat.and_two_pow_sub_one_eq_mod n.toNat 3
  by_cases early : i < 8 * (n.toNat / 8)
  · have e := bytes_of_word (w (i / 8) (Nat.zero_le _) (by omega)) (k := i % 8) (by omega)
    rw [further, further, show 8 * (i / 8) + i % 8 = i by omega] at e
    exact e
  · have e := t (i - 8 * (n.toNat / 8)) (Nat.zero_le _) (by omega)
    rw [eight_times, q, further, further, show 8 * (n.toNat / 8) + (i - 8 * (n.toNat / 8)) = i by omega] at e
    exact e

theorem isSquads_sound {p : Ptr} {s s' : SvmState} (h : isSquads p s = .ok () s') : s' = s ∧ readPubkey s p = squads := by
  unfold isSquads at h
  simp only [bind_ok_iff, require_ok_iff, rawLoadU64_ok_iff] at h
  obtain ⟨_, _, ⟨rfl, rfl⟩, _, _, ⟨a, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨b, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨c, rfl⟩, _, _, ⟨rfl, rfl⟩, d, rfl⟩ := h
  exact ⟨rfl, by simp only [readPubkey, squads, eq_of_beq a, eq_of_beq b, eq_of_beq c, eq_of_beq d]⟩

/-- If the check passes, the proposal on chain is the one that was shown, and nothing was changed. -/
theorem check_sound {p c shown len : Ptr} {s s' : SvmState} (h : check p c shown len s = .ok () s') :
    s' = s ∧ OnlyWhatWasShown s p c shown len := by
  unfold check at h
  simp only [bind_ok_iff, require_ok_iff, rawLoadU64_ok_iff, pubkeyEq_ok_iff] at h
  obtain ⟨_, _, o1, _, _, o2, h⟩ := h
  obtain ⟨rfl, o1⟩ := isSquads_sound o1
  obtain ⟨rfl, o2⟩ := isSquads_sound o2
  obtain ⟨_, _, ⟨rfl, rfl⟩, _, _, ⟨_, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨_, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨k1, rfl⟩,
    _, _, ⟨rfl, rfl⟩, _, _, ⟨k2, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨m, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨rfl, rfl⟩, _, _, ⟨e, rfl⟩,
    _, _, ⟨l, rfl⟩, eq⟩ := h
  obtain ⟨rfl, bytes⟩ := same_sound eq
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
