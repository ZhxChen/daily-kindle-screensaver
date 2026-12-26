"""Run the Kindle scripts in a private filesystem with no network or device tools."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
CLIENT = ROOT / "daily-kindle-screensaver-client"
FIXTURE = CLIENT / "screensavers/bg_ss00.png"

CONFIG = r"""
LOGGING=0
IMAGE_URI="fixture"
REDIRECT_SCREENSAVER_DIR="$CASE/images"
SCREENSAVERFILE="$REDIRECT_SCREENSAVER_DIR/bg_ss00.png"
TMPFILE="$CASE/download"
record() { echo "$*" >> "$CASE/events"; }
mntroot() { record "mount $1"; }
eips() { :; }
lipc_get_prop() {
    case "$2" in
        wirelessEnable) echo "$WIFI" ;;
        cmState) echo "$STATE" ;;
        status) echo active ;;
    esac
}
lipc_set_prop() { record "$@"; }
status() { echo "wifid $DAEMON"; }
stop() { record "stop $1"; }
start() {
    record "start $1"
    if [ "$MODE" = startfail ] && [ ! -f "$CASE/retried" ]; then
        touch "$CASE/retried"
        return 1
    fi
}
sleep() {
    if [ "$1" = 2 ] && [ "$MODE" = interrupt ]; then kill -TERM "$$"; fi
}
wget() {
    for target do :; done
    record "download $target"
    [ "$MODE" != offline ] || return 1
    cp "$CASE/input" "$target"
}
mv() {
    [ "$MODE" != mvfail ] || return 1
    command mv "$@"
}
ln() {
    [ "$MODE" != linkfail ] || return 1
    command ln "$@"
}
"""


class Kindle(unittest.TestCase):
    def setUp(self):
        tmp = ROOT / "tmp"
        self.assertFalse(tmp.is_symlink())
        tmp.mkdir(exist_ok=True)
        work = tempfile.TemporaryDirectory(dir=tmp)
        self.addCleanup(work.cleanup)
        self.case = Path(work.name)
        tools = self.case / "tools"
        tools.mkdir()
        for name in "awk cp dirname grep ln mkdir mktemp mv od readlink rm rmdir sed touch wc".split():
            (tools / name).symlink_to(shutil.which(name))
        self.bin = self.case / "bin"
        self.bin.mkdir()
        for script in (CLIENT / "bin").glob("*.sh"):
            text = script.read_text().replace("/usr/share/blanket/screensaver", "$CASE/system")
            text = text.replace("lipc-get-prop", "lipc_get_prop").replace("lipc-set-prop", "lipc_set_prop")
            text = text.replace("/tmp/", "$CASE/tmp/")
            (self.bin / script.name).write_text(text)
        (self.case / "tmp").mkdir()
        with (self.bin / "config.sh").open("a") as f:
            f.write(CONFIG)
        self.system = self.case / "system"
        self.backup = self.case / "system.bak"
        self.flag = self.bin / "redirect.flag"
        self.image = self.case / "images/bg_ss00.png"
        self.image.parent.mkdir()
        self.image.write_bytes(b"old image")
        self.source = self.case / "input"
        self.source.write_bytes(FIXTURE.read_bytes())
        self.events = self.case / "events"
        self.events.touch()

    def run_script(self, name, success=True, **options):
        env = dict(CASE=str(self.case), PATH=str(self.case / "tools"), WIFI="1",
                   STATE="CONNECTED", DAEMON="start/running", MODE="", TMPDIR=str(self.case / "tmp"))
        env.update(options)
        result = subprocess.run(["/bin/sh", "bin/" + name + ".sh"], cwd=self.case,
                                env=env, capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0 if success else 1, result.stderr + self.events.read_text())
        return result.stdout

    def test_relative_install_and_restore(self):
        self.system.mkdir()
        (self.system / "original").touch()
        self.run_script("install_redirect")
        self.assertTrue(self.flag.is_file())
        self.assertEqual(self.system.resolve(), self.image.parent)
        self.run_script("install_redirect")
        self.run_script("restore_redirect")
        self.assertTrue((self.system / "original").is_file())
        self.assertFalse(self.flag.exists())
        self.assertFalse(self.backup.exists())
        self.assertEqual(self.events.read_text().splitlines(), ["mount rw", "mount ro"] * 2)

    def test_conflicting_directory_and_foreign_link_survive(self):
        self.system.mkdir()
        self.backup.mkdir()
        self.run_script("install_redirect", False)
        self.assertFalse(self.system.is_symlink())
        self.system.rmdir()
        self.system.symlink_to(self.case / "other")
        for script in ("install_redirect", "restore_redirect"):
            self.run_script(script, False)
            self.assertEqual(self.system.resolve(), self.case / "other")
        self.assertEqual(self.events.read_text(), "")

    def test_rollback_and_missing_backup(self):
        self.system.mkdir()
        self.run_script("install_redirect", False, MODE="linkfail")
        self.assertTrue(self.system.is_dir())
        self.assertFalse(self.backup.exists())
        self.run_script("install_redirect")
        self.run_script("restore_redirect", False, MODE="mvfail")
        self.assertTrue(self.system.is_symlink())
        self.backup.rename(self.case / "saved")
        self.run_script("restore_redirect", False)
        self.assertTrue(self.system.is_symlink())
        self.assertTrue(self.flag.exists())

    def test_success_in_same_directory_without_flock(self):
        self.run_script("update")
        self.assertEqual(self.image.read_bytes(), self.source.read_bytes())
        self.assertIn("download " + str(self.image.parent) + "/.screensaver.", self.events.read_text())
        self.assertFalse((self.case / "download.lock.d").exists())

    def test_failures_keep_original_and_clear_lock(self):
        for mode in ("offline", "mvfail", "truncated", "bad_end", "header_only"):
            with self.subTest(mode=mode):
                source = FIXTURE.read_bytes()
                self.source.write_bytes({"truncated": source[:-1], "bad_end": source[:-1] + b"!",
                                         "header_only": source[:8]}.get(mode, source))
                self.run_script("update", False, MODE=mode)
                self.assertEqual(self.image.read_bytes(), b"old image")
                self.assertEqual(list(self.image.parent.iterdir()), [self.image])
                self.assertFalse((self.case / "download.lock.d").exists())

    def test_wifid_interrupt_restores_daemon_and_wifi(self):
        self.run_script("update", False, STATE="NA", WIFI="0", MODE="interrupt")
        events = self.events.read_text()
        self.assertIn("stop wifid\nstart wifid\n", events)
        self.assertTrue(events.endswith("wirelessEnable 0\n"))
        self.assertFalse((self.case / "download.lock.d").exists())

    def test_initially_stopped_daemon_is_stopped_after_download(self):
        self.run_script("update", STATE="NA", DAEMON="stop/waiting")
        events = self.events.read_text().splitlines()
        self.assertEqual(events.count("start wifid"), 1)
        self.assertEqual(events.count("stop wifid"), 1)
        self.assertEqual(events[-1], "stop wifid")
        self.assertEqual(self.image.read_bytes(), self.source.read_bytes())

    def test_wifid_start_failure_is_retried_in_cleanup(self):
        self.run_script("update", False, STATE="NA", MODE="startfail")
        self.assertEqual(self.events.read_text().count("start wifid"), 2)
        self.assertEqual(self.image.read_bytes(), b"old image")

    def test_busy_lock_and_lock_error(self):
        lock = self.case / "download.lock.d"
        lock.mkdir()
        self.run_script("update")
        self.assertTrue(lock.is_dir())
        with (self.bin / "config.sh").open("a") as f:
            f.write("flock() { return 2; }\n")
        self.run_script("update", False)
        self.assertEqual(self.events.read_text(), "")

    def test_schedule(self):
        script = self.bin / "schedule.sh"
        script.write_text("""cd bin || exit 1
. ./config.sh
. ./utils.sh
DEFAULTINTERVAL=720
MAXWAIT_MINUTES=480
now_minute() { echo 1435; }
for UPDATE_TIMES in "" "25:00" "00:05" "12:00"; do get_time_to_next_fixed_update; done
""")
        self.assertEqual(self.run_script("schedule").split(), ["720", "720", "10", "480"])


if __name__ == "__main__":
    unittest.main()
