# Assis Terminal: avisa o começo, o fim e o resultado de cada comando desta sessão.
if [[ -z $__at_on ]]; then
__at_on=1
export COLORTERM=truecolor
__at_b(){ printf %s "$1" | base64 | tr -d '\r\n'; }
__at_pre(){ local c=$1; [[ -z $c || $c == ' '* ]] && c=' '
  printf '\033]7799;__N__;C;%s\007' "$(__at_b "${c[1,12000]}")"; }
__at_pc(){ local s=$?
  printf '\033]7799;__N__;D;%s;%s\007' "$s" "$(__at_b "$PWD")"; return $s; }
__at_ps(){ [[ $PROMPT == *7799* ]] || PROMPT+=$'%{\033]7799;__N__;B\007%}'; }
preexec_functions=(__at_pre $preexec_functions)
precmd_functions=(__at_pc $precmd_functions __at_ps)
fi
