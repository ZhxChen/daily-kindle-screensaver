# Daily Kindle Screensaver

A dynamic screensaver updater designed for jailbroken Kindle devices. It automatically fetches and updates your Kindle lock screen with custom PNG images (like a weather and calendar dashboard) from a configured URL at scheduled intervals.

> [!NOTE]  
> This extension replaces the Kindle's built-in screensaver by redirecting the system screensaver directory to a user-accessible location. It does **not** require the LinkSS (Screensavers Hack) extension.

---

## 🌟 Features

* **Dynamic Updating**: Automatically wake up and fetch your personalized daily weather/calendar dashboard.
* **Smart WiFi Control**: Automatically turns WiFi on during updates and turns it back off afterward to maximize battery life (if WiFi was off initially).
* **Screensaver Redirect**: Replaces the system screensaver directory with a symlink to a custom directory, eliminating the need for the LinkSS plugin.
* **Robust Verification**: Before overwriting the active screensaver, the download is checked for:
  * File size bounds (non-empty & size limits).
  * PNG signature, chunk boundaries, presence of image data and complete IEND trailer, plus `pnginfo` validation when available. The client stages the image beside the target and renames it only after validation.
* **Adaptive Network Test**: Automatically extracts the host domain from your image URI and tests network connectivity directly against your server, removing hardcoded fallback domains.
* **Fixed Schedules**: Update the screensaver at fixed daily times (e.g., 06:00, 08:00 and 10:00), waking the device from suspend when needed.
* **Timezone-independent Scheduling**: Schedule times can be pinned to a timezone of your choice via `SCHEDULE_TZ`, so updates fire at the intended wall-clock times regardless of what the Kindle's `date` command reports.

---

## 📋 Prerequisites

Before installing, ensure your Kindle meets the following requirements:
1. **Jailbroken Kindle** with firmware 5.x or newer.
2. **KUAL (Kindle Unified Application Launcher)** v2 or later installed.
3. Shell tools including `wget`, `mktemp`, `od` and `awk`. Without `flock`, an atomic directory lock prevents overlapping runs. With the default lock path, a reboot clears a leftover lock after a forced shutdown.

---

## 🚀 Installation

1. Download or clone this repository.
2. Connect your Kindle to your PC or SSH into it.
3. Copy the entire `daily-kindle-screensaver-client` folder into the Kindle's extensions directory:
   ```text
   /mnt/us/extensions/daily-kindle-screensaver-client
   ```
4. Open KUAL on your Kindle and navigate to the **Daily-Kindle-Screensaver** section.
5. Select **Enable screensaver redirect** to activate the screensaver redirect. This will:
   - Back up the original system screensaver directory
   - Create a symlink from the system path to `/mnt/us/extensions/daily-kindle-screensaver-client/screensavers`
   - The Kindle will now use images from this directory as its lock screen

---

## ⚙️ Configuration

Open and edit `bin/config.sh` in a plain text editor (ensure it supports **Unix line endings**, such as VS Code, Notepad++, or Vim).

