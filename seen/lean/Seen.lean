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

theorem less {n k : UInt64} (pos : 0 < k.toNat) (le : k ≤ n) : (n - k).toNat < n.toNat := by
  have := UInt64.le_iff_toNat_le.mp le
  rw [UInt64.toNat_sub_of_le _ _ le]; omega

theorem one_le {n : UInt64} (h : ¬ n = 0) : (1 : UInt64) ≤ n := by
  have : n.toNat ≠ 0 := fun z => h (UInt64.toNat_inj.mp z)
  exact UInt64.le_iff_toNat_le.mpr (by show 1 ≤ n.toNat; omega)

/-- The `k` words at `a` and at `b` have to be the same, from the last one to the first.
(The pointers stay where they are and `k` goes down by one, because that is the kind of loop that a certificate can follow.
The address has no `k - 1` in it: the compiler would share it with the last line, and the certificate would lose sight of it.
`inputAddr` is for the certificate too: it shows that the loop reads the transaction's input and nothing else.) -/
def words (a b k : UInt64) : SolanaM Unit :=
  if zero : k = 0 then pure ()
  else do
    let p ← inputAddr (a + k * 8 - 8) 8
    let q ← inputAddr (b + k * 8 - 8) 8
    let x ← rawLoadU64 p
    let y ← rawLoadU64 q
    SolanaM.require (x == y) notWhatYouSaw
    words a b (k - 1)
termination_by k.toNat
decreasing_by exact less (by decide) (one_le zero)

/-- The same for `k` bytes. -/
def bytes (a b k : UInt64) : SolanaM Unit :=
  if zero : k = 0 then pure ()
  else do
    let p ← inputAddr (a + k - 1) 1
    let q ← inputAddr (b + k - 1) 1
    let x ← rawLoadU8 p
    let y ← rawLoadU8 q
    SolanaM.require (x == y) notWhatYouSaw
    bytes a b (k - 1)
termination_by k.toNat
decreasing_by exact less (by decide) (one_le zero)

/-- The `n` bytes at `a` and at `b` have to be the same: first the whole words, and then the last few bytes. -/
@[inline] def same (a b n : UInt64) : SolanaM Unit := do
  words a b (n / 8)
  bytes (a + n / 8 * 8) (b + n / 8 * 8) (n % 8)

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
