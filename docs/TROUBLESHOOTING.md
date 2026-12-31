# AudioBash troubleshooting guide

Use this guide to fix common problems with AudioBash.

---

## Quick checks

1. Look for the AudioBash icon in the system tray or menu bar. AudioBash keeps running there after you close the window.
2. Press `Alt+H` (`Option+H` on a Mac) to show the window.
3. Type a simple command, such as `echo hello`, to check that the terminal responds.
4. Check the logs.

AudioBash saves its logs in the `logs` folder inside its app-data folder:

- **Windows**: `%APPDATA%\AudioBash\logs\`
- **macOS**: `~/Library/Application Support/AudioBash/logs/`
- **Linux**: `~/.config/audiobash/logs/`

Open `audiobash.log` and any `crash-*.json` files.

---

## Common problems

### Terminal

#### The terminal is blank or does not respond

1. Wait a few seconds for the terminal to start.
2. Resize the window to redraw the terminal.
3. Click the `+` button to open a new tab.
4. Close and reopen AudioBash.

If the terminal is still blank, check your shell from another terminal app:

```bash
echo $SHELL       # macOS/Linux
```

Then select a different shell under Default shell in Settings.

#### The terminal shows strange characters

You may see symbols instead of text, or codes such as `[32m`.

1. Press `Ctrl+L`, or type `clear` (`cls` on Windows).
2. Use bash, zsh, or PowerShell.
3. Open a new tab.

#### Commands do not run

1. Click inside the terminal.
2. Press `Ctrl+C` to stop a program that is still running.
3. If the text appears but does not run, press Enter. Then check in Settings whether command preview is on.

---

### Voice input

#### The microphone does not work

1. Check the microphone permission:
   - **macOS**: System Settings → Privacy & Security → Microphone
   - **Windows**: Settings → Privacy → Microphone
2. Turn on AudioBash in the list, then close and reopen it.
3. Test the microphone in another app.
4. If the voice panel shows `[CC /voice]`, check the destination shown under the mic button. When Auto-Send is on, AudioBash sends your text to that pane. If every pane is using `/voice`, turn it off in one pane to use the AudioBash mic.

#### Transcription fails

You may see a "Transcription failed" error or get no text.

1. Open Settings and check the API key for the model that you selected.
2. Check your internet connection. Gemini and ElevenLabs need one.
3. Speak clearly, closer to the microphone, in a quiet place.
4. Try a different model.
5. If you use local Whisper, check that FFmpeg is installed and on your PATH.

#### "No speech detected" error

- Speak louder or move closer to the microphone.
- Record for at least one to two seconds.
- Check that your microphone is the default recording device.

---

### Performance

#### AudioBash uses a lot of memory

1. Close tabs that you do not use.
2. Stop any command that prints a lot of output.
3. Restart AudioBash.

#### AudioBash uses a lot of CPU

1. Press `Ctrl+C` to stop a command that prints a lot of output.
2. Close tabs that you do not use.
3. Turn off scanlines in Settings.

#### AudioBash starts slowly

1. Check that your disk has free space.
2. Check whether your antivirus program scans AudioBash each time it starts.

---

### Installation

#### "node-pty failed to compile" (macOS)

You may see this error when you build AudioBash from source.

```bash
# Install the Xcode command line tools
xcode-select --install

# Clean and reinstall
rm -rf node_modules package-lock.json
npm install
```

#### AudioBash closes as soon as it opens on Apple Silicon (M1/M2/M3/M4)

Versions before v2.4.0 had this problem ([#29](https://github.com/jamditis/audiobash/issues/29)). The build process broke the code signature on `spawn-helper`, a file from node-pty, so macOS stopped the app. The app also had no error handling at startup, so it closed without a message.

1. Install the latest version from [Releases](https://github.com/jamditis/audiobash/releases).

2. If you built AudioBash from source and it still crashes, check the permission and signature of `spawn-helper`:
   ```bash
   # Find spawn-helper in the built app
   find release/mac-arm64/AudioBash.app -name "spawn-helper"

   # Check that it has execute permission and a valid signature
   ls -la <path-to-spawn-helper>
   codesign -v <path-to-spawn-helper>

   # If the signature is invalid, sign the file again
   codesign --force --sign - <path-to-spawn-helper>
   ```

3. Read the system log for the error:
   ```bash
   log show --predicate 'process == "AudioBash"' --last 5m
   ```

#### AudioBash does not open on macOS

1. Check that you downloaded v3.4.2 from the [official release](https://github.com/jamditis/audiobash/releases/tag/v3.4.2).
2. Delete the blocked copy and download the correct DMG again.
3. Open AudioBash from Applications. The release is signed and notarized by Apple.
4. If Gatekeeper still rejects the app, report the failed download and stop. Do not override the warning.

#### Build tools are missing on Linux

You need these packages only to build AudioBash from source.

```bash
# Debian/Ubuntu
sudo apt update
sudo apt install build-essential python3 libx11-dev

# Fedora
sudo dnf install gcc-c++ python3 libX11-devel

# Then reinstall
rm -rf node_modules
npm install
```

---

## Error codes

You may see these codes in the logs or in an error message.

| Code | Category | Problem | What to do |
|------|----------|---------|------------|
| E1001 | Network | Connection timed out | Check your internet connection and try again |
| E1002 | Network | WebSocket connection failed | Check your internet connection and try again |
| E1003 | Network | Too many requests | Wait, then try again |
| E2001 | Audio | Microphone access denied | Grant microphone permission |
| E2002 | Audio | Recording failed | Check that the microphone is connected |
| E2003 | Audio | Recording too long | Make a shorter recording |
| E3001 | Terminal | Shell did not start | Restart AudioBash |
| E3002 | Terminal | Shell stopped | Wait for a new terminal to open |
| E4001 | Transcription | No API key | Add a key in Settings |
| E4002 | Transcription | Transcription failed | Check your API key and internet connection |
| E4003 | Transcription | Invalid API key | Check the key in Settings |
| E4004 | Transcription | Recording too short | Speak for longer |
| E4005 | Transcription | No speech detected | Speak louder or move closer to the microphone |
| E5001 | Storage | Settings file damaged | AudioBash resets your settings |
| E8001 | System | Out of memory | Close other apps |
| E8002 | System | A part of the app did not load | Reinstall AudioBash |

---

## Reset AudioBash

### Clear the logs

Close AudioBash and delete the `logs` folder. The [quick checks](#quick-checks) list its location on each system.

### Clear all settings

This deletes your settings, API keys, saved layouts, and downloaded models.

1. Close AudioBash from the system tray or menu bar.
2. Delete the app-data folder:
   - **Windows**: `%APPDATA%\AudioBash\`
   - **macOS**: `~/Library/Application Support/AudioBash/`
   - **Linux**: `~/.config/audiobash/`
3. Open AudioBash and add your API key again.

---

## Report a problem

Search the [existing issues](https://github.com/jamditis/audiobash/issues) first. If you do not find your problem, open a new issue with:

- Your AudioBash version and operating system
- Any error code or message
- The steps that cause the problem, and what you expected to happen
- The part of `audiobash.log` from the time of the problem
- A screenshot, if the problem is visible

Logs and screenshots can contain private information. Remove it before you post.

---

*Last updated: December 2026*
