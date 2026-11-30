# Atlas

My personal AI operating system. A voice assistant that runs my room, plus a wall dashboard that runs my day.

Built by [Yash Patil](https://www.linkedin.com/in/yashpatil21).

## What's in here

| | |
|---|---|
| **`jarvis/`** Voice | Say "hey jarvis" or clap twice. Local speech recognition on the GPU, Claude as the brain, a neural voice back. Controls Spotify, windows, timers, notes and my Claude Code sessions. A safe allow list means nothing destructive can run by voice. |
| **`hq/`** Dashboard | An always on screen (an old iPad on the wall). Live calendar, AI filtered inbox, a task queue, build activity and agent status. Wakes on a schedule, goes dark overnight, drifts pixels so the OLED never burns in. |

The two talk to each other: clap twice and the monitor wakes, HQ opens full screen, music starts and Atlas reads a short morning brief.

## Stack

Python, faster-whisper (CUDA), openWakeWord, Kokoro TTS, Claude Code CLI, Spotify Web API, plain HTML/JS for the dashboard, Claude connectors for calendar and mail.

## Run it

- Voice: see [`jarvis/README.md`](jarvis/README.md). Windows, Python 3.12, an NVIDIA GPU, Claude Code.
- Dashboard: open [`hq/index.html`](hq/index.html) in a browser for preview mode with sample data. See [`hq/README.md`](hq/README.md) to run it with live data.

Put your own hardware values in `jarvis/local_settings.py` (copy from the example). It is never overwritten by updates.