### Key Parameters

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `IMAGE_URI` | `""` | **(Required)** The full URL to your dashboard PNG image. Use the saved configuration URL (recommended), e.g. `http://server:3000/p/default/screensaver.png`. For stateless requests, set the output resolution via `width`/`height` query params (e.g. `http://server:3000/screensaver.png?width=758&height=1024`). |
| `REDIRECT_SCREENSAVER_DIR` | `/mnt/us/extensions/daily-kindle-screensaver-client/screensavers` | The directory where downloaded screensaver images are stored. |
| `SCREENSAVER_FILENAME` | `bg_ss00.png` | The filename for the downloaded screensaver image. Kindle expects `bg_ssXX.png` format. |
| `DEFAULTINTERVAL` | `300` | Fallback update interval in **minutes** when `UPDATE_TIMES` has no valid entry. |
| `UPDATE_TIMES` | `""` | Fixed daily update times, e.g. `"06:00 08:00 10:00"`. Falls back to `DEFAULTINTERVAL` when it has no valid entry. |
| `SCHEDULE_TZ` | `""` | Timezone in which `UPDATE_TIMES` is interpreted, as a POSIX TZ string (e.g. `CST-8` for UTC+8 — note the inverted sign). Empty = the device's local time (`date`). |
| `MAXWAIT_MINUTES` | `480` | Maximum minutes between updates in fixed-time mode. Gaps between fixed times longer than this get an extra in-between refresh; set `1440` to disable. |
| `NETWORK_TIMEOUT` | `30` | WiFi readiness wait and per-download timeout in seconds. If the readiness wait expires, the client still attempts the download. |
| `MAX_IMAGE_SIZE`| `5242880` (5MB) | Maximum allowed size of the downloaded image to prevent corrupt downloads. |
| `DISABLE_WIFI` | `0` | Set to `1` to always disable WiFi after updates, even if it was on initially. |
| `LOGGING` | `1` | Whether to create log output (`1`) or not (`0`). |
| `LOGFILE` | `/dev/stderr` | Log destination — `/dev/stderr` for console output, or an absolute file path. |
| `MAX_LOG_BYTES` | `102400` | Soft size limit for on-device log files. When exceeded, the client keeps approximately the newest half. |
| `RTC` | `0` | Reserved for compatibility. The current scheduler uses `powerd` relative wake-up timers and does not read this value. |
| `TMPFILE` | `/tmp/tmp.daily-kindle-screensaver.png` | Legacy base path for the update lock. Downloads use unique temporary files inside the screensaver directory. |

### Fixed daily update times

To update at specific times of day, set e.g.:

```sh
UPDATE_TIMES="06:00 08:00 10:00 14:00 18:00 22:00"
SCHEDULE_TZ="CST-8"   # interpret these times as UTC+8 (POSIX TZ, sign inverted)
```

`SCHEDULE_TZ` makes the schedule independent of the Kindle's own timezone
state: the device clock only needs to tick correctly (it is synced by Amazon
when online), and the timezone is defined here, in the config. Leave
`SCHEDULE_TZ` empty to keep using the device's local time as reported by
`date`. Use `bin/checkschedule.sh` (via SSH) to verify which mode is active
and when the next update would fire.

### Time sources

Schedule times are interpreted per `SCHEDULE_TZ` as described above. Dates and times rendered *inside* the screensaver image are controlled by the server's `TZ` setting.

---

## 📱 How to Use

### KUAL Menu Launcher
Open KUAL on your Kindle and navigate to the **Daily-Kindle-Screensaver** section:
* **Update now**: Manually triggers an immediate image fetch and screen refresh.
* **Enable auto-download**: Installs the background Upstart daemon service to wake the Kindle and update on schedule.
* **Disable auto-download**: Stops the daemon service and uninstalls the automatic scheduler.
* **Enable screensaver redirect**: Activates the screensaver redirect (symlinks system screensaver path to custom directory).
* **Disable screensaver redirect**: Restores the original system screensaver directory from backup.
* **Run Diagnostics**: Checks the system configuration and reports any issues.

### Manual Debugging via SSH
To test whether the script runs correctly on your device, SSH into the Kindle and run:
```bash
/mnt/us/extensions/daily-kindle-screensaver-client/bin/scheduler.sh &
```

---

## 🗑️ Uninstalling

1. Open KUAL on your Kindle and select **Disable auto-download** to stop the daemon safely.
2. Select **Disable redirect** to restore the original system screensaver.
3. After confirming the original screensavers are restored, delete the `daily-kindle-screensaver-client` folder from `/mnt/us/extensions/`.

If restoration reports a missing backup or a conflicting directory, leave the extension in place until the original screensaver directory has been recovered.

---

## 👥 Credits & Attribution

This project is adapted from the original `onlinescreensaver` project:
* **Original Thread**: Created by **peterson** on the [MobileRead Forum](https://www.mobileread.com/forums/showthread.php?t=236104).

The screensaver redirect mechanism is inspired by the [custom_screensaver](https://github.com/jjss520/custom_screensaver) project.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
