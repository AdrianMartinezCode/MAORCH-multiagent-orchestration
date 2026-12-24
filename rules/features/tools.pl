% Claude Code's own tools: reads, edits, Bash, the web, subagents and skills.
:- discontiguous feature_rule/5.

% Outside callers' saved tokens (data/externals/<name>.token) are never read
% by an agent: with one it could act as that session (ADR 0094).
feature_rule(tools, _, tool(_, read(Path, _)), deny, 'secret_path/1') :-
    atom(Path), Path \== none,
    ( sub_atom(Path, _, _, _, '/data/externals/')
    ; sub_atom(Path, _, _, 0, '.token')
    ), !.
% agy's run files (data/antigravity/<worktree>/, one holding the turn token)
% are read, edited or named by no agent.
feature_rule(tools, _, tool(_, read(Path, _)), deny, 'secret_path/1') :-
    names_agy_run_files(Path), !.
feature_rule(tools, _, tool(_, edit(Path, _)), deny, 'secret_path/1') :-
    names_agy_run_files(Path), !.
feature_rule(tools, _, tool(_, bash(Raw, _)), deny, 'secret_path/1') :-
    command_path(Raw, Path),
    names_agy_run_files(Path), !.
% The human's own Claude Code notes (<config>/projects/*/memory/) are never
% read by an agent; part 2 offers them read-only through a tool (ADR 0149).
feature_rule(tools, _, tool(Tool, read(Path, _)), deny, 'claude_memory_path/1') :-
    atom(Path), Path \== none,
    claude_memory_read(Tool, Path), !.
feature_rule(tools, _, tool(_, bash(Raw, _)), deny, 'claude_memory_path/1') :-
    shell_words(Raw, Words),
    member(Word, Words),
    claude_memory_text(Word), !.
% Held-out eval cases (a folder named evals-holdout) are read, searched or
% named by no agent; only the eval runner reads them (ADR 0162, 0167, lib/eval_holdout.pl).
feature_rule(tools, _, tool(_, read(Path, _)), deny, 'eval_holdout/1') :-
    names_eval_holdout(Path), !.
feature_rule(tools, _, tool(_, bash(Raw, _)), deny, 'eval_holdout/1') :-
    names_eval_holdout(Raw), !.
% They sit in <data>/evals-holdout/ (ADR 0167): a search of the data folder
% names no evals-holdout and still reaches them.
feature_rule(tools, _, tool(_, read(Path, Dir)), deny, 'eval_holdout/1') :-
    searches_data_dir(Path, Dir), !.
feature_rule(tools, _, tool(Name, _), allow, 'read_only_tool/1') :-
    read_only_tool(Name), !.
feature_rule(tools, _, tool(_, edit(Path, Dir)), D, 'edit_in_workspace/2') :- !,
    ( inside(Dir, Path) -> D = allow ; D = deny ).
feature_rule(tools, _, tool(_, bash(Raw, _)), deny, 'bash_simple/1') :-
    compound_shell(Raw), !.
% A command can also reach agy's run files without naming them (`../..`, a
% glob). Tried after the denies above, so their answers keep their rule.
feature_rule(tools, _, tool(_, bash(Raw, _)), deny, 'secret_path/1') :-
    agy_word(Raw, Word),
    may_reach_agy_run_files(Word),
    reaches_agy_run_files(Word), !.
feature_rule(tools, Agent, tool(_, bash(_, Cmd)), D, 'bash_allowed/2') :- !,
    ( bash_ok(Agent, Cmd) -> D = allow ; D = deny ).
feature_rule(tools, Agent, tool(Name, _), D, 'web_allowed/1') :-
    web_tool(Name), !,
    ( web(Agent) -> D = allow ; D = deny ).
feature_rule(tools, Agent, tool(Name, Info), D, 'subagent_allowed/1') :-
    subagent_tool(Name), !,
    ( subagents(Agent), own_subagent(Agent, Info) -> D = allow ; D = deny ).
% An agent that names its own subagents may start only those (ADR 0069).
own_subagent(Agent, _) :- \+ named_subagent(Agent, _), !.
own_subagent(Agent, subagent(Type)) :- named_subagent(Agent, Type).
% An agent may load only its own skills (ADR 0078): its instructions, read
% from its own folder, so not risky in a tainted thread.
feature_rule(tools, Agent, tool('Skill', Info), D, 'skill_allowed/1') :- !,
    ( Info = skill(Name), own_skill(Agent, Name) -> D = allow ; D = deny ).

% Claude Code tools that only read or plan. ToolSearch loads deferred tool
% schemas (agentbus tools are deferred) and runs nothing.
read_only_tool('Read').
read_only_tool('Glob').
read_only_tool('Grep').
read_only_tool('LS').
read_only_tool('TodoWrite').
read_only_tool('ToolSearch').

% The folder data/antigravity, or anything below it.
names_agy_run_files(Text) :-
    atom(Text),
    claude_collapse(Text, Collapsed),
    atomic_list_concat(Segments, '/', Collapsed),
    append(_, [data, antigravity|_], Segments).

% A command's words, whole (braces kept) and cut as command_path/2 cuts them.
agy_word(Raw, Word) :- command_path(Raw, Word).
agy_word(Raw, Word) :- shell_words(Raw, Words), member(Word, Words).

% Only a word with `antigravity` or a shell pattern can: the rest is skipped,
% which also keeps the gate's trace of a plain command short.
may_reach_agy_run_files(Word) :-
    (   sub_atom(Word, _, _, _, antigravity)
    ;   sub_atom(Word, _, 1, _, C), memberchk(C, ['*', '?', '[', '{', '$'])
    ), !.

