"""Bolt Beats · record a Visko Orbis (Reactor) scene to MP4 and make a seamless loop of it.

Visko only streams live video, so this script runs a session, lets the scene settle, records
N seconds, then cross-fades the end into the start so the file loops without a seam.

  python capture.py --theme steel-night --seconds 30
  python capture.py --prompt "your prompt" --seed 7 --model dynamic

The API key is read from REACTOR_API_KEY (environment, or the Windows user variable).
Billing is per second while the session is connected; the script prints an estimate first
and caps the session's length on Reactor's side as well.
"""
import argparse, asyncio, json, os, shutil, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS = {"stable": ("reactor/visko-orbis-stable", 0.0097), "dynamic": ("reactor/visko-orbis-dynamic", 0.0209)}


def api_key():
    k = os.environ.get("REACTOR_API_KEY")
    if not k and sys.platform == "win32":
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as h:
                k = winreg.QueryValueEx(h, "REACTOR_API_KEY")[0]
        except OSError:
            pass
    if not k:
        sys.exit("REACTOR_API_KEY is not set. In PowerShell:\n"
                 '  [Environment]::SetEnvironmentVariable("REACTOR_API_KEY", "rk_...", "User")')
    return k


def ffmpeg():
    exe = shutil.which("ffmpeg")
    if not exe:
        sys.exit("ffmpeg not found on PATH")
    return exe


