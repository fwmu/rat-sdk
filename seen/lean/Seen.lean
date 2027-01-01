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

/-- Whether the 32 bytes at `p` are SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf, version 4 of Squads. -/
@[noinline] def isSquads (p : Ptr) : SolanaM Bool := do
  let a ← rawLoadU64 p
  if a != 0x6823e247cec48106 then return false
  let b ← rawLoadU64 (p + 8)
  if b != 0x09af87c85e55b1b8 then return false
  let c ← rawLoadU64 (p + 16)
  if c != 0xf5a36cb6fb7efc2e then return false
  let d ← rawLoadU64 (p + 24)
  return d == 0xa8b79cacd468bf2f

theorem less {n k : UInt64} (pos : 0 < k.toNat) (le : k ≤ n) : (n - k).toNat < n.toNat := by
  have := UInt64.le_iff_toNat_le.mp le
  rw [UInt64.toNat_sub_of_le _ _ le]; omega

theorem one_le {n : UInt64} (h : ¬ n = 0) : (1 : UInt64) ≤ n := by
  have : n.toNat ≠ 0 := fun z => h (UInt64.toNat_inj.mp z)
  exact UInt64.le_iff_toNat_le.mpr (by show 1 ≤ n.toNat; omega)

/-- Whether the `n` bytes at `a` and at `b` are the same. From the end, eight at a time, and the last few one by one.
(From the end, because `--certify` gives up on a loop that moves a pointer through an account: its range grows by eight a turn.
`inputAddr` is for the certificate too: it shows that the loop reads the transaction's input and nothing else.) -/
def same (a b n : UInt64) : SolanaM Bool :=
  if zero : n = 0 then pure true
  else if eight : 8 ≤ n then do
    let p ← inputAddr (a + (n - 8)) 8
    let q ← inputAddr (b + (n - 8)) 8
    let x ← rawLoadU64 p
    let y ← rawLoadU64 q
    if x != y then return false
    same a b (n - 8)
  else do
    let p ← inputAddr (a + (n - 1)) 1
    let q ← inputAddr (b + (n - 1)) 1
    let x ← rawLoadU8 p
    let y ← rawLoadU8 q
    if x != y then return false
    same a b (n - 1)
termination_by n.toNat
decreasing_by
  · exact less (by decide) eight
  · exact less (by decide) (one_le zero)

/-- `p` is the proposal and `c` what it does, as the runtime lays accounts out. `shown` are the `len` bytes that were signed. -/
@[inline] def check (p c shown len : Ptr) : SolanaM Unit := do
  let squadsP ← isSquads (p + 40)
  SolanaM.require squadsP notSquads
  let squadsC ← isSquads (c + 40)
  SolanaM.require squadsC notSquads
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
  let seen ← same (c + 88) shown cLen
  SolanaM.require seen notWhatYouSaw

/-- Exactly two accounts, and neither is a copy of an earlier one. -/
def entrypoint (input : Ptr) : SolanaM Unit := do
  let n ← rawLoadU64 input
  SolanaM.require (n ≤ 2) Err.notEnoughAccountKeys
  let (p, c, shown, _) ← Input.parseStrict2 input
  check p c shown.ptr shown.len

end Seen
