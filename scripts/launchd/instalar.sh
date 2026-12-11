#!/bin/bash
# Liga o Redator Drop junto com o Mac e mantém ele rodando (painel + relógio).
# Uso: bash scripts/launchd/instalar.sh [nome]   (o nome serve para ter mais de um blog no mesmo Mac)
set -euo pipefail
NOME="${1:-principal}"
PASTA="$(cd "$(dirname "$0")/../.." && pwd)"
ROTULO="com.redatordrop.${NOME}"
PLIST="$HOME/Library/LaunchAgents/${ROTULO}.plist"
NODE="$(command -v node)"
mkdir -p "$PASTA/logs" "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${ROTULO}</string>
  <key>WorkingDirectory</key><string>${PASTA}</string>
  <key>ProgramArguments</key><array>
    <string>${NODE}</string><string>--no-warnings</string><string>--import</string><string>tsx</string><string>src/inicio.ts</string>
  </array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$(dirname "$NODE"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>${PASTA}/logs/redator.log</string>
  <key>StandardErrorPath</key><string>${PASTA}/logs/redator-erros.log</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)/${ROTULO}" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Redator Drop ligado (${ROTULO}). Painel: http://localhost:$(grep -E '^PAINEL_PORTA=' "$PASTA/.env" 2>/dev/null | cut -d= -f2 || echo 3200)"
echo "Registro: ${PASTA}/logs/redator.log"
