#############################################################################
### DAILY-KINDLE-SCREENSAVER CONFIGURATION SETTINGS
#############################################################################

# Interval in MINUTES between updates when UPDATE_TIMES (below) contains no
# valid entry.
DEFAULTINTERVAL=300

# Fixed daily update times: a space separated list of HH:MM entries
# (24 hour format, 00:00 through 23:59):
#       UPDATE_TIMES="06:00 08:00 10:00"
# At each of these times the screensaver is updated, once per day. If this
# contains no valid entry, updates fall back to DEFAULTINTERVAL above.
# Times are interpreted in the timezone given by SCHEDULE_TZ below. Use
# checkschedule.sh to check the format and which update would be next.
UPDATE_TIMES=""

# Timezone in which UPDATE_TIMES is interpreted, as a
# POSIX TZ string. Note the inverted sign: hours east of Greenwich are
# negative, so "CST-8" means UTC+8. A string with DST rules also works,
# e.g. "CST6CDT,M3.2.0/2,M11.1.0/2". Leave empty to use the device's local
# time (whatever the `date` command shows).
SCHEDULE_TZ=""

# Maximum minutes to wait between updates in fixed-time mode (UPDATE_TIMES).
# If two consecutive fixed times are further apart than this, an extra
# update happens in between: this bounds how stale the screensaver image can
# get and keeps a single rtcWakeup from spanning many hours. Set to 1440 to
# disable the cap.
MAXWAIT_MINUTES=480

# URL of screensaver image. This really must be in the EXACT resolution of
# your Kindle's screen (e.g. 600x800 or 758x1024) and really must be PNG.
#IMAGE_URI="http://enter.the.domain/here/and/the/path/to/the/image.png"
IMAGE_URI=""

# Screensaver redirect directory: when redirect mode is enabled (via
# install_redirect.sh), the system screensaver path /usr/share/blanket/screensaver
# is symlinked here. Downloaded images are written directly to this directory.
REDIRECT_SCREENSAVER_DIR=/mnt/us/extensions/daily-kindle-screensaver-client/screensavers

# The filename to store the downloaded screensaver image.
# Kindle system expects filenames like bg_ssXX.png (e.g. bg_ss00.png).
SCREENSAVER_FILENAME=bg_ss00.png

# Full path to the screensaver file (used by update.sh)
SCREENSAVERFILE=$REDIRECT_SCREENSAVER_DIR/$SCREENSAVER_FILENAME

# Flag file that indicates redirect mode is active (managed by install/restore scripts)
REDIRECT_FLAG_FILE="$(cd "$(dirname "${0}")" 2>/dev/null && pwd)/redirect.flag"

# Maximum allowed downloaded image size in bytes. This prevents accidentally
# replacing the screensaver with a huge response or error page.
MAX_IMAGE_SIZE=5242880

# Whether to create log output (1) or not (0).
LOGGING=1

# Where to log to - either /dev/stderr for console output, or an absolute
# file path. On-device files are auto-trimmed around MAX_LOG_BYTES (see utils.sh).
LOGFILE=/dev/stderr
#LOGFILE=/tmp/daily-kindle-screensaver.log
#MAX_LOG_BYTES=102400

# whether to disable WiFi after the script has finished (if WiFi was off
# when the script started, it will always turn it off)
DISABLE_WIFI=0


# How long (in seconds) to wait for an internet connection to be established
# (if you experience frequent timeouts when waking up from sleep, try to
# increase this value)
NETWORK_TIMEOUT=30



#############################################################################
# Advanced
#############################################################################

# the real-time clock to use (0, 1 or 2)
RTC=0

# the temporary file to download the screensaver image to
TMPFILE=/tmp/tmp.daily-kindle-screensaver.png
