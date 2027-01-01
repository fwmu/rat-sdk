import Percolator.Core.Audit.PracticalMarket
import Percolator.Core.Proofs.Cranks
import Percolator.Core.Proofs.TakeoverCalls
import Percolator.Core.Proofs.TradeSentence11

/-! # Proofs of `Percolator.Core.Audit.Practical` -/
set_option autoImplicit false

namespace Percolator.Core.Audit.Practical
open LeanSVM LeanSVM.Verify LeanSVM.Verify.Query Percolator Percolator.Core Percolator.Core.Audit
open Percolator.Core.Audit.Positions
open Percolator.Core.Impl.Takeover Percolator.Core.Impl.Settle
open Percolator.Core.Proofs.Settle (shareUp_ok greatest_toNat)
open Percolator.Core.Proofs.TakeoverHelps (ceil_bounds)
open Percolator.Core.Proofs.TakeoverDone (opened seen amount_rule inputOf)

theorem noEarlyWindDown : NoEarlyWindDown := fun d _ practical young ok => by
  have stale := ((Cranks.windDown_works d).mp ok).2.2.2.2.2
  have := practical.patient
  omega

theorem priceCanMove : PriceCanMove := fun d _ practical => by
  have moves := practical.moves
  have two : 1 < d.mkt.before.maxMoveBps := by
    rw [UInt64.lt_iff_toNat_lt, show (1 : UInt64).toNat = 1 from rfl]
    refine Nat.lt_of_not_le fun small => ?_
    rw [show d.mkt.before.maxMoveBps.toNat / 2 = 0 by omega] at moves
    omega
  unfold Cranks.Price.budget
  dsimp only
  rw [Nat.le_div_iff_mul_le (by decide), Nat.one_mul]
  split
  · exact moves
  · exact Nat.le_trans moves (Nat.mul_le_mul_left _ (Nat.div_le_self _ _))

theorem halfIsRoundedFirst : HalfIsRoundedFirst := by
  refine ⟨by decide, fun d mark move next => ?_⟩
  unfold Cranks.Price.budget
  dsimp only
  rw [mark, move, next]
  decide

/-- The value of the smallest piece, rounded down, carries the least margin. `small`: the whole side is worth at most
    the limit of a market, so no number was cut off at 64 bits. -/
theorem smallest_value {t : Impl.TradeStep.Terms} {feeBps n : UInt64} {s : Side} {q : Nat} (mark : 0 < t.mark.toNat)
    (more : feeBps < t.mmBps) (h : (smallestPiece t feeBps s).eval = .ok n) (le : n.toNat ≤ q)
    (few : q ≤ 10 ^ 13) (small : q * t.mark.toNat ≤ 10 ^ 23) :
    t.minMargin.toNat * 10 ^ 4 ≤ q * t.mark.toNat / 10 ^ 6 * t.mmBps.toNat := by
  rw [UInt64.lt_iff_toNat_lt] at more
  simp only [smallestPiece, contractsFor, Scalar.eval_ok_bind, Scalar.eval_ok_pure] at h
  obtain ⟨value, h1, priced, h2, helps, -, h⟩ := h
  rw [if_neg (by rw [UInt64.le_iff_toNat_le]; omega)] at h
  have e : n.toNat = max 1 (max priced.toNat helps.toNat) := by
    rw [← h, greatest_toNat, greatest_toNat]
    rfl
  have e1 := shareUp_ok (by omega) h1
  have e2 := shareUp_ok mark h2
  rw [show BPS_DEN.toNat = 10 ^ 4 from rfl] at e1
  rw [show POS_SCALE.toNat = 10 ^ 6 from rfl] at e2
  have b1 := (ceil_bounds (t.minMargin.toNat * 10 ^ 4) (d := t.mmBps.toNat) (by omega)).1
  have b2 := (ceil_bounds (value.toNat * 10 ^ 6) mark).1
  have pq : priced.toNat ≤ q := by omega
  have whole : priced.toNat = Proofs.Settle.ceilDiv (value.toNat * 10 ^ 6) t.mark.toNat := by omega
  rw [← whole] at b2
  have worth := Nat.le_trans b2 (Nat.mul_le_mul_right t.mark.toNat pq)
  have fits : value.toNat ≤ q * t.mark.toNat / 10 ^ 6 := by omega
  rw [show Proofs.Settle.ceilDiv (t.minMargin.toNat * 10 ^ 4) t.mmBps.toNat = value.toNat by omega] at b1
  exact Nat.le_trans b1 (Nat.mul_le_mul_right _ fits)

/-- From that margin to the fee. -/
theorem fee_floor {k margin fee mm v : Nat} (some : 0 < mm) (pays : k ≤ margin * fee / mm)
    (worth : margin * 10 ^ 4 ≤ v * mm) : k ≤ v * fee / 10 ^ 4 := by
  rw [Nat.le_div_iff_mul_le some] at pays
  rw [Nat.le_div_iff_mul_le (by decide)]
  refine Nat.le_of_mul_le_mul_right (c := mm) ?_ some
  calc k * 10 ^ 4 * mm = k * mm * 10 ^ 4 := by grind
    _ ≤ margin * fee * 10 ^ 4 := Nat.mul_le_mul_right _ pays
    _ = margin * 10 ^ 4 * fee := by grind
    _ ≤ v * mm * fee := Nat.mul_le_mul_right _ worth
    _ = v * fee * mm := by grind

