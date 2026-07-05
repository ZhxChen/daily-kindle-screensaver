#!/bin/sh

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

logger "Disabling daily-kindle-screensaver auto-update"

stop daily-kindle-screensaver || true

mntroot rw
if [ -f /etc/upstart/daily-kindle-screensaver.conf ]; then
	if grep -q "/mnt/base-us/extensions/daily-kindle-screensaver-client/bin/scheduler.sh" /etc/upstart/daily-kindle-screensaver.conf; then
		rm -f /etc/upstart/daily-kindle-screensaver.conf
	else
		logger "Refusing to remove unexpected /etc/upstart/daily-kindle-screensaver.conf"
	fi
fi
mntroot ro
