import Percolator.Core.Audit.Cranks
import Percolator.Core.Audit.Takeover

/-!
# A market that works in practice

Anybody can create a market with any sound settings (`Audit/CreateMarket.lean`), and that stays so. Some sound settings
make a market that is of little use: its price can get stuck on rounding, one missed price ends it, or nobody is paid
for taking over a small position. `PracticalMarket` says which settings and which price avoid that. No program checks
it: it is for whoever shows, lists or audits a market.

All settings are fixed when the market is created. Only the mark changes, so `moves` can stop holding when the price
falls.
-/
set_option autoImplicit false

namespace Percolator.Core.Audit.Practical
open LeanSVM LeanSVM.Verify Percolator Percolator.Core Percolator.Core.Audit

/-- `keeperFee`: what one takeover has to pay, in the smallest unit of the dollar. -/
structure PracticalMarket (m : Rec.Market) (keeperFee : Nat) : Prop where
  /-- One late price does not end the market: 32 slots are eight turns of one leader. -/
  patient : 32 ≤ m.maxStaleness.toNat
  /-- The price can move by one unit, also in the very next slot, when the step is half of `maxMoveBps`, rounded down.
      The half is rounded before it is multiplied. So `20_000 ≤ markPrice * maxMoveBps` is not enough: see
      `HalfIsRoundedFirst`. -/
  moves : 10000 ≤ m.markPrice.toNat * (m.maxMoveBps.toNat / 2)
  /-- A position can be taken over in pieces: each piece frees more margin than its fee. -/
  pieces : m.liqFeeBps < m.mmBps
  /-- The fee on the smallest piece. -/
  pays : 0 < keeperFee ∧ keeperFee ≤ m.minMm.toNat * m.liqFeeBps.toNat / m.mmBps.toNat

/-- 1. **Nobody winds the market down early.** As long as its last price is at most 32 slots old, `StartWindDown` is
    refused. So if the price key sends a price every 28 slots, a leader who keeps it out of his four slots cannot end
    the market. -/
def NoEarlyWindDown : Prop := ∀ (d : Cranks.WindDown) (keeperFee : Nat), PracticalMarket d.mkt.before keeperFee →
  d.c.slot.toNat ≤ d.mkt.before.lastOracleSlot.toNat + 32 → ¬ d.ok

/-- 2. **Rounding never stops the price.** Every price update may move the mark by at least one unit, in the next slot
    and in any later one. The other rules of an update still hold: the size limit of the market and the room of its
    indexes (`Cranks.Price.Allowed`). -/
def PriceCanMove : Prop := ∀ (d : Cranks.Price) (keeperFee : Nat), PracticalMarket d.mkt.before keeperFee →
  1 ≤ d.budget

/-- 3. **A takeover pays the keeper.** Whoever takes at least the smallest piece gets at least `keeperFee`, if the part
    of the lock that goes with it holds that much. A lock that is nearly empty still pays less: no setting changes
    that (`Takeover`, sentence 6). Every takeover that leaves a part of the position takes at least the smallest piece
    (sentence 5). -/
def TakeoverPaysKeeper : Prop := ∀ (r : TakeoverText.Call) (keeperFee : Nat), r.Happened → let h := r.hit
  PracticalMarket h.m keeperFee → h.smallest ≤ h.qty →
  keeperFee * h.x.rawBasis.toNat ≤ h.x.lockedMm.toNat * h.gone →
  TakeoverText.cash r.taker.before + keeperFee ≤ TakeoverText.cash r.taker.after

/-- 4. Why `moves` halves first. At a mark of 6,667 and `maxMoveBps = 3`, the mark times the setting is above 20,000,
    and still an update in the next slot may not move the price at all: half of 3 is 1, and one part in 10,000 of 6,667
    is less than one unit. -/
def HalfIsRoundedFirst : Prop := 20000 ≤ 6667 * 3 ∧ ∀ d : Cranks.Price, d.mkt.before.markPrice = 6667 →
  d.mkt.before.maxMoveBps = 3 → d.dt = 1 → d.budget = 0

/-- The settings can be met: a market at 1 dollar with a step of 0.2%, a margin of 10%, a fee of 0.5%, a smallest
    margin of 1 dollar and 150 slots of patience pays at least 5 cents. -/
def Example : Prop := ∃ m : Rec.Market, PracticalMarket m 50000

def Promises : Prop := NoEarlyWindDown ∧ PriceCanMove ∧ TakeoverPaysKeeper ∧ HalfIsRoundedFirst ∧ Example

end Percolator.Core.Audit.Practical
