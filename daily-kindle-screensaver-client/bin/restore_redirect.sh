#!/bin/sh
#
##############################################################################
#
# Restore screensaver redirect: remove the symlink and restore the original
# system screensaver directory from backup.
#
##############################################################################

# change to directory of this script
cd "$(dirname "$0")" || exit 1

# load configuration
if [ -e "config.sh" ]; then
	. ./config.sh
fi

# load utils
if [ -e "utils.sh" ]; then
	. ./utils.sh
else
	echo "Could not find utils.sh in $(pwd)"
	exit 1
fi

SYSTEM_SS_DIR="/usr/share/blanket/screensaver"
SYSTEM_SS_BAK="/usr/share/blanket/screensaver.bak"
CUSTOM_SS_DIR="${REDIRECT_SCREENSAVER_DIR:-/mnt/us/extensions/daily-kindle-screensaver-client/screensavers}"
BIN_DIR="$(cd "$(dirname "$0")" && pwd)"
FLAG_FILE="$BIN_DIR/redirect.flag"

# Abort on the first failed/unexpected step, leaving the flag file and
# on-disk state untouched so a broken state is visible rather than silently
# "restored".
fail () {
	logger "ERROR: $1"
	eips -d l=fff,w=1200,h=220 2>/dev/null
	eips 2 3 'Screensaver restore FAILED - see log' 2>/dev/null
	mntroot ro 2>/dev/null
	exit 1
}

logger "Restoring system screensaver..."

# Mount root filesystem as read-write
mntroot rw || fail "Could not remount root filesystem read-write (mntroot rw failed)"

# Remove current screensaver path (symlink or directory)
if [ -L "$SYSTEM_SS_DIR" ]; then
	LINK_TARGET=$(readlink "$SYSTEM_SS_DIR" 2>/dev/null)
	if [ "$LINK_TARGET" != "$CUSTOM_SS_DIR" ]; then
		fail "System screensaver symlink points to '$LINK_TARGET', not the configured redirect directory '$CUSTOM_SS_DIR'. It may not be managed by this extension - refusing to remove it. Fix the mismatch manually, then re-run restore."
	fi
	rm -f "$SYSTEM_SS_DIR" || fail "Failed to remove symlink at $SYSTEM_SS_DIR"
	logger "Removed symlink at $SYSTEM_SS_DIR"
elif [ -e "$SYSTEM_SS_DIR" ]; then
	logger "System screensaver path is not a symlink (already restored or never redirected); leaving it in place"
else
	logger "System screensaver path does not exist"
fi

# Restore from backup if available
if [ -d "$SYSTEM_SS_BAK" ]; then
	if [ -e "$SYSTEM_SS_DIR" ]; then
		fail "Cannot restore backup: $SYSTEM_SS_DIR already exists (and is not the symlink we just removed). Manual intervention required to resolve $SYSTEM_SS_DIR vs $SYSTEM_SS_BAK."
	fi
	mv "$SYSTEM_SS_BAK" "$SYSTEM_SS_DIR" ||
		fail "Failed to restore system screensaver from backup ($SYSTEM_SS_BAK -> $SYSTEM_SS_DIR)"
	logger "Restored system screensaver from backup"
elif [ ! -e "$SYSTEM_SS_DIR" ]; then
	logger "No backup found, creating empty system screensaver directory"
	mkdir -p "$SYSTEM_SS_DIR" || fail "Failed to create empty system screensaver directory at $SYSTEM_SS_DIR"
fi

# Remove the redirect flag
rm -f "$FLAG_FILE"
logger "Redirect flag removed"

# Display status on screen
eips -d l=fff,w=1200,h=220
eips 2 3 'System screensaver restored!'

# Mount root filesystem back to read-only
mntroot ro

logger "System screensaver restore complete"
