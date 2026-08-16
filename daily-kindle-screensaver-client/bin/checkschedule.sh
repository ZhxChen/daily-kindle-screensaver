#!/bin/sh
#
##############################################################################
#
# Checks the format of the UPDATE_TIMES configuration value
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

# get minute of day in the schedule's timezone
CURRENTMINUTE=$(now_minute)

echo "======================================================="
echo " Fixed-time mode (UPDATE_TIMES)"
echo " Timezone: ${SCHEDULE_TZ:-device local time}"
echo " Now: $(( CURRENTMINUTE / 60 )):$(printf '%02d' $(( CURRENTMINUTE % 60 ))) (minute $CURRENTMINUTE)"
echo "======================================================="

VALID_TIMES=0
for schedule in $UPDATE_TIMES; do
	echo "-------------------------------------------------------"
	echo "Parsing \"$schedule\""
	if valid_time_entry "$schedule"; then
		VALID_TIMES=$(( VALID_TIMES + 1 ))
		DIFF=$(( $(time_to_minute "$schedule") - CURRENTMINUTE ))
		if [ "$DIFF" -le 0 ]; then
			DIFF=$(( DIFF + 1440 ))
			echo "	Valid update time (already passed today, next: tomorrow)"
		else
			echo "	Valid update time"
		fi
		echo "	Updates in $DIFF minutes"
	else
		echo "!!!!!!! Invalid entry (will be ignored)."
	fi
done

echo "-------------------------------------------------------"
if [ "$VALID_TIMES" -eq 0 ]; then
	echo "!!!!!!! No valid entry in UPDATE_TIMES;"
	echo "!!!!!!! updates fall back to DEFAULTINTERVAL ($DEFAULTINTERVAL minutes)."
fi
echo "Effective wait until next update: $(get_time_to_next_fixed_update) minutes"
