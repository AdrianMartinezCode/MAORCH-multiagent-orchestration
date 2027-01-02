% A workflow is readable by the agents it is attached to, directly or through
% their team (ADR 0108). own_workflow/2 holds root names; any path below one is
% allowed, and the tool says whether it exists (ADR 0110).
:- discontiguous feature_rule/5.

% workflow(Op, [Reach, Content]): the tool on workflow shapes and their runs.
% Reach is worked out in code: read, ephemeral, project (the agent's own), wide
% (global or a plugin) or approval (a run or a step that needs the human). Only
% a wide write and an approval ask; the content is in the action, so a grant
% covers that one call.
feature_rule(workflows, _, workflow(_, [Reach, _]), ask, 'workflow_wide_scope/2') :-
    atom_string(wide, Reach), !.
feature_rule(workflows, _, workflow(_, [Reach, _]), ask, 'workflow_approval/2') :-
    atom_string(approval, Reach), !.
feature_rule(workflows, _, workflow(_, _), allow, 'workflow/2') :- !.
% finish_node(Outcome): offered only to the turn that has a step to end.
feature_rule(workflows, _, finish_node(_), allow, 'finish_node/1') :- !.
feature_rule(workflows, Agent, read_workflow(W), D, 'own_workflow/2') :- !,
    ( workflow_root(W, Root), own_workflow(Agent, Root) -> D = allow ; D = deny ).

workflow_root(W, Root) :- atomic_list_concat([Root|_], '/', W).
% The plan of an adaptive workflow run is read and written by the agents that
% read that workflow (ADR 0120); the tool checks the run is the caller's task
% or above it.
feature_rule(workflows, Agent, plan(_, W), D, 'adaptive_workflow/2') :- !,
    ( adaptive_workflow(Agent, W) -> D = allow ; D = deny ).
