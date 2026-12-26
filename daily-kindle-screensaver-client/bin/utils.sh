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
# Schedule time helpers
#
# All wall-clock schedule times (UPDATE_TIMES entries) are interpreted in
# the timezone given by SCHEDULE_TZ, a POSIX TZ string
# (e.g. "CST-8" for UTC+8 - note POSIX TZ signs are inverted: east of
# Greenwich is negative). If SCHEDULE_TZ is empty, the device's local time
# (whatever `date` shows) is used.

# Defaults for values normally provided by config.sh, so that older or
# partial configurations keep working. Also reject non-numeric or <= 0
# values (e.g. a mistyped "MAXWAIT_MINUTES=0"): letting either through would
# make wait_for() sleep 0 seconds and turn scheduler.sh's main loop into a
# tight busy-loop that hammers the network/battery.
positive_int_or_default () {
	# $1 = configured value (may be empty), $2 = name (for the log message),
	# $3 = fallback default
	_val=$1
	case "$_val" in
		''|*[!0-9]*)
			logger "Invalid $2='$_val', using default $3 minutes"
			echo "$3"
			return
			;;
	esac
	# Strip leading zeros: besides being the usual "$2 must be > 0" case for
	# an all-zero value like "000" (which is otherwise all-digits and would
	# slip past the check above), a leading zero also makes shell arithmetic
	# treat the number as octal, where "08"/"09" are invalid digits.
	_stripped=$(printf '%s' "$_val" | sed 's/^0*//')
	if [ -z "$_stripped" ]; then
		logger "$2 must be greater than 0, using default $3 minutes"
		echo "$3"
		return
	fi
	echo "$_stripped"
}

DEFAULTINTERVAL=$(positive_int_or_default "$DEFAULTINTERVAL" DEFAULTINTERVAL 300)
MAXWAIT_MINUTES=$(positive_int_or_default "$MAXWAIT_MINUTES" MAXWAIT_MINUTES 480)

# convert a HH:MM string to the minute of day it represents
time_to_minute () {
	_h=${1%%:*}
	_m=${1##*:}
	# strip leading zeros: shells read 08/09 as (invalid) octal in arithmetic
	_h=${_h#0}
	_m=${_m#0}
	echo $(( 60*_h + _m ))
}

# check that $1 is a valid fixed update time (HH:MM from 00:00 to 23:59)
valid_time_entry () {
	case "$1" in
		[0-2][0-9]:[0-5][0-9]) ;;
		*) return 1 ;;
	esac
	[ "$(time_to_minute "$1")" -lt 1440 ]
}

# return the current minute of day in the schedule's timezone
now_minute () {
	if [ -n "$SCHEDULE_TZ" ]; then
		_hm="$(TZ="$SCHEDULE_TZ" date +%H:%M)"
	else
		_hm="$(date +%H:%M)"
	fi
	time_to_minute "$_hm"
}

# return the number of minutes until the next UPDATE_TIMES entry. Passed
# times (including the current minute) trigger tomorrow, so an update that
# finishes exactly on a configured time never re-triggers immediately. The
# chosen entry is announced via logger (NEXTFIXED_TIME stays internal: a
# $(...) call runs this in a subshell where assignments cannot propagate).
# Invalid entries are ignored and logged; if none is valid, DEFAULTINTERVAL
# applies. The wait is capped at MAXWAIT_MINUTES so that long gaps between
# fixed times still get a bounded-staleness refresh and no single rtcWakeup
# spans too long.
get_time_to_next_fixed_update () {
	NOW=$(now_minute)
	BEST=1441
	NEXTFIXED_TIME=""

	for t in $UPDATE_TIMES; do
		if ! valid_time_entry "$t"; then
			logger "Ignoring invalid fixed update time: $t"
			continue
		fi
		DIFF=$(( $(time_to_minute "$t") - NOW ))
		if [ "$DIFF" -le 0 ]; then
			DIFF=$(( DIFF + 1440 ))
		fi
		if [ "$DIFF" -lt "$BEST" ]; then
			BEST=$DIFF
			NEXTFIXED_TIME=$t
		fi
	done

	if [ -z "$NEXTFIXED_TIME" ]; then
		logger "No valid fixed update time in UPDATE_TIMES, using DEFAULTINTERVAL"
		echo "$DEFAULTINTERVAL"
		return
	fi

	if [ "$BEST" -gt "$MAXWAIT_MINUTES" ]; then
		logger "Capping wait from $BEST to $MAXWAIT_MINUTES minutes (MAXWAIT_MINUTES)"
		BEST=$MAXWAIT_MINUTES
	else
		logger "Next fixed update at $NEXTFIXED_TIME in $BEST minutes"
	fi

	echo $BEST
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
		# Backgrounded (rather than EVENT=$(...), which hides the PID inside an
		# anonymous subshell) so CHILD_PID is set and the caller's own signal
		# trap (e.g. scheduler.sh's cleanup_and_exit) can kill this specific
		# lipc-wait-event if signalled mid-wait, instead of leaving it orphaned
		# for up to $REMAININGWAITTIME seconds.
		EVENT_TMPFILE=/tmp/daily-kindle-screensaver.event.tmp
		lipc-wait-event -s "$REMAININGWAITTIME" com.lab126.powerd readyToSuspend,wakeupFromSuspend,resuming > "$EVENT_TMPFILE" 2>/dev/null &
		CHILD_PID=$!
		wait "$CHILD_PID"
		CHILD_PID=""
		EVENT=$(cat "$EVENT_TMPFILE" 2>/dev/null)
		rm -f "$EVENT_TMPFILE"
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
