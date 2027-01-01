/-
  Makes a multisig vote count only for what its signer saw.

  An approval in Squads names a proposal by its address and says nothing about what the proposal does.
  This program goes before the approval, in the same transaction, and its data is the whole proposal as the signer's
  screen showed it. If the one on chain differs in a single byte, the transaction fails and there is no vote.

  Accounts: the proposal, and the account that says what it does.
  Data: every byte of that second account.
-/
import LeanSVM.Types
import LeanSVM.Runtime
import LeanSVM.Input

open LeanSVM

namespace Seen

def notSquads : UInt64 := 10
def notAProposal : UInt64 := 11
def otherProposal : UInt64 := 12
def notWhatYouSaw : UInt64 := 13

/-- The 32 bytes at `p` have to be SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf, version 4 of Squads. -/
@[noinline] def isSquads (p : Ptr) : SolanaM Unit := do
  let a ← rawLoadU64 p
  SolanaM.require (a == 0x6823e247cec48106) notSquads
  let b ← rawLoadU64 (p + 8)
  SolanaM.require (b == 0x09af87c85e55b1b8) notSquads
  let c ← rawLoadU64 (p + 16)
  SolanaM.require (c == 0xf5a36cb6fb7efc2e) notSquads
  let d ← rawLoadU64 (p + 24)
  SolanaM.require (d == 0xa8b79cacd468bf2f) notSquads

theorem nearer {i k : UInt64} (h : ¬ i ≥ k) : (i + 1).toNat = i.toNat + 1 ∧ (k - (i + 1)).toNat < (k - i).toNat := by
  have lt : i.toNat < k.toNat := by
    have : ¬ k.toNat ≤ i.toNat := fun le => h (UInt64.le_iff_toNat_le.mpr le)
    omega
  have one : (1 : UInt64).toNat = 1 := rfl
  have := k.toNat_lt
  have next : (i + 1).toNat = i.toNat + 1 := by rw [UInt64.toNat_add, one]; omega
  refine ⟨next, ?_⟩
  rw [UInt64.toNat_sub_of_le _ _ (UInt64.le_iff_toNat_le.mpr (by omega)), UInt64.toNat_sub_of_le _ _ (UInt64.le_iff_toNat_le.mpr (by omega)), next]
  omega

/-- The words `i` to `k` at `a` and at `b` have to be the same.
(It counts up by one and `a` and `b` stay put, because that is a loop that `lean-svm certify` can follow. `inputAddr` is for the
certificate too: it shows that the loop reads the transaction's input and nothing else.) -/
def words (a b i k : UInt64) : SolanaM Unit :=
  if done : i ≥ k then pure ()
  else do
    let p ← inputAddr (a + i * 8) 8
    let q ← inputAddr (b + i * 8) 8
    let x ← rawLoadU64 p
    let y ← rawLoadU64 q
    SolanaM.require (x == y) notWhatYouSaw
    words a b (i + 1) k
termination_by (k - i).toNat
decreasing_by exact (nearer done).2

/-- The same for the bytes `i` to `k`. -/
def bytes (a b i k : UInt64) : SolanaM Unit :=
  if done : i ≥ k then pure ()
  else do
    let p ← inputAddr (a + i) 1
    let q ← inputAddr (b + i) 1
    let x ← rawLoadU8 p
    let y ← rawLoadU8 q
    SolanaM.require (x == y) notWhatYouSaw
    bytes a b (i + 1) k
termination_by (k - i).toNat
decreasing_by exact (nearer done).2

/-- The `n` bytes at `a` and at `b` have to be the same: first the whole words, and then the last few bytes.
More than 4 KB is refused. No transaction that carries a proposal is that long, and `--certify` has to know where the loop ends. -/
@[inline] def same (a b n : UInt64) : SolanaM Unit := do
  let k := n / 8
  SolanaM.require (k ≤ 512) notWhatYouSaw
  words a b 0 k
  bytes (a + k * 8) (b + k * 8) 0 (n &&& 7)

/-- `p` is the proposal and `c` what it does, as the runtime lays accounts out. `shown` are the `len` bytes that were signed. -/
@[inline] def check (p c shown len : Ptr) : SolanaM Unit := do
  isSquads (p + 40)
  isSquads (c + 40)
  let pLen ← rawLoadU64 (p + 80)
  SolanaM.require (pLen ≥ 48) notAProposal
  let cLen ← rawLoadU64 (c + 80)
  SolanaM.require (cLen ≥ 80) notAProposal
  let pKind ← rawLoadU64 (p + 88)
  SolanaM.require (pKind == 0x21358874bbbd5e1a) notAProposal
  let cKind ← rawLoadU64 (c + 88)
  SolanaM.require (cKind == 0xcfa20e5164a2faa8 || cKind == 0x708b8b712304085e) notAProposal
  let squad ← pubkeyEq (p + 96) (c + 96)
  SolanaM.require squad otherProposal
  let pNumber ← rawLoadU64 (p + 128)
  let cNumber ← rawLoadU64 (c + 160)
  SolanaM.require (pNumber == cNumber) otherProposal
  SolanaM.require (cLen == len) notWhatYouSaw
  same (c + 88) shown cLen

/-- Exactly two accounts, and neither is a copy of an earlier one. -/
def entrypoint (input : Ptr) : SolanaM Unit := do
  let n ← rawLoadU64 input
  SolanaM.require (n ≤ 2) Err.notEnoughAccountKeys
  let (p, c, shown, _) ← Input.parseStrict2 input
  check p c shown.ptr shown.len

end Seen
