<img src="src/ui/art/mark.svg" width="72" alt="">

# Parachute

**Talk less, do more.** A companion for Skydive, by Neurema Labs. Designed by Shoaib Salim Attar.

Paste everything that needs doing, in any shape. Parachute turns it into short steps, hands them to Skydive one at a time, and shows you how it's going. You answer with a look, a finger or a click.

![Parachute beside Skydive's panel, working on step one of three, with the open apps in the bottom left corner](docs/working.png)

*Parachute's own screens on a drawn desktop.*

## Install

Get the newest version from **Releases**, on the right of this page.

**Mac** (macOS 13 or later)
1. If you have an older Parachute, quit it first from its icon in the menu bar.
2. Open the `.dmg` and drag Parachute to Applications.
3. Open it. This version isn't signed by Apple yet, so your Mac will stop it the first time. Go to System Settings > Privacy & Security, scroll down and choose **Open Anyway**.
4. Press **Allow** and switch on Parachute in the list that opens. This lets it type into Skydive.

**Windows** (64-bit)
1. Run the `.exe`. It isn't signed yet either: choose **More info**, then **Run anyway**.

After that, Parachute opens by itself whenever Skydive does. You can also press Control + Shift + Space on a Mac, or Alt + Shift + Space on Windows.

## Use

1. Paste or type what needs doing and press Return. Check the steps, then press **Start**.
2. Parachute opens Skydive if it has to, and puts each step in Skydive's own box, where you can read it before it goes.
3. When Skydive finishes, it types a short report into Parachute's box and the next step goes over by itself. If it has a question, Parachute shows it with **Yes**, **No** and a line to type in.
4. If Skydive stops without a report, Parachute asks whether the step is done. It never decides that for you.

On a Mac you can select text in most apps and press the shortcut to turn it into steps.

![Skydive asks before it sends a reply, and Parachute shows the question with Yes and No](docs/question.png)

### The four corners

Turn on **Use my eyes** or **Use my finger** in Settings. Set-up takes about half a minute. Then look or point at a corner for two seconds.

| Corner | While Skydive works | When it stops and asks if a step is done |
| --- | --- | --- |
| Top left | Undo | Undo |
| Top right | Go fast | |
| Bottom left | Go slow | Not yet |
| Bottom right | Pause, then Resume | It's done |

## Good to know

- **There is no official way to connect to Skydive.** Parachute reads and types into its panel, so an update to Skydive can break it. It expects Skydive in English.
- **Go fast, Go slow and Undo are requests** typed to Skydive, which decides how to follow them. Pause presses Skydive's own Stop.
- **"Ask me before you send, buy or delete anything"** goes with every step. That is an instruction to Skydive, not a lock.
- **Speak** (macOS 26 or later) says the steps through a microphone made of Parachute's own voice. Your own microphone stays in it, so Skydive still hears you, and you get it back straight after. Addresses, codes and long steps are typed instead.
- **On Windows** Parachute can't see what Skydive is doing. It moves on when Skydive reports, or when you say so. It can't speak there.
- **Your camera** is on only while Skydive works through your list, or during set-up. Pictures never leave your computer, and nothing else does either: Parachute never goes online.

## Not proven yet

- Skydive's reports, and spoken steps, with the real Skydive. So far they've been tested with a practice version of it.
- Eyes and finger with a real person. They were tested with drawn pictures.
- The Windows app next to the real Skydive.

## Build it yourself

You need Node 24, and for the Mac app a Mac with Apple's command line tools.

```bash
npm ci
npm run setup
npm start
```

`npm test` runs the logic and end-to-end tests with a practice Skydive. `npm run mac` and `npm run win` make the installers. To sign them, set `CSC_NAME` or `CSC_LINK` first.

| Folder | What's in it |
| --- | --- |
| `src/core` | Splitting text into steps, the list, and the handover |
| `src/ui` | The panel, the corners and the camera |
| `src/native`, `native-mac` | The parts that talk to Mac and Windows |
| `test` | Tests, a practice Skydive and a drawn camera |

© 2026 Neurema Labs. See [LICENSE](LICENSE) and [THIRD-PARTY.md](THIRD-PARTY.md). Not made by, or connected with, OpenAI.
