#!/bin/sh
#
##############################################################################
#
# Fetch weather screensaver from a configurable URL.

# change to directory of this script
cd "$(dirname "$0")" || exit 1

# load configuration
if [ -e "config.sh" ]; then
	. ./config.sh
else
	TMPFILE=/tmp/tmp.daily-kindle-screensaver.png
	MAX_IMAGE_SIZE=5242880
fi

# load utils
if [ -e "utils.sh" ]; then
	. ./utils.sh
else
	echo "Could not find utils.sh in $(pwd)"
	exit 1
fi

# Prevent two instances (e.g. a manual "Update now" from KUAL and the
# background scheduler) from racing on the same TMPFILE/SCREENSAVERFILE at
# the same time. flock is tied to this process's open FD, so a crashed or
# killed instance releases the lock automatically - no stale-lock cleanup
# needed.
LOCKFILE="${TMPFILE:-/tmp/tmp.daily-kindle-screensaver.png}.lock"
exec 9>"$LOCKFILE"
if ! flock -n 9; then
	logger "Another update.sh instance is already running, skipping this run"
	exit 0
fi

# Turn WiFi back off exactly once, however this script ends (falls through
# normally, calls exit, or is killed by scheduler.sh's cleanup trap). Without
# this, a kill mid-update (e.g. service restart) could leave WiFi on
# indefinitely, since the old code only disabled it at the very last line.
WIFI_CLEANUP_DONE=0
cleanup_wifi () {
	if [ "$WIFI_CLEANUP_DONE" -eq 1 ]; then
		return
	fi
	WIFI_CLEANUP_DONE=1
	if [ "x$DISABLE_WIFI" = "x1" ]; then
		logger "Disabling WiFi"
		lipc-set-prop com.lab126.cmd wirelessEnable 0 2>/dev/null
	fi
}
trap cleanup_wifi EXIT

# Kill whatever foreground child (wget/ping) is in flight when we are
# signalled, so it doesn't outlive us as an orphan holding the network open -
# same reasoning as scheduler.sh's own CHILD_PID handling of this script.
CHILD_PID=""
on_interrupt () {
	logger "update.sh interrupted by signal"
	if [ -n "$CHILD_PID" ] && kill -0 "$CHILD_PID" 2>/dev/null; then
		logger "Killing in-flight child process (pid $CHILD_PID)"
		kill "$CHILD_PID" 2>/dev/null
	fi
	exit 1
}
trap on_interrupt INT TERM

validate_download () {
	if [ ! -s "$TMPFILE" ]; then
		logger "Downloaded file is empty"
		return 1
	fi

	if [ -n "$MAX_IMAGE_SIZE" ] && [ "$(wc -c < "$TMPFILE")" -gt "$MAX_IMAGE_SIZE" ]; then
		logger "Downloaded file is larger than ${MAX_IMAGE_SIZE} bytes"
		return 1
	fi

	# When pnginfo is available, it is authoritative: on failure, reject the
	# file outright instead of falling back to the weaker header-only check
	# below (a truncated/corrupted file can still have a valid PNG magic
	# header, so falling back would defeat the point of running pnginfo).
	if command -v pnginfo >/dev/null 2>&1; then
		if pnginfo "$TMPFILE" >/dev/null 2>&1; then
			return 0
		fi
		logger "Downloaded file failed pnginfo validation"
		return 1
	fi

	if od -An -N8 -tx1 "$TMPFILE" 2>/dev/null | grep -q "89 50 4e 47 0d 0a 1a 0a"; then
		return 0
	fi

	logger "Downloaded file is not a PNG image"
	return 1
}

# do nothing if no URL is set
if [ -z "$IMAGE_URI" ]; then
	logger "No image URL has been set. Please edit config.sh."
	exit 0
fi

# Ensure the screensaver directory exists
SCREENSAVER_DIR="$(dirname "$SCREENSAVERFILE")"
if [ ! -d "$SCREENSAVER_DIR" ]; then
	logger "Creating screensaver directory: $SCREENSAVER_DIR"
	mkdir -p "$SCREENSAVER_DIR"
fi

# Check redirect mode status
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$SCRIPT_DIR/redirect.flag" ]; then
	logger "Redirect mode is active, target: $SCREENSAVERFILE"
	# Verify the system symlink is intact
	if [ ! -L "/usr/share/blanket/screensaver" ]; then
		logger "WARNING: redirect.flag exists but system symlink is missing. Run 'Enable redirect' from KUAL."
	fi
else
	logger "WARNING: Redirect mode is not active. Enable it from KUAL menu for screensaver to take effect."
fi

# Reset powerd's t1 (inactivity) timer so the device does not auto-suspend
# mid-update. Best-effort: powerd no-ops this while in screensaver state (i.e.
# after an RTC wake), but it DOES help when "Update now" is triggered manually
# while the device is active.
lipc-set-prop -i com.lab126.powerd touchScreenSaverTimeout 1 2>/dev/null

