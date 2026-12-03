"""
Atlas setup wizard: python jarvis_setup.py

Walks you through your setup once and writes the answers into local_settings.py:
  1. screens     shows a big number on every screen, you say which is the Atlas monitor and which is the projector
  2. microphone  lists your mics, you pick one, it shows a live level meter so you can see it hears you
  3. speakers    lists outputs, plays a test sound on the one you pick
  4. cameras     shows every camera's picture with its name, you pick the one facing you and the one over the desk
Run it again any time you change hardware. Close Atlas first (it uses the mic and cameras).
"""

import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def save(name, value):
    import jarvis_desk
    jarvis_desk.save_setting(name, value)
    print(f"   saved {name} = {value!r}")


def ask(prompt, choices=None, allow_skip=True):
    while True:
        a = input(prompt).strip()
        if not a and allow_skip:
            return None
        if choices is None or a in choices:
            return a
        print("   pick one of: " + ", ".join(choices))


def screens():
    import jarvis_desk
    mons = jarvis_desk.monitors()
    print("\n== 1. Screens ==")
    if not mons:
        print("   Couldn't list screens (is this Windows?). Skipping.")
        return
    if len(mons) < 3:
        print(f"   Windows sees {len(mons)} screen(s). If the projector is missing, press Win+P and pick Extend, then run this again.")
    names = {tuple(n[:4]): (n[5], n[6]) for n in jarvis_desk.monitor_names()}
    for i, (x, y, w, h, primary) in enumerate(mons):
        nm, wl = names.get((x, y, w, h), ("", False))
        print(f"   {i}: {nm or 'screen'}  {w}x{h}" + ("  (main screen)" if primary else "") + ("  (wireless)" if wl else ""))
    print("   Showing a big number on every screen for 6 seconds...")
    try:
        import tkinter as tk
        root = tk.Tk()
        root.withdraw()
        wins = []
        for i, (x, y, w, h, primary) in enumerate(mons):
            t = tk.Toplevel(root)
            t.overrideredirect(True)
            t.geometry(f"{w}x{h}+{x}+{y}")
            t.configure(bg="#0d0806")
            t.attributes("-topmost", True)
            tk.Label(t, text=str(i), fg="#ff6a4d", bg="#0d0806", font=("Segoe UI", int(h / 3), "bold")).pack(expand=True)
            wins.append(t)
        root.after(6000, root.destroy)
        root.mainloop()
    except Exception as e:
        print(f"   (couldn't show the numbers: {e})")
    nums = [str(i) for i in range(len(mons))]
    a = ask("   Which number is the ATLAS monitor (HQ goes there)? ", nums)
    if a is not None:
        save("JARVIS_DISPLAY", int(a))
        nm = names.get(tuple(mons[int(a)][:4]), ("", False))[0]
        if nm:
            save("JARVIS_DISPLAY_NAME", nm)   # by name too, so Windows renumbering screens can't move HQ
    a = ask("   Which number is the PROJECTOR (Enter if none)? ", nums)
    if a is not None:
        save("DESK_DISPLAY", int(a))
        nm, wl = names.get(tuple(mons[int(a)][:4]), ("", False))
        if nm and not wl:
            save("DESK_DISPLAY_NAME", nm)


def microphone():
    import numpy as np
    import sounddevice as sd
    print("\n== 2. Microphone ==")
    devs = sd.query_devices()
    ins = [(i, d) for i, d in enumerate(devs) if d["max_input_channels"] > 0]
    seen = set()
    for i, d in ins:
        key = d["name"][:31]
        if key in seen:
            continue   # Windows lists each mic once per driver: show it once
        seen.add(key)
        print(f"   {i}: {d['name']}  ({sd.query_hostapis(d['hostapi'])['name']})")
    a = ask("   Number of the mic Atlas should listen with (Enter = always use the Windows default mic): ", [str(i) for i, _ in ins])
    if a is None:
        save("MIC_DEVICE", "default")
        print("   Atlas follows the Windows default mic now. Change it in Sound settings any time.")
        return
    dev = int(a)
    save("MIC_DEVICE", dev)
    print("   Talk normally for 5 seconds. Watch the bar:")
    peak = [0.0]
    rate = int(devs[dev]["default_samplerate"]) or 16000

    def cb(indata, frames, t, status):
        lvl = float(np.sqrt(np.mean(indata[:, 0] ** 2)))
        peak[0] = max(peak[0], lvl)
        bar = "#" * min(50, int(lvl * 400))
        print(f"\r   |{bar:<50}|", end="", flush=True)
    try:
        with sd.InputStream(device=dev, channels=1, samplerate=rate, callback=cb):
            time.sleep(5)
    except Exception as e:
        print(f"\n   That mic didn't open ({e}). Try another number.")
        return
    print()
    if peak[0] < 0.02:
        print("   Very quiet. Turn up the mic (or its gain knob), or I can boost it in software.")
        if ask("   Boost it? (y/n) ", ["y", "n"]) == "y":
            save("MIC_GAIN", 4.0)
    elif peak[0] > 0.6:
        print("   Very loud, it may clip. Turn the mic's gain down a little.")
    else:
        print("   Good level.")


