#!/bin/sh
#
##############################################################################
#
# Diagnostic tool to test the Kindle Online Screensaver client environment,
# verify config, check RTC wakealarm access, and test LIPC commands.
#
##############################################################################

# change to directory of this script
cd "$(dirname "$0")" || exit 1

DIAG_LOGFILE="/tmp/daily-kindle-screensaver-diagnostics.log"
rm -f "$DIAG_LOGFILE"

log_info() {
	echo "$1"
	echo "$1" >> "$DIAG_LOGFILE"
}

log_info "======================================================="
log_info " Daily Kindle Screensaver Client - System Diagnostics"
log_info "======================================================="

# 1. Load config
if [ -e "config.sh" ]; then
	log_info "Loading config.sh..."
	# Redirect stderr of sourcing to our log file to capture syntax or line-ending errors
	if . ./config.sh 2>> "$DIAG_LOGFILE"; then
		log_info "[PASS] Loaded config.sh successfully."
	else
		log_info "[FAIL] config.sh was sourced but returned a non-zero status - check $DIAG_LOGFILE for syntax/line-ending errors."
	fi
else
	log_info "[FAIL] config.sh not found!"
	exit 1
fi

# 1b. Load utils (for the schedule time helpers)
UTILS_LOADED=0
if [ -e "utils.sh" ]; then
	. ./utils.sh
	UTILS_LOADED=1
else
	log_info "[WARN] utils.sh not found, skipping schedule time checks."
fi

# 2. Check essential configurations
log_info "-------------------------------------------------------"
log_info "Checking Configurations..."
if [ -z "$IMAGE_URI" ]; then
	log_info "[FAIL] IMAGE_URI is not set in config.sh."
else
	log_info "[PASS] IMAGE_URI is configured: $IMAGE_URI"
fi

if [ -d "$REDIRECT_SCREENSAVER_DIR" ]; then
	log_info "[PASS] Screensaver directory exists: $REDIRECT_SCREENSAVER_DIR"
	if [ -w "$REDIRECT_SCREENSAVER_DIR" ]; then
		log_info "[PASS] Screensaver directory is writable."
	else
		log_info "[FAIL] Screensaver directory is NOT writable!"
	fi
else
	log_info "[WARN] Screensaver directory does not exist: $REDIRECT_SCREENSAVER_DIR (will be created on first update)"
fi

# 2b. Check screensaver redirect status
log_info "-------------------------------------------------------"
log_info "Checking Screensaver Redirect Status..."

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REDIRECT_FLAG="$SCRIPT_DIR/redirect.flag"
SYSTEM_SS_DIR="/usr/share/blanket/screensaver"
SYSTEM_SS_BAK="/usr/share/blanket/screensaver.bak"

if [ -f "$REDIRECT_FLAG" ]; then
	log_info "[PASS] Redirect mode is ENABLED (flag file exists)"
else
	log_info "[INFO] Redirect mode is DISABLED (no flag file)"
fi

if [ -L "$SYSTEM_SS_DIR" ]; then
	LINK_TARGET=$(readlink "$SYSTEM_SS_DIR" 2>/dev/null)
	log_info "[PASS] System screensaver path is a symlink -> $LINK_TARGET"
	if [ "$LINK_TARGET" = "$REDIRECT_SCREENSAVER_DIR" ]; then
		log_info "[PASS] Symlink target matches configured redirect directory."
	else
		log_info "[WARN] Symlink target does NOT match configured redirect directory ($REDIRECT_SCREENSAVER_DIR)."
	fi
elif [ -d "$SYSTEM_SS_DIR" ]; then
	log_info "[INFO] System screensaver path is a regular directory (redirect not active)."
else
	log_info "[WARN] System screensaver path does not exist: $SYSTEM_SS_DIR"
fi

if [ -d "$SYSTEM_SS_BAK" ]; then
	log_info "[PASS] System screensaver backup exists: $SYSTEM_SS_BAK"
else
	log_info "[INFO] No system screensaver backup found (expected if redirect was never enabled)."
fi

# 2c. Check scheduling configuration
log_info "-------------------------------------------------------"
log_info "Checking Scheduling Configuration..."
if [ "$UTILS_LOADED" -ne 1 ]; then
	log_info "[WARN] utils.sh not loaded; skipping UPDATE_TIMES validation (valid_time_entry is unavailable)."
elif [ -n "$UPDATE_TIMES" ]; then
	VALID_TIMES=0
	for t in $UPDATE_TIMES; do
		if valid_time_entry "$t"; then
			VALID_TIMES=$(( VALID_TIMES + 1 ))
		else
			log_info "[WARN] Invalid UPDATE_TIMES entry (will be ignored): $t"
		fi
	done
	if [ "$VALID_TIMES" -gt 0 ]; then
		log_info "[PASS] Fixed-time mode active: $VALID_TIMES valid entr(y/ies) in UPDATE_TIMES."
	else
		log_info "[WARN] UPDATE_TIMES is set but has NO valid entry; falling back to DEFAULTINTERVAL ($DEFAULTINTERVAL minutes)."
	fi
else
	log_info "[INFO] UPDATE_TIMES is empty; updates use DEFAULTINTERVAL ($DEFAULTINTERVAL minutes)."
fi
log_info "[INFO] Schedule timezone: ${SCHEDULE_TZ:-device local time}"
log_info "  device local: $(date)"
log_info "  UTC:          $(date -u)"
if [ -n "$SCHEDULE_TZ" ]; then
	log_info "  SCHEDULE_TZ:  $(TZ="$SCHEDULE_TZ" date)"
fi

# 2d. Check required external tools
log_info "-------------------------------------------------------"
log_info "Checking required external tools..."
if command -v flock >/dev/null 2>&1; then
	log_info "[PASS] 'flock' is available (update.sh uses it to prevent overlapping runs)."
