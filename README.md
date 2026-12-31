# AudioBash

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![GitHub release](https://img.shields.io/github/v/release/jamditis/audiobash)](https://github.com/jamditis/audiobash/releases)
[![GitHub stars](https://img.shields.io/github/stars/jamditis/audiobash)](https://github.com/jamditis/audiobash/stargazers)
[![Build](https://github.com/jamditis/audiobash/actions/workflows/build.yml/badge.svg)](https://github.com/jamditis/audiobash/actions/workflows/build.yml)
[![Platform: Windows](https://img.shields.io/badge/platform-Windows-blue)](https://github.com/jamditis/audiobash/releases)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-lightgrey)](https://github.com/jamditis/audiobash/releases)
[![Website](https://img.shields.io/badge/website-audiobash.app-ff3333)](https://audiobash.app)

![AudioBash](https://i.imgur.com/rUHuOhx.png)

AudioBash is a terminal that you control with your voice. Say a command, and AudioBash types it into the terminal and runs it.

**Website:** [audiobash.app](https://audiobash.app)

## Features

### Voice

- Press `Alt+S` to start recording and press it again to stop. Your words go to the active terminal.
- Raw mode types your exact words. Agent mode turns plain English into a shell command and uses your current folder, recent output, and errors.
- Transcribe with Gemini 2.0 or 2.5 Flash, or with ElevenLabs Scribe in real-time or batch mode. Local Whisper works offline after you install FFmpeg and download the model. Parakeet works if you run your own NVIDIA GPU server.
- Add custom instructions for each mode.
- Map a spoken word to the spelling that you want, such as "next js" to "Next.js".
- When Claude Code's `/voice` mode is on in the active pane, AudioBash shows a [CC /voice] badge. The mic can still record if another pane is free. When Auto-Send is on, the voice panel names the destination tab.

### Terminal

- Open up to four terminals in tabs or split panes.
- Choose from five preset layouts, drag a divider to resize panes, or double-click it to make them equal.
- Save and load pane layouts by name.
- Give each pane one of eight colors. The color fades while the terminal is idle and turns red if the shell exits with an error.
- Open a recent or favorite folder with one click.
- Hear a sound when a command-line tool waits for your input or approval.
- Change the font size with `Ctrl+=`, `Ctrl+-`, and `Ctrl+0`.
- Select text to copy it to the clipboard.

### Preview pane

- Open a localhost page, HTML, Markdown, or an image next to your terminal.
- The preview reloads when a local file changes.
- Save a screenshot of the preview to your current folder.

### Window

- AudioBash opens at its last size and position.
- It stays in the system tray when you close the window.
- You can pin the voice panel to keep it open.

<a href="[http://www.youtube.com/watch?feature=player_embedded&v=nTQUwghvy5Q](https://www.youtube.com/watch?v=EMllHx3lIyk)" target="_blank">
 <img src="https://i.imgur.com/eVs5hBZ.png" alt="Watch the video" width="100%" border="10" />
</a>

## Installation

### Windows

Download the latest `.exe` installer from [Releases](https://github.com/jamditis/audiobash/releases).

### macOS

Download `AudioBash-3.4.2-arm64.dmg` for Apple Silicon or `AudioBash-3.4.2-x64.dmg` for Intel from [v3.4.2](https://github.com/jamditis/audiobash/releases/tag/v3.4.2). Drag AudioBash to Applications and open it. Both builds are signed and notarized by Apple.

### Linux

Download the latest `.AppImage` or `.deb` from [Releases](https://github.com/jamditis/audiobash/releases).

```bash
# AppImage (runs on most distributions)
chmod +x AudioBash-*.AppImage
./AudioBash-*.AppImage

# Debian / Ubuntu
sudo dpkg -i AudioBash-*.deb
```

On Wayland, global shortcuts work if your desktop supports the GlobalShortcuts portal. Otherwise, use an X11 session.

### Build from source (any platform)

```bash
git clone https://github.com/jamditis/audiobash.git
cd audiobash
npm install
npm run electron:build
```

## Usage

1. Open AudioBash. It starts PowerShell on Windows and your default shell on macOS and Linux.
2. Press `Alt+S` (`Option+S` on a Mac). The voice panel opens and starts to record.
3. Say your command, such as "git status".
4. Press the shortcut again to stop. AudioBash sends the text to the terminal.

### Keyboard shortcuts

#### Voice
| Shortcut | Action |
|----------|--------|
| `Alt+S` | Start/stop voice recording |
| `Alt+A` | Cancel recording |
| `Alt+M` | Toggle raw/agent mode |
| `Alt+R` | Resend last transcription |

#### Window
| Shortcut | Action |
|----------|--------|
| `Alt+H` | Show/hide window |
| `Alt+L` | Cycle through layouts |

#### Terminal
| Shortcut | Action |
|----------|--------|
| `Alt+C` | Clear terminal |
| `Alt+-` | Split pane horizontally |
| `Alt+\` | Split pane vertically |
| `Alt+W` | Close pane |
| `Alt+Z` | Zoom or unzoom pane |
| `Alt+→` | Focus next pane |
| `Alt+←` | Focus previous pane |
| `Alt+Shift+Arrow` | Resize pane |
| `Alt+B` | Bookmark current directory |

#### Tabs
| Shortcut | Action |
|----------|--------|
| `Alt+1-4` | Switch to tab 1-4 |

#### Preview
| Shortcut | Action |
|----------|--------|
| `Alt+P` | Toggle preview pane |
| `Alt+Shift+P` | Capture screenshot |

### Voice panel options

- **Auto-send** sends each transcription to the terminal. You can turn it off in Settings.
- **Pin** keeps the voice panel open after a recording.

## Configuration

To open Settings, click the gear icon in the title bar. You can change:

- **API keys:** Add a key for Gemini or ElevenLabs.
- **Transcription model:** Choose a cloud or local model.
- **Default shell:** On Windows, choose Windows PowerShell, PowerShell 7, Command Prompt, or Git Bash. On macOS and Linux, choose your system shell, Bash, or PowerShell 7. If the shell is not installed, AudioBash tells you and starts the default one.
- **Visual theme:** Choose Void, Hacker, Amber, Midnight, or Solarized.
- **Scanlines:** Turn the CRT scanline effect on or off.

### Getting API keys

- **Gemini** (recommended): [Google AI Studio](https://aistudio.google.com/app/apikey)
- **ElevenLabs:** [ElevenLabs API keys](https://elevenlabs.io/app/settings/api-keys)

## macOS code signing

The v3.4.2 arm64 and x64 packages are signed with a Developer ID Application certificate, notarized by Apple, and stapled. Before a release, we also check the signatures of the files inside the app and confirm that Gatekeeper accepts it.

If macOS rejects a v3.4.2 download, delete that copy and download the correct DMG again from the [official release](https://github.com/jamditis/audiobash/releases/tag/v3.4.2). Do not override the warning.

## Support the project

AudioBash is free and open source. Donations help pay for costs such as the Apple Developer Program membership, which signed and notarized Mac releases need.

[![Sponsor](https://img.shields.io/badge/sponsor-❤-ff3333)](https://github.com/sponsors/jamditis)
[![Venmo](https://img.shields.io/badge/venmo-@jamditis-008CFF)](https://venmo.com/jamditis)

## Known issues

### Apple Silicon (M1/M2/M3/M4) crash on launch

Versions before v2.4.0 crashed on Apple Silicon because the build process broke the code signatures on node-pty helper files. Version 2.4.0 fixed this. The v3.4.2 Mac builds are signed and notarized (see [macOS code signing](#macos-code-signing)).

See the [troubleshooting guide](docs/TROUBLESHOOTING.md) if a current release does not open.

## Tech stack

- Electron
- React 19
- TypeScript
- xterm.js (terminal display)
- node-pty (starts the shell)
- Tailwind CSS
- Vite

## Development

Track dependency migrations and maintenance in the [AudioBash project](https://github.com/users/jamditis/projects/36).

```bash
# Install dependencies
npm install

# Run in development mode
npm run electron:dev

# Build for production
npm run electron:build
```

## License

MIT

## Author

Joe Amditis ([@jamditis](https://github.com/jamditis))
