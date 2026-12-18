# Visko background capture

Records a Visko Orbis (Reactor) scene to MP4 and turns it into a seamless loop for the game's backgrounds.
Visko only streams live video, so the script runs a short session, lets the scene settle, records, and
cross-fades the end into the start.

## Setup (once)

```powershell
cd tools/visko
python -m venv .venv
.venv\Scripts\python -m pip install reactor-sdk numpy
[Environment]::SetEnvironmentVariable("REACTOR_API_KEY", "rk_...", "User")   # never commit the key
```

Needs ffmpeg on PATH.

## Use

```powershell
.venv\Scripts\python capture.py --theme steel-night                 # a prompt from prompts.json
.venv\Scripts\python capture.py --prompt "..." --seed 7             # your own prompt
.venv\Scripts\python capture.py --loop-only out\some-clip.mp4       # just re-make a loop
```

Output goes to `out/` (ignored by git): `<name>.mp4` (raw), `<name>-loop.mp4` (seamless), `<name>.json` (settings, to reproduce).

- `--model stable` (default, ~$0.58/min) or `dynamic` (~$1.25/min). Billing is per second while connected;
  the script prints an estimate and caps the session on Reactor's side.
- Same prompt + `--seed` reproduces the same scene.
- `--method auto` asks Reactor for its own recording and falls back to saving streamed frames.
- `--fade` sets the loop cross-fade (default 1.5 s); `--warmup` skips the first seconds while the scene settles.
- Visko generates at 832×480; `--resolution` (default 1080p) is an upscale.
