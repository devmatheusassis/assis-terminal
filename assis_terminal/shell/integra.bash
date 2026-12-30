# Assis Terminal: avisa o começo, o fim e o resultado de cada comando desta sessão.
if [ -z "$__at_on" ]; then
__at_on=1
export COLORTERM=truecolor
HISTCONTROL=ignorespace
__at_b(){ printf %s "$1" | base64 | tr -d '\r\n'; }
__at_last(){ __at_l=$(HISTTIMEFORMAT='' builtin history 1); __at_n=
  if [[ $__at_l =~ ^\ *([0-9]+)[\ *]\ ?(.*)$ ]]; then __at_n=${BASH_REMATCH[1]}; __at_l=${BASH_REMATCH[2]}; fi; }
__at_pre(){ __at_last; [ "$__at_n" = "$__at_h" ] && __at_l=' '
  printf '\033]7799;__N__;C;%s\007' "$(__at_b "${__at_l:0:12000}")"; }
__at_pc(){ local s=$?; __at_last; __at_h=$__at_n
  printf '\033]7799;__N__;D;%s;%s\007' "$s" "$(__at_b "$PWD")"; return $s; }
__at_ps(){ case $PS1 in *7799*) ;; *) PS1=$PS1'\[\033]7799;__N__;B\007\]';; esac; }
if [ "${BASH_VERSINFO[0]}" -gt 5 ] || { [ "${BASH_VERSINFO[0]}" = 5 ] && [ "${BASH_VERSINFO[1]}" -ge 1 ]; }; then
  PROMPT_COMMAND=(__at_pc "${PROMPT_COMMAND[@]}" __at_ps)
else
  __at_o=$(printf %s "$PROMPT_COMMAND" | sed 's/[; ]*$//')
  PROMPT_COMMAND="__at_pc${__at_o:+;$__at_o};__at_ps"
fi
PS0='$(__at_pre)'"$PS0"
if ! alias ls >/dev/null 2>&1 && ls --color=auto / >/dev/null 2>&1; then alias ls='ls --color=auto' grep='grep --color=auto'; fi
fi
