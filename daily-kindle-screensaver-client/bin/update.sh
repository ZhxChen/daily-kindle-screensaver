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

if [ -z "$IMAGE_URI" ] || [ -z "$SCREENSAVERFILE" ]; then
	logger "Set IMAGE_URI and SCREENSAVERFILE in config.sh before updating"
	exit 1
fi

# Keep the legacy lock location for compatibility with installed configurations.
LOCKFILE="${TMPFILE:-/tmp/tmp.daily-kindle-screensaver.png}.lock"
TMPFILE=""
LOCKDIR=""
RESTORE_WIFID=""
WIFI_TOUCHED=0

cleanup_update () {
	_result=$?
	trap - EXIT
	trap '' HUP INT TERM
	case "$RESTORE_WIFID" in
		start)
			logger "Restoring interrupted wifid restart"
			start wifid 2>/dev/null || logger "ERROR: could not restore wifid"
			;;
		stop)
			logger "Stopping temporarily started wifid"
			stop wifid 2>/dev/null || _result=1
			;;
	esac
	if [ "$WIFI_TOUCHED" = 1 ] && [ "$DISABLE_WIFI" = 1 ]; then
		logger "Disabling WiFi"
		lipc-set-prop -i com.lab126.cmd wirelessEnable 0 2>/dev/null || _result=1
	fi
	[ -z "$TMPFILE" ] || rm -f "$TMPFILE"
	[ -z "$LOCKDIR" ] || rmdir "$LOCKDIR"
	exit "$_result"
}
trap cleanup_update EXIT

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
trap on_interrupt HUP INT TERM

if command -v flock >/dev/null 2>&1; then
	exec 9>"$LOCKFILE"
	LOCK_ERROR=$(flock -n 9 2>&1)
	LOCK_STATUS=$?
	if [ "$LOCK_STATUS" = 1 ] && [ -z "$LOCK_ERROR" ]; then
		logger "Another update is running"
		exit 0
	elif [ "$LOCK_STATUS" != 0 ]; then
		logger "Cannot lock $LOCKFILE: $LOCK_ERROR"
		exit 1
	fi
elif mkdir "$LOCKFILE.d" 2>/dev/null; then
	LOCKDIR="$LOCKFILE.d"
elif [ -d "$LOCKFILE.d" ]; then
	logger "Update lock busy: $LOCKFILE.d (reboot if left by an unclean shutdown)"
	exit 0
else
	logger "Cannot create update lock: $LOCKFILE.d"
	exit 1
fi

validate_download () {
	if [ ! -s "$TMPFILE" ]; then
		logger "Downloaded file is empty"
		return 1
	fi

	if [ -n "$MAX_IMAGE_SIZE" ] && [ "$(wc -c < "$TMPFILE")" -gt "$MAX_IMAGE_SIZE" ]; then
		logger "Downloaded file is larger than ${MAX_IMAGE_SIZE} bytes"
		return 1
	fi

	# Check chunk boundaries even without pnginfo. od -v keeps repeated bytes.
	# Skip compressed payloads and require a complete, terminal IEND chunk.
	if ! od -An -v -tu1 "$TMPFILE" | awk '
		function invalid() { bad=1; exit 1 }
		BEGIN { split("137 80 78 71 13 10 26 10", magic); pos=0 }
		{
			for (i=1; i<=NF; i++) {
				if (done) invalid()
				if (pos<8) { if ($i!=magic[++pos]) invalid(); continue }
				if (skip>0) {
					n=NF-i+1; if (n>skip) n=skip
					i+=n-1; skip-=n; continue
				}
				if (end) {
					if ($i!=crc[++k]) invalid()
					if (k==4) done=1
					continue
				}
				if (++h<=4) len=len*256+$i
				else type=type sprintf("%c",$i)
				if (h==8) {
					if (!chunks && (type!="IHDR" || len!=13)) invalid()
					if (type=="IHDR" && chunks) invalid()
					if (type=="IDAT" && len>0) data=1
					if (type=="IEND") {
						if (!data || len!=0) invalid()
						end=1; split("174 66 96 130",crc)
					} else skip=len+4
					chunks++; h=0; len=0; type=""
				}
			}
		}
		END { if (bad || !done) exit 1 }
	'; then
		logger "Incomplete or invalid PNG structure"
		return 1
	fi
	if command -v pnginfo >/dev/null 2>&1 && ! pnginfo "$TMPFILE" >/dev/null 2>&1; then
		logger "Downloaded file failed pnginfo validation"
		return 1
	fi
	return 0
}

SCREENSAVER_DIR=$(dirname "$SCREENSAVERFILE")
mkdir -p "$SCREENSAVER_DIR" || exit 1
if [ -d "$SCREENSAVERFILE" ] || [ -L "$SCREENSAVERFILE" ]; then
	logger "Refusing to overwrite a directory or symlink: $SCREENSAVERFILE"
	exit 1
fi

# Check redirect mode status
SCRIPT_DIR=$PWD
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
case "$(status wifid 2>/dev/null)" in
	*stop/waiting*) RESTORE_WIFID=stop ;;
esac
WIFI_TOUCHED=1
INITIAL_WIFI=$(lipc-get-prop com.lab126.cmd wirelessEnable 2>/dev/null)
if [ "$INITIAL_WIFI" = 0 ]; then
	DISABLE_WIFI=1
	lipc-set-prop -i com.lab126.cmd wirelessEnable 1 2>/dev/null || exit 1
fi
CMSTATE=$(lipc-get-prop com.lab126.wifid cmState 2>/dev/null)
logger "WiFi cmState=$CMSTATE"
case "$CMSTATE" in
	CONNECTED)
		: # already associated, nothing to do
		;;
	NA|"")
		logger "WiFi disconnected, restarting wifid to force re-init"
		# Arm cleanup before stop: a signal may arrive before the next command.
		case "$(status wifid 2>/dev/null)" in
			*stop/waiting*) : ;;
			*)
				if [ "$RESTORE_WIFID" != stop ]; then RESTORE_WIFID=start; fi
				if stop wifid 2>/dev/null; then
					sleep 2
				else
					logger "Could not stop wifid"
					if [ "$RESTORE_WIFID" = start ]; then RESTORE_WIFID=""; fi
					exit 1
				fi
				;;
		esac
		if ! start wifid 2>/dev/null; then
			logger "Failed to start wifid"
			exit 1
		fi
		[ "$RESTORE_WIFID" != start ] || RESTORE_WIFID=""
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

	# A sibling file keeps the final rename on the target filesystem.
	TMPFILE=$(mktemp "$SCREENSAVER_DIR/.screensaver.XXXXXX") || exit 1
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
			if mv -f "$TMPFILE" "$SCREENSAVERFILE"; then
				TMPFILE=""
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
	exit 1
fi
exit 0
