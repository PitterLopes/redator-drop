#!/bin/bash
# Desliga o Redator Drop e tira ele da inicialização do Mac. Nada do blog é apagado.
set -euo pipefail
NOME="${1:-principal}"
ROTULO="com.redatordrop.${NOME}"
launchctl bootout "gui/$(id -u)/${ROTULO}" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/${ROTULO}.plist"
echo "Redator Drop desligado (${ROTULO})."
