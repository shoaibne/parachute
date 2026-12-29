<img src="src/ui/art/mark.svg" width="72" alt="">

# Parachute

**Talk less, do more.** A companion for Skydive, by Neurema Labs. Designed by Shoaib Salim Attar.

You tell Skydive what to do. Parachute gives you the four things you'd otherwise have to keep saying, one in each corner of the screen: **Undo, Go faster, Go slower** and **Stop**. Look at a corner, or point a finger at it, for two seconds.

![Four faint corners over a desktop, with Go faster filling at the top right. The open apps hang near the bottom right with small clouds, and the task with its progress is at the right edge](docs/working.png)

*Parachute's own screens on a drawn desktop.*

## Install

Get the newest version from **Releases**, on the right of this page.

**Mac** (macOS 13 or later)
1. If you have an older Parachute, quit it first from its icon in the menu bar.
2. Open the `.dmg` and drag Parachute to Applications.
3. Open it. This version isn't signed by Apple yet, so your Mac will stop it the first time. Go to System Settings > Privacy & Security, scroll down and choose **Open Anyway**.
4. Press **Allow** and switch on Parachute in the list that opens. This lets it press Skydive's Stop button and type "go faster" for you.

**Windows** (64-bit)
1. Run the `.exe`. It isn't signed yet either: choose **More info**, then **Run anyway**.

After that, Parachute opens by itself whenever Skydive does.

## Set up your eyes or your finger

![The set-up: one dot in the middle, and a ring around it that fills as you circle your head](docs/setup.png)

It takes about a minute.

1. **See yourself.** The camera picture shows only here, with a hint if something would help, such as more light.
2. **Look at one dot while you circle your head.** This is how Parachute learns to tell a turned head from a turned eye, so it still works tomorrow, when you sit differently.
3. **Follow the dot** to a few places.
4. **Try each corner.** A corner that isn't steady enough is left out, and Parachute tells you which one.

Then press **Try the corners** to practise. Nothing is sent to Skydive while you do.

**If a corner only glows, look or point a little past it.** Afterwards Parachute keeps lining itself up, from every corner you use and, on a Mac, from where you click. If it still feels off, press **Line up**: one dot, three seconds.

## What you see while Skydive works

- **The four corners**, as thin lines. They fill while you look or point, and say what happened.
- **Your open apps**, with a small cloud on the one Skydive is using.
- **The task**, with a small canopy that fills as it goes. The percentage is an estimate.

None of it can be clicked or get in the way: it is a drawing, and every click goes straight through to what is underneath. It fades where your pointer goes, and it's gone when Skydive rests.

Everything else is in one small window:

![Parachute's window in light and dark: the four corners, one button, and switches for your eyes, your finger, hearing the task and opening with Skydive](docs/window.png)

Turn on **Hear the task** if you talk to Skydive. Parachute then listens while Skydive does, works out the words on your Mac, and shows you the task. Needs macOS 26 or later.

## Good to know

- **There is no official way to connect to Skydive.** Parachute reads and types into its panel, so an update to Skydive can break it. It expects Skydive in English.
- **Undo, Go faster and Go slower are requests** typed to Skydive, which decides how to follow them. Stop presses Skydive's own Stop button, or on Windows presses Esc twice, which Skydive also takes as stop.
- **Go faster always adds "but still ask me before you send, buy or delete anything".** That is an instruction to Skydive, not a lock.
- **Progress is a guess**, from the parts of your request, the app in front and how long things usually take. Parachute says when Skydive has stopped, never that a task is done.
- **On Windows** Parachute can't see what Skydive is doing, so there is no task, no progress and no hearing. The corners and the apps work.
- **Your camera** is on only while the corners are there to be used, or during set-up. Pictures, sound and words never leave your computer and are never saved. Parachute never goes online.

## Not proven yet

- **Eyes and finger with real people.** The calibration was tested on made-up people and a drawn face and hand. There, nearly every look at a corner worked right after set-up, and about 98 in 100 later on, sitting differently. About 1 in 100 long looks at something else set off a corner by mistake.
- **This version next to the real Skydive.** It was tested with a practice version of it.

## Build it yourself

You need Node 24, and for the Mac app a Mac with Apple's command line tools (Xcode 26).

```bash
npm ci
npm run setup
npm start
```

`npm test` runs the calibration, the logic and the whole app with a practice Skydive. `npm run mac` and `npm run win` make the installers. To sign them, set `CSC_NAME` or `CSC_LINK` first.

| Folder | What's in it |
| --- | --- |
| `src/ui` | The window, the set-up, the corners, and the calibration (`gaze-math.mjs`) |
| `src/core` | What Skydive is busy with, and what the corners say to it |
| `src/native`, `native-mac` | The parts that talk to Mac and Windows |
| `test` | Tests, made-up people, a practice Skydive and a drawn camera |

The version that keeps a list of tasks and hands them to Skydive one by one is on the branch `with-lists`.

© 2026 Neurema Labs. See [LICENSE](LICENSE) and [THIRD-PARTY.md](THIRD-PARTY.md). Not made by, or connected with, OpenAI.
