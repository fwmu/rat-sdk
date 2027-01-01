import Examples.WalkSpillRegression
open Lean Elab Command LeanSVM.Compiler Examples.WalkSpillRegression
run_cmd do
  let env ← getEnv
  for nm in [``ctrlReadAlong, ``probeWriteAlong, ``ctrlPickAlong, ``ctrlPickThenWalk] do
    match compileEntrypoint env nm with
    | .ok _ => logInfo m!"SAY {nm}: compiles"
    | .error e => logInfo m!"SAY {nm}: refused, {e}"
