##############################################################################
# Logs a message to a log file (or to console if argument is /dev/stderr)

logger () {
	MSG=$1

	# do nothing if logging is not enabled
	if [ "x1" != "x$LOGGING" ]; then
		return
	fi

	# if no logfile is specified, set a default
	if [ -z "$LOGFILE" ]; then
		LOGFILE=/dev/stderr
	fi

	LOG_MSG="$(date): $MSG"
	echo "$LOG_MSG" >> "$LOGFILE"

	# Also write to /tmp log file if it's not already the primary log file
	if [ "$LOGFILE" != "/tmp/daily-kindle-screensaver.log" ]; then
		echo "$LOG_MSG" >> "/tmp/daily-kindle-screensaver.log"
	fi
}


##############################################################################
# Retrieves the current time in seconds

currentTime () {
	date +%s
}


##############################################################################
# sets an RTC alarm
# arguments: $1 - time in seconds from now

set_rtc_wakeup() {
	lipc-set-prop -i com.lab126.powerd rtcWakeup $1 2>&1
	logger "rtcWakeup has been set to $1 seconds"
}

wait_for () {
	ENDWAIT=$(( $(currentTime) + $1 ))
	REMAININGWAITTIME=$(( $ENDWAIT - $(currentTime) ))
	logger "Start waiting for timeout ($1 seconds)"

	# wait for timeout to expire
	while [ "$REMAININGWAITTIME" -gt 0 ]; do
		# wait for powerd events with a timeout equal to remaining wait time
		EVENT=$(lipc-wait-event -s "$REMAININGWAITTIME" com.lab126.powerd readyToSuspend,wakeupFromSuspend,resuming)
		REMAININGWAITTIME=$(( ENDWAIT - $(currentTime) ))
		logger "Received event: $EVENT"

		case "$EVENT" in
			readyToSuspend*)
				# Device is preparing to sleep; register the wake alarm via LIPC
				set_rtc_wakeup "$REMAININGWAITTIME"
				;;
			wakeupFromSuspend*|resuming*)
				# Device is waking up; exit the wait loop
				logger "Finishing the wait"
				break
				;;
			*)
				logger "Ignored event or timeout: $EVENT"
				;;
		esac
	done

	logger "Finished waiting"

	# Defer suspend so powerd does not re-suspend while update.sh runs.
	# deferSuspend takes seconds (the original onlinescreensaver draft used 40);
	# 1s was far too short and let powerd re-suspend mid-update, before the
	# scheduler could arm the next rtcWakeup — stranding it in standby.
	lipc-set-prop com.lab126.powerd -i deferSuspend 90
}
