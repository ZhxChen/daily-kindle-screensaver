#!/bin/sh
#
##############################################################################
#
# Fetch weather screensaver from a configurable URL at configurable intervals.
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
	INTERVAL=240
	RTC=0
fi

# load utils
if [ -e "utils.sh" ]; then
	. ./utils.sh
else
	echo "Could not find utils.sh in $(pwd)"
	exit 1
fi


###############################################################################

parse_schedule () {
	read STARTHOUR STARTMINUTE ENDHOUR ENDMINUTE THISINTERVAL << EOF
		$( echo " $1" | sed -e 's/[:,=,\,,-]/ /g' -e 's/\([^0-9]\)0\([[:digit:]]\)/\1\2/g')
EOF
}

valid_number () {
	case "$1" in
		''|*[!0-9]*) return 1 ;;
		*) return 0 ;;
	esac
}

valid_schedule_entry () {
	valid_number "$STARTHOUR" || return 1
	valid_number "$STARTMINUTE" || return 1
	valid_number "$ENDHOUR" || return 1
	valid_number "$ENDMINUTE" || return 1
	valid_number "$THISINTERVAL" || return 1

	[ "$STARTHOUR" -ge 0 ] && [ "$STARTHOUR" -le 48 ] || return 1
	[ "$ENDHOUR" -ge 0 ] && [ "$ENDHOUR" -le 48 ] || return 1
	[ "$STARTMINUTE" -ge 0 ] && [ "$STARTMINUTE" -le 59 ] || return 1
	[ "$ENDMINUTE" -ge 0 ] && [ "$ENDMINUTE" -le 59 ] || return 1
	[ "$THISINTERVAL" -gt 0 ] || return 1

	START=$(( 60*STARTHOUR + STARTMINUTE ))
	END=$(( 60*ENDHOUR + ENDMINUTE ))
	[ "$END" -gt "$START" ] || return 1

	return 0
}

# create a two day filling schedule
extend_schedule () {
	SCHEDULE_ONE=""
	SCHEDULE_TWO=""

	LASTENDHOUR=0
	LASTENDMINUTE=0
	LASTEND=0
	for schedule in $SCHEDULE; do
		parse_schedule "$schedule"
		if ! valid_schedule_entry; then
			logger "Ignoring invalid schedule entry: $schedule"
			continue
		fi

		# if the previous schedule entry ended before this one starts,
		# create a filler
		if [ "$LASTEND" -lt "$START" ]; then
			SCHEDULE_ONE="$SCHEDULE_ONE $LASTENDHOUR:$LASTENDMINUTE-$STARTHOUR:$STARTMINUTE=$DEFAULTINTERVAL"
			SCHEDULE_TWO="$SCHEDULE_TWO $((LASTENDHOUR+24)):$LASTENDMINUTE-$((STARTHOUR+24)):$STARTMINUTE=$DEFAULTINTERVAL"
		fi
		SCHEDULE_ONE="$SCHEDULE_ONE $schedule"
		SCHEDULE_TWO="$SCHEDULE_TWO $((STARTHOUR+24)):$STARTMINUTE-$((ENDHOUR+24)):$ENDMINUTE=$THISINTERVAL"

		LASTENDHOUR=$ENDHOUR
		LASTENDMINUTE=$ENDMINUTE
		LASTEND=$END
	done

	# check that the schedule goes to midnight
	if [ "$LASTEND" -lt $(( 24*60 )) ]; then
		SCHEDULE_ONE="$SCHEDULE_ONE $LASTENDHOUR:$LASTENDMINUTE-24:00=$DEFAULTINTERVAL"
		SCHEDULE_TWO="$SCHEDULE_TWO $((LASTENDHOUR+24)):$LASTENDMINUTE-48:00=$DEFAULTINTERVAL"
	fi

	# to handle the day overlap, append the schedule again for hours 24-48.
	SCHEDULE="$SCHEDULE_ONE $SCHEDULE_TWO"
	logger "Full two day schedule: $SCHEDULE"
}


##############################################################################

# return number of minutes until next update
get_time_to_next_update () {
	CURRENTMINUTE=$(( 60*$(date +%-H) + $(date +%-M) ))
	NEXTUPDATE=$(( CURRENTMINUTE + DEFAULTINTERVAL ))

	for schedule in $SCHEDULE; do
		parse_schedule "$schedule"
		if ! valid_schedule_entry; then
			logger "Ignoring invalid schedule entry: $schedule"
			continue
		fi
		INTERVAL=$THISINTERVAL

		# ignore schedule entries that end prior to the current time
		if [ "$CURRENTMINUTE" -gt "$END" ]; then
			continue

		# if this schedule entry covers the current time, use it
		elif [ "$CURRENTMINUTE" -ge "$START" ] && [ "$CURRENTMINUTE" -lt "$END" ]; then
			logger "Schedule $schedule used, next update in $INTERVAL minutes"
			NEXTUPDATE=$(( CURRENTMINUTE + INTERVAL ))

		# if the next update falls into (or overlaps) a following schedule
		# entry, apply this schedule entry instead if it would trigger earlier
		elif [ $(( START + INTERVAL )) -lt "$NEXTUPDATE" ]; then
			logger "Selected timeout will overlap $schedule, applying it instead"
			NEXTUPDATE=$(( START + INTERVAL ))
		fi
	done

	logger "Next update in $(( NEXTUPDATE - CURRENTMINUTE )) minutes"
	echo $(( NEXTUPDATE - CURRENTMINUTE ))
}


##############################################################################

# use a 48 hour schedule
extend_schedule

# forever and ever, try to update the screensaver
while [ 1 -eq 1 ]; do
	sh ./update.sh

	# wait for the next trigger time
	wait_for $(( 60 * $(get_time_to_next_update) ))
done
