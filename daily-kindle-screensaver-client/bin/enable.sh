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

if [ -e /etc/upstart ]; then
	# Check and create WIFI_NO_NET_PROBE placeholder file if it doesn't exist
	if [ ! -f /mnt/us/WIFI_NO_NET_PROBE ]; then
		logger "Creating placeholder file /mnt/us/WIFI_NO_NET_PROBE"
		touch /mnt/us/WIFI_NO_NET_PROBE
	fi

	logger "Enabling daily-kindle-screensaver auto-update"

	mntroot rw
	cp daily-kindle-screensaver.conf /etc/upstart/
	mntroot ro

	start daily-kindle-screensaver
else
	logger "Upstart folder not found, device too old"
fi
