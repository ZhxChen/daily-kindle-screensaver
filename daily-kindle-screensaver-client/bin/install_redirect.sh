#!/bin/sh
cd "$(dirname "$0")" || exit 1
. ./redirect.sh || exit 1

if [ -L "$SYSTEM_SS_DIR" ]; then
	managed_link || fail "Refusing to replace another extension's symlink"
	has_backup || fail "Redirect exists without a valid original backup"
	mkdir -p "$CUSTOM_SS_DIR" || fail "Cannot create custom directory"
else
	[ -d "$SYSTEM_SS_DIR" ] || fail "Original screensaver directory missing"
	if [ -e "$SYSTEM_SS_BAK" ] || [ -L "$SYSTEM_SS_BAK" ]; then
		fail "Directory and backup both exist; resolve the conflict manually"
	fi
	mkdir -p "$CUSTOM_SS_DIR" || fail "Cannot create custom directory"
	mount_writable
	ROLLBACK=install
	mv "$SYSTEM_SS_DIR" "$SYSTEM_SS_BAK" || fail "Cannot back up original screensavers"
	ln -s "$CUSTOM_SS_DIR" "$SYSTEM_SS_DIR" || fail "Cannot install redirect"
fi

touch "$FLAG_FILE" || fail "Cannot create redirect flag"
ROLLBACK=""
eips -d l=fff,w=1200,h=220
eips 2 3 'Screensaver redirect enabled!'
logger "Screensaver redirect installation complete"