% A Bash word is not resolved the way a read path is, so it reaches them when it
% puts `..` before them, or resolves to them (globs included) from the folder
% the command starts in (command_dir/1).
reaches_agy_run_files(Word) :-
    option_value(Word, Path),
    claude_collapse(Path, Collapsed),
    atomic_list_concat(Segments, '/', Collapsed),
    (   append(_, ['..', antigravity|_], Segments)
    ;   resolves_to_agy_run_files(Path, Segments)
    ), !.

% The word itself, or for an option (`-f../x`) what follows its letters.
option_value(Word, Word).
option_value(Word, Value) :-
    sub_atom(Word, 0, 1, _, '-'),
    sub_atom(Word, Before, _, 0, Value),
    Before > 0, Before < 10,
    sub_atom(Word, 0, Before, _, Letters),
    \+ sub_atom(Letters, _, _, _, '/').

% Segments that can be data then antigravity. Inside the folder the command
% starts in, only a pair that begins no deeper than its first entry counts, so
% `src/*/*` stays allowed; outside it (also `~` and `$` paths) any pair does.
resolves_to_agy_run_files(Path, Segments) :-
    command_dir(Dir),
    atomic_list_concat(DirSegments0, '/', Dir),
    without_dots(DirSegments0, DirSegments),
    (   sub_atom(Path, 0, 1, _, Start), memberchk(Start, ['/', '~', '$'])
    ->  All = Segments
    ;   append(DirSegments, Segments, All)
    ),
    without_dots(All, Resolved),
    append(Before, [Data, Run|_], Resolved),
    segment_can(Data, data),
    segment_can(Run, antigravity),
    \+ ( append(DirSegments, _, Resolved),
         length(DirSegments, Depth),
         length(Before, Index),
         Index > Depth ).

% Empty and `.` segments dropped, and each `..` with the segment before it.
without_dots(Segments, Kept) :-
    foldl(dot_segment, Segments, [], Reversed),
    reverse(Reversed, Kept).

dot_segment(S, Kept, Kept) :- ( S == '' ; S == '.' ), !.
dot_segment('..', [_|Kept], Kept) :- !.
dot_segment(S, Kept, [S|Kept]).

% The segment is Name or a shell pattern that matches it; `$x` and braces can
% expand to anything. One with a space is quoted text, not a path to them.
segment_can(Name, Name) :- !.
segment_can(Segment, Name) :-
    \+ sub_atom(Segment, _, _, _, ' '),
    (   sub_atom(Segment, _, 1, _, C), memberchk(C, ['$', '{', '}'])
    ->  true
    ;   sub_atom(Segment, _, 1, _, G), memberchk(G, ['*', '?', '['])
    ->  catch(wildcard_match(Segment, Name), _, fail)
    ), !.

% A path or one word of a command naming <config>/projects/<project>/memory/.
% The config dir is not a fact, so match its usual `.claude` name; an encoded
% project name uses `-`, so `-home-u-memory-app` is not a memory folder. A
% Bash word is not normalised the way a read path is, so repeated and `./`
% slashes are collapsed here, and a shell glob or `$` in the segments after
% `.claude/` counts as naming memory (it can expand to it); `..` after
% `.claude/` too. Not covered: a glob or `$` inside `.claude` itself (ADR 0149).
claude_memory_text(T) :-
    atom(T),
    claude_collapse(T, N),
    sub_atom(N, _, _, After, '.claude/'),
    sub_atom(N, _, After, 0, Rest),
    atomic_list_concat([First|Later], '/', Rest),
    (   First == projects
    ;   claude_glob(First)
    ;   memberchk('..', [First|Later])
    ),
    member(Seg, Later),
    (   sub_atom(Seg, 0, _, _, memory)
    ;   claude_glob(Seg),
        \+ sub_atom(N, _, _, _, '/tool-results')
    ), !.

% T with every `//` and `/./` made a single `/`.
claude_collapse(T, N) :-
    (   atomic_list_concat(Parts, '//', T), Parts = [_, _|_]
    ;   atomic_list_concat(Parts, '/./', T), Parts = [_, _|_]
    ), !,
    atomic_list_concat(Parts, '/', T1),
    claude_collapse(T1, N).
claude_collapse(T, T).

claude_glob(Seg) :-
    sub_atom(Seg, _, 1, _, C),
    memberchk(C, ['*', '?', '[', '{', '$']), !.

% Read, LS, NotebookRead and an absolute Glob pattern name the memory folder
% itself; Grep and Glob also reach it from `.claude` through their own
% pattern, so a search rooted at `.claude` or `.claude/projects` is denied
% unless it is in tool-results. Other `.claude` folders (skills, plugins, a
% repo's own) stay searchable.
claude_memory_read(_, Path) :-
    claude_memory_text(Path), !.
claude_memory_read(Tool, Path) :-
    memberchk(Tool, ['Grep', 'Glob']),
    claude_collapse(Path, N),
    (   sub_atom(N, _, _, _, '/.claude/projects')
    ;   sub_atom(N, _, _, 0, '/.claude')
    ;   sub_atom(N, _, _, 0, '/.claude/')
    ),
    \+ sub_atom(N, _, _, _, '/tool-results').

% Claude Code tools that reach the internet; allowed only with web: true.
web_tool('WebSearch').
web_tool('WebFetch').

% A non-empty squashed command equal to an allowed prefix or starting with
% it plus a space (whole words: ls does not allow lsof).
bash_ok(Agent, Cmd) :-
    Cmd \== '',
    bash_prefix(Agent, Prefix),
    (   Cmd == Prefix
    ;   atom_concat(Prefix, ' ', Head),
        sub_atom(Cmd, 0, _, _, Head)
    ), !.
