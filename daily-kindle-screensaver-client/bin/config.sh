#############################################################################
### DAILY-KINDLE-SCREENSAVER CONFIGURATION SETTINGS
#############################################################################

# Interval in MINUTES in which to update the screensaver by default. This
# setting will only be used if no schedule (see below) fits. Note that if the
# update fails, the script is not updating again until INTERVAL minutes have
# passed again. So chose a good compromise between updating often (to make
# sure you always have the latest image) and rarely (to not waste battery).
DEFAULTINTERVAL=300

# Schedule for updating the screensaver. Use checkschedule.sh to check whether
# the format is correctly understood.
#
# The format is a space separated list of settings for different times of day:
#       SCHEDULE="setting1 setting2 setting3 etc"
# where each setting is of the format
#       STARTHOUR:STARTMINUTE-ENDHOUR:ENDMINUTE=INTERVAL
# where
#       STARTHOUR:STARTMINUTE is the time this setting starts taking effect
#       ENDHOUR:ENDMINUTE is the time this setting stops being active
#       INTERVAL is the interval in MINUTES in which to update the screensaver
#
# Time values must be in 24 hour format and not wrap over midnight.
# EXAMPLE: "00:00-06:00=480 06:00-18:00=15 18:00-24:00=30"
#          -> Between midnight and 6am, update every 4 hours
#          -> Between 6am and 6pm (18 o'clock), update every 15 minutes
#          -> Between 6pm and midnight, update every 30 minutes
#
# Use the checkschedule.sh script to verify that the setting is correct and
# which would be the active interval.
SCHEDULE="00:00-06:00=240 06:00-22:00=120 22:00-24:00=240"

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