/-- What is taken is no more than the side has, so it is within the limits of a market. -/
theorem qty_small {h : TakeoverText.Hit} (done : Proofs.TakeoverDone.Done h) (sane : Sane h.before h.pid h.dex) :
    (∃ n, (smallestPiece (Proofs.TradeDone.termsOf h.m) h.m.liqFeeBps h.side).eval = .ok n ∧
      h.smallest = n.toNat) ∧ h.qty ≤ 10 ^ 13 ∧ h.qty * h.m.markPrice.toNat ≤ 10 ^ 23 := by
  obtain ⟨gains, other, o, b, op⟩ := opened done sane
  obtain ⟨-, -, am, -⟩ := seen done sane op
  obtain ⟨le, -⟩ := amount_rule op am
  have limits := op.fine.limits
  have part := UInt64.le_iff_toNat_le.mp op.fine.loser.part
  have held := op.facts.held
  have side : Proofs.TakeoverPiece.sideAt (inputOf h gains other).m (inputOf h gains other).x =
        (inputOf h gains other).m.long ∨
      Proofs.TakeoverPiece.sideAt (inputOf h gains other).m (inputOf h gains other).x =
        (inputOf h gains other).m.short := by
    unfold Proofs.TakeoverPiece.sideAt
    split
    · exact .inl rfl
    · exact .inr rfl
  have mark : (inputOf h gains other).t.mark = h.m.markPrice := rfl
  have bound : h.held ≤ 10 ^ 13 ∧ h.held * h.m.markPrice.toNat ≤ 10 ^ 23 := by
    rw [am.held, held, ← mark]
    rcases side with e | e
    · rw [e] at part ⊢
      have c := Proofs.TradeDone.held_le_contracts limits.long.1 part
      exact ⟨Nat.le_trans c limits.long.2.2.1, Nat.le_trans (Nat.mul_le_mul_right _ c) limits.long.2.2.2⟩
    · rw [e] at part ⊢
      have c := Proofs.TradeDone.held_le_contracts limits.short.1 part
      exact ⟨Nat.le_trans c limits.short.2.2.1, Nat.le_trans (Nat.mul_le_mul_right _ c) limits.short.2.2.2⟩
  refine ⟨?_, Nat.le_trans le bound.1, Nat.le_trans (Nat.mul_le_mul_right _ le) bound.2⟩
  obtain ⟨n, is⟩ := Proofs.TakeoverWorks.smallestPiece_works (t := Proofs.TradeDone.termsOf h.m)
    (feeBps := h.m.liqFeeBps) (s := h.side) limits.mark
  exact ⟨n, is, Proofs.TakeoverDone.number_ok is⟩

theorem takeoverPaysKeeper : TakeoverPaysKeeper := fun r keeperFee happened => by
  intro h practical big lock
  obtain ⟨⟨n, is, small⟩, few, value⟩ := qty_small (Proofs.TakeoverCalls.does r happened).done happened.2
  have mark : 0 < h.m.markPrice.toNat := Nat.pos_of_ne_zero fun zero => by
    have moves := practical.moves
    rw [zero, Nat.zero_mul] at moves
    omega
  have mm : 0 < h.m.mmBps.toNat := Nat.lt_of_le_of_lt (Nat.zero_le _) (UInt64.lt_iff_toNat_lt.mp practical.pieces)
  have worth := smallest_value (t := Proofs.TradeDone.termsOf h.m) mark practical.pieces is (small ▸ big) few value
  have fee := fee_floor mm practical.pays.2 worth
  have units : 0 < h.x.rawBasis.toNat := Nat.pos_of_ne_zero fun zero => by
    have some := (Proofs.TakeoverDone.short_lock (Proofs.TakeoverCalls.does r happened).done happened.2).1
    exact some ((Proofs.TakeoverDone.tidy happened.2 (Proofs.TakeoverCalls.does r happened).done.records.1 _).empty.mpr (UInt64.toNat_inj.mp zero))
  have paid := (Proofs.TakeoverCalls.theFee r happened).2
  dsimp only at paid
  rw [paid]
  exact Nat.add_le_add_left (Nat.le_min.mpr ⟨fee, (Nat.le_div_iff_mul_le units).mpr lock⟩) _

theorem example_ : Example :=
  ⟨{ Rec.Market.readBytes ByteArray.empty with
      maxStaleness := 150, markPrice := 1000000, maxMoveBps := 20, liqFeeBps := 50, mmBps := 1000, minMm := 1000000 },
    by decide, by decide, by decide, by decide⟩

theorem promises : Promises :=
  ⟨noEarlyWindDown, priceCanMove, takeoverPaysKeeper, halfIsRoundedFirst, example_⟩

#print axioms promises

end Percolator.Core.Audit.Practical
