# Shared by install_redirect.sh and restore_redirect.sh after cd to bin/.
. ./config.sh || exit 1
. ./utils.sh || exit 1

SYSTEM_SS_DIR=/usr/share/blanket/screensaver
SYSTEM_SS_BAK="$SYSTEM_SS_DIR.bak"
CUSTOM_SS_DIR=${REDIRECT_SCREENSAVER_DIR:?Missing redirect directory}
FLAG_FILE="$PWD/redirect.flag"
REDIRECT_LOCK=/tmp/daily-kindle-screensaver.redirect.lock
ROOT_RW=0
ROLLBACK=""

fail () {
	logger "ERROR: $1"
	eips -d l=fff,w=1200,h=220 2>/dev/null
	eips 2 3 'Screensaver redirect change FAILED - see log' 2>/dev/null
	exit 1
}

managed_link () {
	[ -L "$SYSTEM_SS_DIR" ] && [ "$(readlink "$SYSTEM_SS_DIR")" = "$CUSTOM_SS_DIR" ]
}

has_backup () {
	[ -d "$SYSTEM_SS_BAK" ] && [ ! -L "$SYSTEM_SS_BAK" ]
}

finish_redirect () {
	result=$?
	trap - EXIT
	trap '' HUP INT TERM
	if [ "$ROLLBACK" = install ] && has_backup; then
		if managed_link; then
			rm -f "$SYSTEM_SS_DIR" || logger "ERROR: failed to undo redirect"
		fi
		if [ ! -e "$SYSTEM_SS_DIR" ] && [ ! -L "$SYSTEM_SS_DIR" ]; then
			mv "$SYSTEM_SS_BAK" "$SYSTEM_SS_DIR" || logger "ERROR: original remains at $SYSTEM_SS_BAK"
		fi
	elif [ "$ROLLBACK" = restore ] && has_backup && [ ! -e "$SYSTEM_SS_DIR" ] && [ ! -L "$SYSTEM_SS_DIR" ]; then
		ln -s "$CUSTOM_SS_DIR" "$SYSTEM_SS_DIR" || logger "ERROR: could not reinstate redirect"
	fi
	if [ "$ROOT_RW" = 1 ] && ! mntroot ro; then
		logger "ERROR: could not remount root read-only"
		result=1
	fi
	rmdir "$REDIRECT_LOCK"
	exit "$result"
}

mount_writable () {
	ROOT_RW=1
	mntroot rw || fail "Cannot remount root read-write"
}

mkdir "$REDIRECT_LOCK" 2>/dev/null || fail "Cannot acquire redirect lock"
trap finish_redirect EXIT
trap 'exit 1' HUP INT TERM