def speakers():
    import numpy as np
    import sounddevice as sd
    print("\n== 3. Speakers ==")
    devs = sd.query_devices()
    outs = [(i, d) for i, d in enumerate(devs) if d["max_output_channels"] > 0 and "WASAPI" not in sd.query_hostapis(d["hostapi"])["name"]]
    for i, d in outs:
        print(f"   {i}: {d['name']}")
    a = ask("   Number of the speakers for Atlas's voice (Enter = Windows default): ", [str(i) for i, _ in outs])
    if a is None:
        save("SPEAKER_DEVICE", None)
        return
    dev = int(a)
    t = np.linspace(0, 0.6, int(24000 * 0.6), False)
    tone = (0.2 * np.sin(2 * np.pi * 660 * t) * np.hanning(t.size)).astype(np.float32)
    try:
        sd.play(tone, 24000, device=dev)
        sd.wait()
    except Exception as e:
        print(f"   Couldn't play there ({e}).")
        return
    if ask("   Did you hear a tone? (y/n) ", ["y", "n"]) == "y":
        save("SPEAKER_DEVICE", dev)
    else:
        print("   Not saved. Run this again and try another number.")


def cameras():
    import jarvis_desk
    print("\n== 4. Cameras ==")
    names = jarvis_desk.camera_names()
    if names:
        for i, n in enumerate(names):
            print(f"   {i}: {n}")
    print("   Opening a window with every camera's picture. Look at it, then close it with any key.")
    try:
        import cv2
        import numpy as np
        tiles = []
        for i in range(max(len(names), 4)):
            cap = cv2.VideoCapture(i, cv2.CAP_DSHOW if sys.platform == "win32" else 0)
            img = None
            if cap.isOpened():
                jarvis_desk.camera_auto(cap, cv2.CAP_DSHOW if sys.platform == "win32" else 0)
                for _ in range(30):
                    ok, f = cap.read()
                    if ok and f.mean() > 4:
                        img = f
                        break
            cap.release()
            t = cv2.resize(img, (480, 270)) if img is not None else np.zeros((270, 480, 3), np.uint8)
            cv2.putText(t, f"{i} {(names[i] if i < len(names) else '')[:26]}", (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (0, 220, 255), 2)
            tiles.append(t)
        while len(tiles) % 2:
            tiles.append(np.zeros_like(tiles[0]))
        cv2.imshow("Atlas cameras", np.vstack([np.hstack(tiles[k:k + 2]) for k in range(0, len(tiles), 2)]))
        cv2.waitKey(0)
        cv2.destroyAllWindows()
    except Exception as e:
        print(f"   (couldn't show the pictures: {e})")
    a = ask("   Number of the camera FACING YOU (face ID, hands at HQ): ")
    if a is not None and a.isdigit():
        save("CAMERA_INDEX", int(a))
    a = ask("   Number of the camera LOOKING DOWN at the desk (Enter if none): ")
    if a is not None and a.isdigit():
        i = int(a)
        if i < len(names):
            save("DESK_CAMERA_NAME", names[i])
        save("DESK_CAMERA_INDEX", i)


def main():
    print("Atlas setup. Close Atlas first (it holds the mic and cameras). Press Enter on any question to skip it.")
    for step in (screens, microphone, speakers, cameras):
        try:
            step()
        except KeyboardInterrupt:
            print("\nStopped.")
            return
        except Exception as e:
            print(f"   That step hit a problem ({e}). Moving on.")
    print("""
Done. Now:
  1. Start Atlas:              Start-ScheduledTask Jarvis
  2. HQ opens on your Atlas monitor. Say "Atlas, learn my face" (look at the webcam for a few seconds).
  3. "Atlas, calibrate my hands"   point at the 4 circles on HQ
  4. "Atlas, calibrate my eyes"    look at each screen when it says
  5. "Atlas, desk mode", then "calibrate the desk"   (hands off the mat while the squares show)
  6. Try it: "Atlas, what's my day look like", "Atlas, visualize my week", push toward HQ to press things.
""")


if __name__ == "__main__":
    main()
