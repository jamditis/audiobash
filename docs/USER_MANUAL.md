# AudioBash user manual

For version 3.4.2 on Windows, macOS, and Linux

---

## Table of contents

1. [Introduction](#introduction)
2. [Installation](#installation)
   - [Windows installation](#windows-installation)
   - [macOS installation](#macos-installation)
   - [Linux installation](#linux-installation)
3. [First-time setup](#first-time-setup)
4. [Using AudioBash](#using-audiobash)
   - [Keyboard shortcuts](#keyboard-shortcuts)
   - [Voice recording](#voice-recording)
   - [Terminal modes](#terminal-modes)
   - [Tabs](#tabs)
   - [Panes](#panes)
   - [Preview pane](#preview-pane)
5. [Settings](#settings)
   - [API keys](#api-keys)
   - [Transcription providers](#transcription-providers)
   - [Local Whisper (offline)](#local-whisper-offline)
   - [Recording modes](#recording-modes)
   - [Custom vocabulary](#custom-vocabulary)
   - [Custom instructions](#custom-instructions)
6. [Troubleshooting](#troubleshooting)
7. [FAQ](#faq)

---

## Introduction

AudioBash is a terminal that you control with your voice. It turns your speech into text, types the text into the terminal, and presses Enter for you. You can use it with Claude Code or any other command-line program.

### Key features

- You press a shortcut to start recording and press it again to stop. The shortcut works while you use another app.
- You can transcribe with Gemini, ElevenLabs, local Whisper, or your own Parakeet server.
- Local Whisper works offline without an API key.
- ElevenLabs Scribe v2 shows your words about 150 ms after you say them.
- Agent mode turns plain English into a shell command.
- You can open up to four terminals in tabs or split panes.
- The preview pane shows web pages and local files next to your terminal.
- You can add words that AudioBash often mishears to a custom vocabulary.

---

## Installation

### Windows installation

#### System requirements
- Windows 10 or Windows 11
- 4GB RAM minimum (8GB recommended)
- 200MB disk space
- Microphone for voice input

#### Installation steps

1. **Download the installer**
   - Visit [audiobash.app](https://audiobash.app) or the [GitHub releases page](https://github.com/jamditis/audiobash/releases).
   - Download the latest `.exe` installer.

2. **Run the installer**
   - Double-click the `.exe` file.
   - If Windows SmartScreen appears, click "More info" → "Run anyway".
   - Follow the steps in the installer.

3. **Open AudioBash**
   - Use the Start menu or the desktop shortcut.

4. **Grant microphone access**
   - Windows asks for permission the first time you record. Click "Yes".

---

### macOS installation

#### System requirements
- macOS 12 (Monterey) or later
- Apple Silicon (M1/M2/M3/M4) or Intel processor
- 4GB RAM minimum (8GB recommended)
- 350MB available disk space
- Microphone for voice input

#### Installation steps

1. **Download the DMG**
   - Visit [audiobash.app](https://audiobash.app) or the [GitHub releases page](https://github.com/jamditis/audiobash/releases).
   - Download the version for your Mac:
     - **Apple Silicon (M1/M2/M3/M4):** `AudioBash-3.4.2-arm64.dmg`
     - **Intel Macs:** `AudioBash-3.4.2-x64.dmg`

2. **Install the app**
   - Double-click the `.dmg` file.
   - Drag `AudioBash.app` to the Applications folder.
   - Eject the DMG.

3. **Open AudioBash**

   Open AudioBash from Applications. The v3.4.2 Mac builds are signed and notarized by Apple and pass Gatekeeper checks.

4. **Grant permissions**

   macOS asks for two permissions:

   - **Microphone access** lets AudioBash record your voice.
     - System Settings → Privacy & Security → Microphone → enable AudioBash

   - **Accessibility access** lets shortcuts work while you use another app.
     - System Settings → Privacy & Security → Accessibility → add AudioBash

---

### Linux installation

You need a 64-bit (x64) distribution.

- **AppImage:** Run `chmod +x AudioBash-*.AppImage`, then open the file.
- **Debian or Ubuntu:** Run `sudo dpkg -i AudioBash-*.deb`.

Under Wayland, global shortcuts work only if your desktop supports the GlobalShortcuts portal. If a shortcut doesn't respond, use an X11 session or the on-screen controls.

---

## First-time setup

The first time you open AudioBash, a short welcome tour explains the main features. Then follow these steps.

### Step 1: Choose a transcription service

| Provider | Best for | API key source |
|----------|----------|----------------|
| **Gemini** (recommended) | Most users. Google offers a free tier. | [aistudio.google.com](https://aistudio.google.com/app/apikey) |
| **ElevenLabs** | Text that appears as you speak (about 150 ms) | [elevenlabs.io](https://elevenlabs.io) |
| **Local Whisper** | Offline use | Not needed |

### Step 2: Enter your API key

1. Click the **gear icon** in the top-right corner.
2. Paste the key in the Gemini or ElevenLabs field under API Keys.
3. Select a model under Transcription model.
4. Click "Save".

For local Whisper, follow the steps in [Local Whisper (offline)](#local-whisper-offline).

### Step 3: Test voice recording

1. Press **Option+S** (Mac) or **Alt+S** (Windows and Linux) to start recording.
2. Say a simple command, such as "list files in current directory".
3. Press the shortcut again to stop.
4. Check that the text appears in the terminal.

---

## Using AudioBash

### Keyboard shortcuts

| Action | Windows / Linux | macOS |
|--------|-----------------|-------|
| Start/stop recording | `Alt+S` | `Option+S` |
| Cancel recording | `Alt+A` | `Option+A` |
| Toggle raw/agent mode | `Alt+M` | `Option+M` |
| Show/hide window | `Alt+H` | `Option+H` |
| Clear terminal | `Alt+C` | `Option+C` |
| Cycle layouts | `Alt+L` | `Option+L` |
| Resend last transcription | `Alt+R` | `Option+R` |
| Switch to tab 1-4 | `Alt+1` to `Alt+4` | `Option+1` to `Option+4` |
| Focus next or previous pane | `Alt+Right` / `Alt+Left` | `Option+Right` / `Option+Left` |
| Split pane horizontally | `Alt+-` | `Option+-` |
| Split pane vertically | `Alt+\` | `Option+\` |
| Resize pane | `Alt+Shift+Arrow` | `Option+Shift+Arrow` |
| Zoom or unzoom pane | `Alt+Z` | `Option+Z` |
| Close pane | `Alt+W` | `Option+W` |
| Bookmark current folder | `Alt+B` | `Option+B` |
| Show/hide preview pane | `Alt+P` | `Option+P` |
| Save a preview screenshot | `Alt+Shift+P` | `Option+Shift+P` |

### Voice recording

1. Press `Alt+S` (`Option+S` on a Mac) to start recording.
2. Speak your command.
3. Press the shortcut again to stop. AudioBash then transcribes your speech.

#### Recording states

| Indicator | Meaning |
|-----------|---------|
| Red pulse | Recording |
| Yellow | Transcribing |
| Green | Ready to record |
| Gray | Disabled or no API key |

#### Tips for best results

- Speak clearly at your normal speed.
- Record in a quiet place.
- Wait for the last command to finish before you record the next one.

### Terminal modes

AudioBash has two voice modes. To switch, press **Alt+M** (Windows and Linux) or **Option+M** (Mac).

#### Raw mode (default)

AudioBash types your exact words. Use raw mode for commands that you know and for talking to Claude Code.

**Example:** Say "cd projects", and AudioBash types `cd projects`.

#### Agent mode

You say what you want in plain English, and the AI writes the command. Use agent mode when you don't know the exact command.

**Example:** Say "show me all JavaScript files modified in the last week", and AudioBash types `find . -name "*.js" -mtime -7`.

### Tabs

You can open up to four tabs. Each tab has its own folder, command history, and shell.

- **New tab:** Click the `+` button.
- **Switch tabs:** Click a tab or press `Alt+1` to `Alt+4`.
- **Close tab:** Click the `×` on the tab.
- **Rename tab:** Double-click the tab title.

### Panes

Press **Alt+L** (Windows and Linux) or **Option+L** (Mac) to go through the five preset layouts:

1. **Single** shows one terminal.
2. **Side by side** shows two terminals next to each other.
3. **Stacked** shows two terminals, one above the other.
4. **Grid** shows four terminals.
5. **Main and sidebar** shows one large terminal and one narrow terminal.

You can also split any pane from its toolbar. Drag a divider to resize panes, or double-click it to make them equal.

### Preview pane

The preview pane shows a localhost page, HTML, Markdown, or an image next to your terminal. It reloads when a local file changes. A screenshot of the preview goes to your current folder and the clipboard.

---

## Settings

To open Settings, click the **gear icon** in the top-right corner.

### API keys

| Setting | Purpose |
|---------|---------|
| Gemini API key | Transcription and agent mode with Gemini |
| ElevenLabs API key | Transcription with ElevenLabs Scribe |

AudioBash encrypts your keys and stores them on your computer. If your system has no secure storage, AudioBash keeps a new key only until you close the app.

### Transcription providers

- **Gemini 2.0 Flash** is fast, and Google offers a free tier. We recommend it for new users.
- **Gemini 2.5 Flash** is a newer Gemini model.
- **ElevenLabs Scribe** transcribes after you stop recording.
- **ElevenLabs Scribe v2** shows your words about 150 ms after you say them.
- **Local Whisper** works offline on your computer.
- **Parakeet** works offline if you run your own Parakeet server on an NVIDIA GPU.

To switch models without opening Settings, click the model name in the voice panel.

### Local Whisper (offline)

Local Whisper needs no API key, and your audio stays on your computer. To set it up:

1. Install FFmpeg and make sure it is on your PATH.
2. Open Settings and click "One-click setup". AudioBash downloads whisper.cpp and the small.en model (466 MB).
3. Select the model.

### Recording modes

The voice panel has three recording modes:

- **Manual** records until you press the shortcut again.
- **Auto-stop** stops when you finish speaking.
- **Continuous** keeps listening after each command.

### Custom vocabulary

You can correct words that AudioBash often mishears:

1. Open Settings and find Custom Vocabulary.
2. Add an entry, such as "see dee" → "cd" or "git hub" → "GitHub".
3. Click "Save".

### Custom instructions

You can write separate instructions for raw mode and agent mode. For example: "I'm working on a Python project. Technical terms like pytest, venv, and pip are common."

---

## Troubleshooting

### Windows issues

#### "Windows protected your PC" warning
Click "More info" → "Run anyway". Windows shows this because the Windows installer is not code-signed.

#### Global shortcuts not working
- Check whether another app uses the same shortcut.
- Restart AudioBash.
- Run AudioBash as administrator.

#### No sound in recording
- Check Windows Sound Settings → Input
- Check that the correct microphone is selected
- Check microphone permissions in Windows Privacy settings

### macOS issues

#### "AudioBash is damaged and can't be opened"
Delete that copy and download the correct v3.4.2 DMG again from the [official release](https://github.com/jamditis/audiobash/releases/tag/v3.4.2). Do not override this warning. A signed and notarized release must pass Gatekeeper checks.

#### App crashes on launch (Apple Silicon)
Version 2.4.0 fixed this crash. If you have an older version, install the latest release.

#### Terminal doesn't accept keyboard input
1. Click inside the terminal window
2. Close and reopen the app
3. Check that AudioBash has Accessibility permissions

#### Global shortcuts (Option+S) not working
1. System Settings → Privacy & Security → Accessibility
2. Find AudioBash in the list (add it if not present)
3. Toggle it off and on again
4. Restart AudioBash

#### Microphone not working
1. System Settings → Privacy & Security → Microphone
2. Check that AudioBash is on
3. Test your microphone in another app

### General issues

#### "API key is invalid" error
- Check that you copied the whole key.
- Check that you pasted it in the field for the correct service.
- Check whether the service needs billing details on your account.
- Create a new API key.

#### Transcription is inaccurate
- Speak more slowly and clearly
- Reduce background noise
- Try a different transcription provider
- Add words that AudioBash often mishears to your custom vocabulary

#### Terminal shows garbled output
- Press `Ctrl+C` to interrupt
- Type `reset` and press Enter
- Close the tab and open a new one

---

## FAQ

### Is AudioBash free?
Yes. AudioBash is free and open source. Gemini and ElevenLabs need an API key and may charge you for use. Google offers a free tier for Gemini. Local Whisper is free and needs no key.

### Does AudioBash work offline?
Yes, if you use local Whisper or your own Parakeet server. Gemini and ElevenLabs need an internet connection.

### Can I use AudioBash with any shell?
Yes. AudioBash starts PowerShell on Windows and your default shell on macOS and Linux. You can choose another shell under Default shell in Settings, or type a shell's name to start it.

### Is my voice data private?
If you use Gemini or ElevenLabs, AudioBash sends your audio to that service. Agent mode also sends some terminal output, your current folder, and your last command. AudioBash does not keep your recordings. With local Whisper, your audio stays on your computer. See the [privacy policy](https://audiobash.app/privacy.html) for details.

### How do I update AudioBash?
Download the latest version from [audiobash.app](https://audiobash.app) or the [GitHub releases page](https://github.com/jamditis/audiobash/releases) and install it. Your settings stay in place.

### Can I use AudioBash with Claude Code CLI?
Yes. Type `claude` in the terminal to start Claude Code, then talk to it in raw mode.

### Where are settings stored?
- **Windows**: `%APPDATA%\AudioBash\`
- **macOS**: `~/Library/Application Support/AudioBash/`
- **Linux**: `~/.config/audiobash/`

### How do I report bugs or request features?
Visit [github.com/jamditis/audiobash/issues](https://github.com/jamditis/audiobash/issues)

---

## Support

- **Website**: [audiobash.app](https://audiobash.app)
- **Documentation**: [audiobash.app/manual.html](https://audiobash.app/manual.html)
- **Issues**: [github.com/jamditis/audiobash/issues](https://github.com/jamditis/audiobash/issues)
- **Sponsor**: [github.com/sponsors/jamditis](https://github.com/sponsors/jamditis)
- **Author**: Joe Amditis ([@jamditis](https://github.com/jamditis))

---

*AudioBash v3.4.2*
