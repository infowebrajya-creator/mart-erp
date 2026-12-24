#!/bin/bash
set -e

NODE_BIN="$(which node)"
SCRIPT_PATH="$(cd "$(dirname "$0")" && pwd)/label-print-bridge.mjs"
PLIST_PATH="$HOME/Library/LaunchAgents/com.webrajya.printbridge.plist"

mkdir -p "$HOME/Library/LaunchAgents"

cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.webrajya.printbridge</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$SCRIPT_PATH</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/webrajya-print-bridge.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/webrajya-print-bridge.err</string>
</dict>
</plist>
EOF

launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl load "$PLIST_PATH"

echo "Installed & started WebRajya Print Bridge LaunchAgent at $PLIST_PATH"