# After a LONG suspend the WiFi driver powers down and RTC wake (screenSaver
# state) does NOT re-initialise it — enable/toggle/scan are LIPC-level and
# can't wake the driver, so cmState stays NA for minutes. Only a wifid restart
# (driver reload + association) reliably reconnects (~20s, verified on-device).
# PENDING means wifid is already trying; a scan nudge is enough then.
CMSTATE=$(lipc-get-prop com.lab126.wifid cmState 2>/dev/null)
logger "WiFi cmState=$CMSTATE"
case "$CMSTATE" in
	CONNECTED)
		: # already associated, nothing to do
		;;
	NA|"")
		logger "WiFi disconnected, restarting wifid to force re-init"
		if [ "x$(lipc-get-prop com.lab126.cmd wirelessEnable 2>/dev/null)" != "x1" ]; then
			lipc-set-prop -i com.lab126.cmd wirelessEnable 1 2>/dev/null
			DISABLE_WIFI=1
		fi
		stop wifid 2>/dev/null
		sleep 2
		start wifid 2>/dev/null
		;;
	*)
		logger "WiFi connecting (cmState=$CMSTATE), nudging with scan"
		lipc-set-prop -i com.lab126.wifid enable 1 2>/dev/null
		lipc-set-prop -s com.lab126.wifid scan "" 2>/dev/null
		;;
esac

# Wait for connectivity, bounded by wall-clock (a single `ping -c 1` can hang
# ~20s when there is no route, so count elapsed time, not iterations).
IMAGE_HOST=$(printf '%s' "$IMAGE_URI" | sed -nE 's#^[a-zA-Z][a-zA-Z0-9+.-]*://([^/:]+).*#\1#p')
if [ -n "$IMAGE_HOST" ]; then
	ENDWAIT=$(( $(currentTime) + NETWORK_TIMEOUT ))
	while [ "$(currentTime)" -lt "$ENDWAIT" ]; do
		# Backgrounded (rather than a plain `cmd && break`) so CHILD_PID is set
		# and on_interrupt can kill this ping if we are signalled mid-wait.
		/bin/ping -c 1 "$IMAGE_HOST" >/dev/null 2>&1 &
		CHILD_PID=$!
		wait "$CHILD_PID"
		PING_STATUS=$?
		CHILD_PID=""
		[ "$PING_STATUS" -eq 0 ] && break
		sleep 1
	done
	if [ "$(currentTime)" -ge "$ENDWAIT" ]; then
		logger "Network not ready after ${NETWORK_TIMEOUT}s, trying download anyway"
	else
		logger "Network up ($IMAGE_HOST reachable)"
	fi
else
	logger "Could not extract host from IMAGE_URI, skipping network wait"
fi

# Attempt to download and validate the screensaver image (up to 3 times)
ATTEMPTS=0
MAX_ATTEMPTS=3
SUCCESS=0

while [ "$ATTEMPTS" -lt "$MAX_ATTEMPTS" ]; do
	ATTEMPTS=$((ATTEMPTS + 1))
	logger "Attempting to download screensaver image (Attempt $ATTEMPTS of $MAX_ATTEMPTS)..."

	# -T: network timeout (seconds); -t 1: single wget try (we retry in this loop)
	# Backgrounded so CHILD_PID is set and on_interrupt can kill wget if we are
	# signalled mid-download, instead of leaving it orphaned.
	wget -q -T "${NETWORK_TIMEOUT:-30}" -t 1 "$IMAGE_URI" -O "$TMPFILE" &
	CHILD_PID=$!
	wait "$CHILD_PID"
	WGET_STATUS=$?
	CHILD_PID=""
	if [ "$WGET_STATUS" -eq 0 ]; then
		if validate_download; then
			if mv "$TMPFILE" "$SCREENSAVERFILE"; then
				logger "Screen saver image updated"

				# refresh screen (only when the device is not active)
				if ! lipc-get-prop com.lab126.powerd status 2>/dev/null | grep -i -q "active"; then
					logger "Updating image on screen"
					EIPS_OUTPUT=$(eips -f -g "$SCREENSAVERFILE" 2>&1)
					if [ "x1" = "x$LOGGING" ] && [ -n "$EIPS_OUTPUT" ]; then
						append_log_line "/tmp/daily-kindle-screensaver.log" "$EIPS_OUTPUT"
					fi
				fi
				SUCCESS=1
				break
			else
				logger "Failed to move downloaded image into place (Attempt $ATTEMPTS): mv $TMPFILE -> $SCREENSAVERFILE"
				rm -f "$TMPFILE"
			fi
		else
			logger "Downloaded screensaver validation failed (Attempt $ATTEMPTS)"
			rm -f "$TMPFILE"
		fi
	else
		logger "Error downloading screensaver (Attempt $ATTEMPTS)"
		rm -f "$TMPFILE"
	fi

	if [ "$ATTEMPTS" -lt "$MAX_ATTEMPTS" ]; then
		logger "Waiting 5 seconds before retrying..."
		sleep 5
	fi
done

if [ "$SUCCESS" -eq 0 ]; then
	logger "Failed to update screensaver after $MAX_ATTEMPTS attempts"
fi

# WiFi is turned back off (if needed) by the cleanup_wifi trap set up above,
# so it also runs when this script is killed mid-update.
