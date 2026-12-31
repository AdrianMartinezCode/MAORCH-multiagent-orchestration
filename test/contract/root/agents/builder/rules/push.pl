% The fixture builder never pushes with force.
restrict(tool(_, bash(_, Cmd)), deny, push_no_force) :-
    sub_atom(Cmd, 0, _, _, 'git push'),
    sub_atom(Cmd, _, _, _, '--force').
