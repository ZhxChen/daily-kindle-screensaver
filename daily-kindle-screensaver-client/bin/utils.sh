##############################################################################
# Logs a message to a log file (or to console if argument is /dev/stderr)

# Soft cap for on-device log files (bytes). When exceeded, keep the second half.
MAX_LOG_BYTES=${MAX_LOG_BYTES:-102400}

# Append a line to a regular file, trimming it if it grows past MAX_LOG_BYTES.
append_log_line () {
	_log_file=$1
	_log_line=$2

	# Skip rotation for devices / special paths
	case "$_log_file" in
		/dev/*) echo "$_log_line" >> "$_log_file"; return ;;
	esac

	if [ -f "$_log_file" ]; then
		_log_size=$(wc -c < "$_log_file" 2>/dev/null | tr -d ' \t')
		if [ -n "$_log_size" ] && [ "$_log_size" -gt "$MAX_LOG_BYTES" ] 2>/dev/null; then
			_keep=$((MAX_LOG_BYTES / 2))
			if tail -c "$_keep" "$_log_file" > "${_log_file}.trim" 2>/dev/null; then
				mv "${_log_file}.trim" "$_log_file"
			else
				rm -f "${_log_file}.trim" "$_log_file"
			fi
		fi
	fi
	echo "$_log_line" >> "$_log_file"
}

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
	append_log_line "$LOGFILE" "$LOG_MSG"

	# Also write to /tmp log file if it's not already the primary log file
	if [ "$LOGFILE" != "/tmp/daily-kindle-screensaver.log" ]; then
		append_log_line "/tmp/daily-kindle-screensaver.log" "$LOG_MSG"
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