def duration(path):
    out = subprocess.run([shutil.which("ffprobe") or "ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "default=nw=1:nk=1", str(path)], capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


def make_loop(src, dst, fade, trim_start=0.0):
    """Seamless loop: play src[fade:end], and over its last `fade` seconds blend into src[0:fade].
    The output ends exactly where it starts, so it repeats without a jump."""
    L = duration(src) - trim_start
    if L < fade * 3:
        sys.exit(f"clip is {L:.1f}s, too short for a {fade}s cross-fade")
    s = trim_start
    fc = (f"[0:v]trim=start={s + fade}:end={s + L},setpts=PTS-STARTPTS,format=yuv420p[a];"
          f"[0:v]trim=start={s}:end={s + fade},setpts=PTS-STARTPTS,format=yuv420p[b];"
          f"[a][b]xfade=transition=fade:duration={fade}:offset={L - 2 * fade},format=yuv420p[v]")
    subprocess.run([ffmpeg(), "-y", "-v", "error", "-i", str(src), "-filter_complex", fc, "-map", "[v]", "-an",
                    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", str(dst)], check=True)


async def record(args, raw_path):
    from reactor_sdk import Reactor, RecorderDisabledError

    model, rate = MODELS[args.model]
    total = args.warmup + args.seconds
    cap = int(total + 90)  # hard stop on Reactor's side, in case this script dies mid-run
    print(f"{model} · {args.resolution} · seed {args.seed} · {args.warmup:.0f}s settle + {args.seconds:.0f}s record")
    print(f"estimated cost ≈ ${(total + 20) * rate:.2f} (session capped at {cap}s ≈ ${cap * rate:.2f})")

    fps = {"v": 18}
    first = {"t": None}
    writer = {"p": None, "n": 0}

    def on_msg(msg):
        t, d = (msg.get("type"), msg.get("data") or {}) if isinstance(msg, dict) else (None, {})
        if t == "generation_started" and d.get("fps"):
            fps["v"] = d["fps"]
        if t in ("command_error", "error"):
            print("server:", json.dumps(msg)[:300])
        if args.verbose:
            print("msg:", json.dumps(msg)[:200])

    async with Reactor(model, api_key=api_key(), max_session_duration_seconds=cap) as r:
        r.on("message", on_msg)
        video = r.track("main_video")

        @video.on_frame
        def frame(f):
            now = time.monotonic()
            if first["t"] is None:
                first["t"] = now
                print(f"first frame {f.shape[1]}x{f.shape[0]}")
            if args.method == "server" or now - first["t"] < args.warmup:
                return
            if writer["p"] is None:
                h, w = f.shape[:2]
                writer["p"] = subprocess.Popen(
                    [ffmpeg(), "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
                     "-r", str(fps["v"]), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12",
                     "-pix_fmt", "yuv420p", str(raw_path.with_suffix(".frames.mp4"))], stdin=subprocess.PIPE)
            try:
                writer["p"].stdin.write(f.tobytes()); writer["n"] += 1
            except (BrokenPipeError, OSError):
                pass

        await r.connect()
        print("connected:", r.status)
        await r.send_command("set_audio_enabled", {"audio_enabled": False})
        await r.send_command("set_resolution", {"resolution": args.resolution})
        await r.send_command("set_seed", {"seed": args.seed})
        await r.send_command("set_prompt", {"prompt": args.prompt, "passthrough": args.passthrough})
        await r.send_command("start", {})

        t0 = time.monotonic()
        while first["t"] is None:
            if time.monotonic() - t0 > 120:
                sys.exit("no video after 2 minutes; giving up")
            await asyncio.sleep(0.2)
        while time.monotonic() - first["t"] < total:
            left = total - (time.monotonic() - first["t"])
            print(f"\r  recording… {left:4.0f}s left ", end="", flush=True)
            await asyncio.sleep(1)
        print()

        got = None
        if args.method in ("auto", "server"):
            try:
                print("asking Reactor for its own recording of the last", args.seconds, "s…")
                await r.download_clip(args.seconds, str(raw_path), ready_timeout=120)
                got = raw_path
            except RecorderDisabledError:
                print("this model has no server recorder; using the captured frames")
            except Exception as e:  # keep the frame capture if the clip fails for any reason
                print(f"server clip failed ({type(e).__name__}: {e}); using the captured frames")
        await r.send_command("pause", {})

    if writer["p"]:
        writer["p"].stdin.close(); writer["p"].wait()
        print(f"captured {writer['n']} frames")
    frames = raw_path.with_suffix(".frames.mp4")
    if got is not None:
        frames.unlink(missing_ok=True)  # the server recording is the keeper; the backup capture isn't needed
    else:
        if not frames.exists() or writer["n"] < fps["v"] * 3:
            sys.exit("nothing usable was recorded")
        frames.replace(raw_path)
        got = raw_path
    return got


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--theme", help="a key from prompts.json")
    g.add_argument("--prompt", help="prompt text")
    g.add_argument("--loop-only", metavar="MP4", help="skip Visko; just make a loop from an existing clip")
    ap.add_argument("--model", choices=MODELS, default="stable")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--seconds", type=float, default=30, help="length to record (default 30)")
    ap.add_argument("--warmup", type=float, default=6, help="seconds to let the scene settle first (default 6)")
    ap.add_argument("--resolution", default="1080p", help="native, 1080p, 2k or 4k (default 1080p)")
    ap.add_argument("--fade", type=float, default=1.5, help="loop cross-fade seconds (default 1.5)")
    ap.add_argument("--method", choices=["auto", "server", "frames"], default="auto",
                    help="auto: Reactor's own recording, falling back to captured frames")
    ap.add_argument("--passthrough", action="store_true", help="send the prompt as-is, without server rewriting")
    ap.add_argument("--name", help="output file name (default: theme or 'custom', plus seed)")
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    out = HERE / "out"; out.mkdir(exist_ok=True)
    if args.loop_only:
        src = Path(args.loop_only)
        dst = src.with_name(src.stem + "-loop.mp4")
        make_loop(src, dst, args.fade); print("loop:", dst); return

    if args.theme:
        prompts = json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))
        if args.theme not in prompts:
            sys.exit(f"unknown theme; pick one of: {', '.join(prompts)}")
        args.prompt = prompts[args.theme]
    name = args.name or f"{args.theme or 'custom'}-{args.model}-s{args.seed}-{time.strftime('%H%M%S')}"
    raw = out / f"{name}.mp4"
    (out / f"{name}.json").write_text(json.dumps({k: v for k, v in vars(args).items() if k != "verbose"}, indent=2))

    raw = asyncio.run(record(args, raw))
    print("raw clip:", raw, f"({duration(raw):.1f}s)")
    loop = raw.with_name(raw.stem + "-loop.mp4")
    make_loop(raw, loop, args.fade)
    print("loop:    ", loop, f"({duration(loop):.1f}s)")


if __name__ == "__main__":
    main()
