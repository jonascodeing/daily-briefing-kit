#!/bin/bash
#
# Lets an email that is clicked in the daily briefing open in the Gmail tab that is open already,
# in whichever Chrome profile that is. For a Mac with Google Chrome.
#
#   bash gmail-tab.sh             installs it, or a newer version. gmail-tab.js must lie beside it.
#   bash gmail-tab.sh --own ana@example.org    emails of this account always open in its own Chrome profile, even where
#                                 another profile is signed in to it too. Again for another account. --own none: for none
#   bash gmail-tab.sh --check     says how it stands and what it did last
#   bash gmail-tab.sh --remove    takes everything away again
#
# It makes one small app and one job that starts it at login, in the person's own account. It never
# asks for the Mac's password, and what it does is described in gmail-tab.js. macOS asks once whether
# the app may control Google Chrome; a person has to press Allow (or OK).
#
#   ~/Applications/Briefing Gmail Tab.app                      the app, the only thing with that permission
#   ~/Library/Application Support/Daily Briefing Gmail         its script, to compare, and how it stands
#   ~/Library/LaunchAgents/daily-briefing.gmail-tab.plist
#
set -uo pipefail

APP="$HOME/Applications/Briefing Gmail Tab.app"
FOLDER="$HOME/Library/Application Support/Daily Briefing Gmail"
LABEL="daily-briefing.gmail-tab"
JOB="$HOME/Library/LaunchAgents/$LABEL.plist"
MACHINE="gui/$(id -u)"
STATE="$FOLDER/state.json"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say() { printf '%s\n' "$*"; }
stop() { printf '%s\n' "$*" >&2; exit 1; }
state() { local s; s="$(sed -n 's/.*"state":"\([^"]*\)".*/\1/p' "$STATE" 2>/dev/null)"; echo "${s:-not running yet}"; }

[ "$(uname)" = Darwin ] || stop "This works only on a Mac."

case "${1:-}" in
  --remove)
    launchctl bootout "$MACHINE/$LABEL" 2>/dev/null
    tccutil reset AppleEvents "$LABEL" >/dev/null 2>&1
    rm -f "$JOB"; rm -rf "$APP" "$FOLDER"
    say "Done. The helper is gone. Emails open in a new tab again."; exit 0 ;;
  --own)
    [ -d "$APP" ] || stop "The helper is not installed."
    case "${2:-}" in
      none) rm -f "$FOLDER/own.txt"; SAID="Emails open wherever the account is open again." ;;
      *[[:space:]]*) stop "One address at a time." ;;
      ?*@?*.?*) grep -qixF -- "$2" "$FOLDER/own.txt" 2>/dev/null || printf '%s\n' "$2" >> "$FOLDER/own.txt"; SAID="Emails of this account now open in its own Chrome profile." ;;
      *) stop "Which account? For example: --own ana@example.org" ;;
    esac
    launchctl kickstart -k "$MACHINE/$LABEL" >/dev/null 2>&1 || stop "It is noted, but the helper did not start anew. Log out and in again."
    say "$SAID"; exit 0 ;;
  --check)
    [ -d "$APP" ] || stop "The helper is not installed."
    launchctl print "$MACHINE/$LABEL" 2>/dev/null | grep -E '^[[:space:]]*(state|pid|last exit code) =' || say "The job is not loaded."
    cat "$STATE" 2>/dev/null || say "It has not written anything yet."; say ""; exit 0 ;;
  "") ;;
  *) stop "Not known: $1" ;;
esac

[ -f "$HERE/gmail-tab.js" ] || stop "gmail-tab.js has to lie in the same folder as this file."
open -Ra "Google Chrome" 2>/dev/null || stop "Google Chrome is not on this Mac."
mkdir -p "$HOME/Applications" "$HOME/Library/LaunchAgents" "$FOLDER" || stop "The folder for the helper could not be made."

# A new app needs the permission anew, so one that is the same stays as it is.
if [ ! -d "$APP" ] || ! cmp -s "$HERE/gmail-tab.js" "$FOLDER/gmail-tab.js"; then
  BUILD="$(mktemp -d)"; trap 'rm -rf "$BUILD"' EXIT
  NEW="$BUILD/Briefing Gmail Tab.app" LIST="$BUILD/Briefing Gmail Tab.app/Contents/Info.plist"
  osacompile -l JavaScript -o "$NEW" "$HERE/gmail-tab.js" || stop "The app could not be made. The one that was there is untouched."
  plutil -replace CFBundleIdentifier -string "$LABEL" "$LIST" &&
  plutil -replace LSUIElement -bool true "$LIST" &&
  plutil -replace LSAppNapIsDisabled -bool true "$LIST" &&
  plutil -replace NSAppleEventsUsageDescription -string "So that an email you click in your briefing opens in the Gmail tab you already have open. It reads no mail." "$LIST" ||
    stop "The app could not be set up. The one that was there is untouched."
  # The change broke the app's seal, and a Mac refuses to start an app like that.
  codesign --force --sign - "$NEW" 2>/dev/null || stop "The app could not be sealed. The one that was there is untouched."
  launchctl bootout "$MACHINE/$LABEL" 2>/dev/null
  rm -rf "$APP" && mv "$NEW" "$APP" && cp "$HERE/gmail-tab.js" "$FOLDER/gmail-tab.js" || stop "The app could not be put into its place."
  tccutil reset AppleEvents "$LABEL" >/dev/null 2>&1
fi

cat > "$JOB" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>$APP/Contents/MacOS/applet</string></array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ProcessType</key><string>Interactive</string>
<key>LimitLoadToSessionType</key><string>Aqua</string>
</dict></plist>
PLIST

# macOS can only ask for the permission while Chrome is running.
open -g -a "Google Chrome"
rm -f "$STATE"
launchctl bootout "$MACHINE/$LABEL" 2>/dev/null
for _ in 1 2 3 4 5; do launchctl bootstrap "$MACHINE" "$JOB" 2>/dev/null && break; sleep 1; done
launchctl print "$MACHINE/$LABEL" >/dev/null 2>&1 || stop "The helper is in place, but macOS did not start it. Log out and in again, then run this with --check."

say "Installed. If the Mac asks whether \"Briefing Gmail Tab\" may control Google Chrome, press Allow (or OK)."
for _ in $(seq "${BRIEFING_WAIT:-240}"); do
  case "$(state)" in waiting) say "It works: the helper sees Chrome and waits for an email to be clicked."; exit 0 ;; "not allowed") break ;; esac
  sleep 1
done
if [ "$(state)" = "not allowed" ]; then
  open "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation"
  stop "The Mac did not allow it. In the window that opened, under Automation, turn on \"Google Chrome\" below \"Briefing Gmail Tab\". It then starts by itself within a few seconds."
fi
stop "It is installed but does not answer yet: $(state). Look with --check."
