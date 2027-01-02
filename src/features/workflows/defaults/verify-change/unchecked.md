The verifier could not run every check of this change, so it has not passed. The input `run_checks.findings` says what could not be checked and why; the branch is the input `make.branch`.

You decide, and you may first have it checked another way: create a task for exactly what was not checked, for an agent that can run it, or run it yourself if you may. Then take one outcome:

- `accept`: what was not checked has now been checked and holds, or you accept it unchecked and can say why that risk is acceptable. The change goes on to the review.
- `fail`: the other check found something that does not hold. The builder gets your note.
- `stop`: it was not checked and you do not accept that. The run ends.

Give `note`: what was checked and how, what stays unchecked and why you took the outcome. The result of the run shows it.
