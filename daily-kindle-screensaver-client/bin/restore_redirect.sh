#!/bin/sh
cd "$(dirname "$0")" || exit 1
. ./redirect.sh || exit 1

if [ -L "$SYSTEM_SS_DIR" ]; then
	managed_link || fail "Refusing to remove another extension's symlink"
	has_backup || fail "Original backup missing or invalid; keeping redirect"
	mount_writable
	ROLLBACK=restore
	rm -f "$SYSTEM_SS_DIR" || fail "Cannot remove redirect"
	mv "$SYSTEM_SS_BAK" "$SYSTEM_SS_DIR" || fail "Cannot restore original screensavers"
	ROLLBACK=""
elif [ ! -e "$SYSTEM_SS_DIR" ] && has_backup; then
	mount_writable
	mv "$SYSTEM_SS_BAK" "$SYSTEM_SS_DIR" || fail "Cannot recover original screensavers"
elif [ ! -d "$SYSTEM_SS_DIR" ] || [ -e "$SYSTEM_SS_BAK" ] || [ -L "$SYSTEM_SS_BAK" ]; then
	fail "Unexpected screensaver state; keeping existing files"
fi

rm -f "$FLAG_FILE" || fail "Cannot remove redirect flag"
eips -d l=fff,w=1200,h=220
eips 2 3 'System screensaver restored!'
logger "System screensaver restore complete"
