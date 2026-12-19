% Held-out eval cases live in a folder named evals-holdout, beside regression/
% and capability/ (ADR 0162 §4). The eval runner reads them in code; no agent
% does. rules/features/tools.pl denies every read, search or command that
% names the folder (evals_holdout_path/1, invariant).

% A path, glob pattern or one word of a command that names the folder, or
% whose suite position (the segment right after `evals`) holds a glob or a
% variable that can expand to it: evals/*/a.md, evals/e*, evals/$S.
% evals/profiles/*.md has its glob after the suite position and stays open.
names_evals_holdout(Text) :-
    atom(Text),
    (   sub_atom(Text, _, _, _, 'evals-holdout')
    ;   evals_suite_glob(Text)
    ), !.

evals_suite_glob(Text) :-
    atomic_list_concat(Segments, '/', Text),
    append(_, [evals, Suite|_], Segments),
    sub_atom(Suite, _, 1, _, C),
    memberchk(C, ['*', '?', '[', '{', '$']), !.
