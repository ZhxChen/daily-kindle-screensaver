#!/bin/sh
#
##############################################################################
#
# Fetch weather screensaver from a configurable URL at configured times.
#
# Features:
#   - updates even when device is suspended
#   - refreshes screensaver image if active
#   - turns WiFi on and back off if necessary
#   - tries to use as little CPU as possible
#
##############################################################################

# change to directory of this script
cd "$(dirname "$0")" || exit 1

# load configuration
if [ -e "config.sh" ]; then
	. ./config.sh
else
	RTC=0
fi

# load utils
if [ -e "utils.sh" ]; then
	. ./utils.sh
else
	echo "Could not find utils.sh in $(pwd)"
	exit 1
fi


##############################################################################

# complain early if UPDATE_TIMES is empty or contains no valid entry
VALID_TIMES=0
for t in $UPDATE_TIMES; do
	if valid_time_entry "$t"; then
		VALID_TIMES=$(( VALID_TIMES + 1 ))
	fi
done

if [ "$VALID_TIMES" -eq 0 ]; then
	logger "WARNING: no valid entry in UPDATE_TIMES, updating every $DEFAULTINTERVAL minutes"
else
	logger "Using fixed update times: $UPDATE_TIMES"
fi

# forever and ever, try to update the screensaver
while [ 1 -eq 1 ]; do
	sh ./update.sh

	# wait for the next trigger time
	wait_for $(( 60 * $(get_time_to_next_fixed_update) ))
done
