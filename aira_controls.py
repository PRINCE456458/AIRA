"""Local-only, explicit device actions for a personal Windows machine."""
import os
import ctypes
import subprocess
import threading
from pathlib import Path

LOCK = threading.Lock()
APPS = {"notepad": "notepad.exe", "calculator": "calc.exe", "paint": "mspaint.exe",
        "task manager": "Taskmgr.exe", "magnifier": "Magnify.exe"}
KEYS = {"mute": 173, "volume down": 174, "volume up": 175,
        "next track": 176, "previous track": 177, "play pause": 179}
ANDROID = {"home": "KEYCODE_HOME", "back": "KEYCODE_BACK", "recent apps": "KEYCODE_APP_SWITCH",
           "volume up": "KEYCODE_VOLUME_UP", "volume down": "KEYCODE_VOLUME_DOWN",
           "play pause": "KEYCODE_MEDIA_PLAY_PAUSE", "next track": "KEYCODE_MEDIA_NEXT",
           "previous track": "KEYCODE_MEDIA_PREVIOUS"}
INTENTS = {"settings": "android.settings.SETTINGS", "wifi settings": "android.settings.WIFI_SETTINGS",
           "camera": "android.media.action.STILL_IMAGE_CAMERA", "dialer": "android.intent.action.DIAL",
           "alarms": "android.intent.action.SHOW_ALARMS"}
GROUPS = {"Laptop": list(APPS) + list(KEYS), "Phone": list(ANDROID) + list(INTENTS)}


def adb_path():
    value = os.getenv("AIRA_ADB", "")
    path = Path(value) if value else Path.home() / "AppData/Local/Android/Sdk/platform-tools/adb.exe"
    if not path.is_absolute() or path.name.lower() != "adb.exe" or not path.is_file():
        return None
    return str(path)


def inventory():
    return {"windows": os.name == "nt", "adb": os.name == "nt" and bool(adb_path()),
            "actions": GROUPS}


def phone_args(action):
    if action in ANDROID:
        return ["input", "keyevent", ANDROID[action]]
    if action in INTENTS:
        return ["am", "start", "-W", "-a", INTENTS[action]]
    raise ValueError("Unknown phone action.")


def approve(target, action):
    # Default to No. The request cannot supply prompt text, executables or arguments.
    return ctypes.windll.user32.MessageBoxW(
        None, f"Allow AIRA to run this once?\n\n{target}  /  {action}",
        "AIRA device request", 0x4 | 0x100 | 0x20 | 0x10000) == 6


def perform(target, action):
    if target not in GROUPS or action not in GROUPS[target]:
        raise ValueError("Unknown action.")
    if os.name != "nt":
        raise ValueError("Use the Windows launcher for native controls.")
    if not LOCK.acquire(blocking=False):
        raise ValueError("Finish the previous request first.")
    try:
        adb = adb_path() if target == "Phone" else None
        if target == "Phone" and not adb:
            raise ValueError("Configure the path to Android platform-tools adb.exe first.")
        if not approve(target, action):
            return "Cancelled in Windows."
        if target == "Phone":
            # -d requires exactly one authorized USB device. Never use a network target.
            result = subprocess.run([adb, "-d", "shell", *phone_args(action)], timeout=15,
                                    capture_output=True, shell=False, stdin=subprocess.DEVNULL)
            if result.returncode or b"Error:" in result.stdout or b"Error:" in result.stderr:
                raise ValueError("Check USB authorization, device support and the number of connected phones.")
        elif action in APPS:
            buf = ctypes.create_unicode_buffer(32768)
            size = ctypes.windll.kernel32.GetSystemDirectoryW(buf, len(buf))
            if not 0 < size < len(buf):
                raise ValueError("Windows system directory unavailable.")
            subprocess.Popen([str(Path(buf.value) / APPS[action])], shell=False, cwd=buf.value)
        else:
            key = ctypes.windll.user32.keybd_event
            key(KEYS[action], 0, 0, 0)
            key(KEYS[action], 0, 2, 0)
        return "Command sent. Check your " + target.lower() + "."
    finally:
        LOCK.release()
