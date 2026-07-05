#!/bin/sh
#
##############################################################################
#
# Install screensaver redirect: replace the system screensaver directory
# with a symlink pointing to a user-accessible location on /mnt/us.
#
# This eliminates the need for the LinkSS plugin by directly hijacking the
# system screensaver path.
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

logger "Installing screensaver redirect..."

# Ensure the custom screensaver directory exists
mkdir -p "$CUSTOM_SS_DIR"

# Mount root filesystem as read-write
mntroot rw

# Handle existing state of the system screensaver directory
if [ ! -L "$SYSTEM_SS_DIR" ]; then
	# Not a symlink — back up the original directory (only if backup doesn't exist)
	if [ ! -d "$SYSTEM_SS_BAK" ]; then
		logger "Backing up system screensaver directory"
		mv "$SYSTEM_SS_DIR" "$SYSTEM_SS_BAK"
	else
		logger "Backup already exists, removing current system screensaver directory"
		rm -rf "$SYSTEM_SS_DIR"
	fi
else
	# Already a symlink (possibly from a previous install) — remove it
	logger "Removing existing symlink"
	rm -f "$SYSTEM_SS_DIR"
fi

# Create the symlink
ln -s "$CUSTOM_SS_DIR" "$SYSTEM_SS_DIR"
logger "Created symlink: $SYSTEM_SS_DIR -> $CUSTOM_SS_DIR"

# Create the flag file to indicate redirect mode is active
touch "$FLAG_FILE"
logger "Redirect flag created at $FLAG_FILE"

# Display status on screen
eips -d l=fff,w=1200,h=220
eips 2 3 'Screensaver redirect enabled!'

# Mount root filesystem back to read-only
mntroot ro

logger "Screensaver redirect installation complete"
