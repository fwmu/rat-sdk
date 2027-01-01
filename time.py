# Times the machine-code check at its first call site, 200 times in one run, after the whole program is built.
p='LeanSVM/Compiler/CertifyDriver.lean'; s=open(p).read()
call='if !ProgramEndToEnd.validateMachineProgram r.optProg r.entryCert r.helperCerts then'
assert s.count(call)==1
s=s.replace(call,'if !RatTime.timed (fun _ => ProgramEndToEnd.validateMachineProgram r.optProg r.entryCert r.helperCerts) then')
i=s.index('\n\n', max(m for m in [s.rfind('\nimport ')]))
s=s[:i]+'''

namespace RatTime
@[noinline] def once (f : Unit → Bool) (_ : Nat) : BaseIO Bool := pure (f ())
unsafe def timedImpl (f : Unit → Bool) : Bool := (unsafeBaseIO do
  let mut good := true
  let mut all : Array Nat := #[]
  for i in [0:200] do
    let a ← IO.monoNanosNow
    let b ← once f i
    if !b then good := false
    let z ← IO.monoNanosNow
    all := all.push (z - a)
  let sorted := all.qsort (· < ·)
  let _ ← (IO.eprintln s!"RATTIME median {sorted[100]! / 1000} us, min {sorted[0]! / 1000} us, max {sorted[199]! / 1000} us, first {all[0]! / 1000} us, ok {good}").toBaseIO
  pure good)
@[implemented_by timedImpl] def timed (f : Unit → Bool) : Bool := f ()
end RatTime
'''+s[i:]
open(p,'w').write(s)
