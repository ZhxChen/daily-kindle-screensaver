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

# Upstart's post-stop script only kills this process's own PID; it does not
# know about (and cannot reach) update.sh, which we used to run in the
# foreground. If this process is killed mid-update, update.sh (and whatever
# it spawned, e.g. wget) would be orphaned and keep running/holding WiFi
# open. Run it in the background instead so we have its PID, and kill it
# from a signal trap. (Verified on-device: a TERM trap does interrupt a
# blocked `wait`, and the handler's `kill "$CHILD_PID"` reliably reaps the
# child before we exit.) The same CHILD_PID convention is reused by
# wait_for() (utils.sh) for its own lipc-wait-event child, and by update.sh's
# on_interrupt trap for its wget/ping children - each covers the specific
# foreground child of the process that owns it.
CHILD_PID=""
cleanup_and_exit () {
	logger "scheduler.sh received termination signal"
	if [ -n "$CHILD_PID" ] && kill -0 "$CHILD_PID" 2>/dev/null; then
		logger "Killing in-flight update.sh (pid $CHILD_PID)"
		kill "$CHILD_PID" 2>/dev/null
	fi
	exit 0
}
trap cleanup_and_exit INT TERM

# forever and ever, try to update the screensaver
while [ 1 -eq 1 ]; do
	sh ./update.sh &
	CHILD_PID=$!
	wait "$CHILD_PID"
	CHILD_PID=""

	# wait for the next trigger time
	wait_for $(( 60 * $(get_time_to_next_fixed_update) ))
done
