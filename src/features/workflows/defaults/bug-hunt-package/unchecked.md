The verifier could not check the whole of a repair of bug fixes, so the package has not passed. The input `repair_check.findings` says what could not be checked and why. The repair is on the branch of the input `repair.branch`, and the input `fix.bugs` says what came of each bug: one that it lists as `returned` is not part of the branch.

You decide, and you may first have it checked another way: create a task for exactly what was not checked, for an agent that can run it, or run it yourself if you may. Then take one outcome:

- `accept`: what was not checked has now been checked and holds, or you accept it unchecked and can say why that risk is acceptable. The package ends as passed.
- `park`: the other check found something that does not hold, or it stays unchecked and you do not accept that. The branch is kept and not merged.

Give `note`: what was checked and how, what stays unchecked and why you took the outcome. The result of the run shows it.