else
	log_info "[FAIL] 'flock' NOT found! update.sh's instance lock will treat every run as"
	log_info "[FAIL] 'another instance already running' and skip it - screensaver updates"
	log_info "[FAIL] will silently stop working. This needs a non-flock locking fallback."
fi
if command -v wget >/dev/null 2>&1; then
	log_info "[PASS] 'wget' is available."
else
	log_info "[FAIL] 'wget' NOT found! Downloads will always fail."
fi
if command -v pnginfo >/dev/null 2>&1; then
	log_info "[INFO] 'pnginfo' is available; used as the primary PNG validator."
else
	log_info "[INFO] 'pnginfo' not found; falling back to the PNG magic-byte header"
	log_info "[INFO] check in validate_download() (this is normal on stock firmware)."
fi

# 3. Check LIPC and WiFi control
log_info "-------------------------------------------------------"
log_info "Checking LIPC & WiFi capabilities..."
if command -v lipc-get-prop >/dev/null 2>&1; then
	log_info "[PASS] 'lipc-get-prop' tool is available."
	WIFI_STATE=$(lipc-get-prop com.lab126.cmd wirelessEnable 2>/dev/null)
	if [ -n "$WIFI_STATE" ]; then
		log_info "[PASS] Can read WiFi state via LIPC: wirelessEnable=$WIFI_STATE"
	else
		# Try wifid if cmd fails
		WIFI_STATE=$(lipc-get-prop com.lab126.wifid enable 2>/dev/null)
		if [ -n "$WIFI_STATE" ]; then
			log_info "[WARN] 'com.lab126.cmd wirelessEnable' failed, but 'com.lab126.wifid enable' succeeded ($WIFI_STATE)."
		else
			log_info "[FAIL] Failed to read WiFi state via LIPC properties."
		fi
	fi
else
	log_info "[FAIL] 'lipc-get-prop' command not found! (Is this script running on a jailbroken Kindle?)"
fi

# 4. Check RTC (Real-Time Clock) Wakeup Capability
log_info "-------------------------------------------------------"
log_info "Checking RTC Wakeup (Selected RTC: $RTC)..."
log_info "[INFO] This section tests the raw /sys/class/rtc/*/wakealarm interface only."
log_info "[INFO] The scheduler itself does NOT use this path - it wakes the device via"
log_info "[INFO] 'lipc-set-prop -i com.lab126.powerd rtcWakeup <seconds>' (see utils.sh"
log_info "[INFO] set_rtc_wakeup()), which powerd translates to the RTC internally. A PASS"
log_info "[INFO] below only confirms the sysfs RTC device is usable; it does not by"
log_info "[INFO] itself prove the scheduler's wake-from-suspend path works."

RTC_PATH="/sys/class/rtc/rtc$RTC"
if [ -d "$RTC_PATH" ]; then
	log_info "[PASS] RTC device folder exists: $RTC_PATH"
	
	if [ -w "$RTC_PATH/wakealarm" ]; then
		log_info "[PASS] wakealarm file is writable."
		
		# Test write/read alarm (preserving existing alarm if present)
		PREV_ALARM=$(cat "$RTC_PATH/wakealarm" 2>/dev/null)
		NOW=$(date +%s)
		TEST_TIME=$((NOW + 120)) # Set alarm to 2 minutes from now
		
		# Reset alarm
		echo 0 > "$RTC_PATH/wakealarm"
		# Write test alarm
		echo "$TEST_TIME" > "$RTC_PATH/wakealarm"
		# Read back
		READ_VAL=$(cat "$RTC_PATH/wakealarm")
		
		if [ "$TEST_TIME" -eq "$READ_VAL" ] 2>/dev/null; then
			log_info "[PASS] RTC wakealarm test write & read back succeeded ($TEST_TIME == $READ_VAL)."
		else
			case "$READ_VAL" in
				''|*[!0-9]*)
					log_info "[FAIL] RTC wakealarm test read back failed! Expected: $TEST_TIME, Got: '$READ_VAL'."
					;;
				*)
					log_info "[PASS] RTC wakealarm read back succeeded with value: $READ_VAL (Expected approx: $TEST_TIME)."
					;;
			esac
		fi
		# Restore original alarm
		echo 0 > "$RTC_PATH/wakealarm"
		if [ -n "$PREV_ALARM" ] && [ "$PREV_ALARM" -gt 0 ] 2>/dev/null; then
			echo "$PREV_ALARM" > "$RTC_PATH/wakealarm"
			log_info "[INFO] Restored original wakealarm: $PREV_ALARM"
		fi
	else
		log_info "[FAIL] wakealarm file ($RTC_PATH/wakealarm) is NOT writable!"
	fi
else
	log_info "[FAIL] Selected RTC device index $RTC does not exist: $RTC_PATH"
	log_info "Available RTC devices under /sys/class/rtc/:"
	if [ -d "/sys/class/rtc" ]; then
		for rtc in /sys/class/rtc/rtc*; do
			log_info "  - ${rtc##*/}"
		done
	else
		log_info "  None found."
	fi
fi

# 5. Check LIPC powerd
log_info "-------------------------------------------------------"
log_info "Checking LIPC powerd daemon status..."
if command -v lipc-get-prop >/dev/null 2>&1; then
	POWERD_STATUS=$(lipc-get-prop com.lab126.powerd status 2>/dev/null)
	if [ -n "$POWERD_STATUS" ]; then
		log_info "[PASS] LIPC com.lab126.powerd status: $POWERD_STATUS"
	else
		log_info "[FAIL] Failed to contact LIPC com.lab126.powerd"
	fi
fi

log_info "======================================================="
log_info "Diagnostics complete. Output saved to: $DIAG_LOGFILE"
