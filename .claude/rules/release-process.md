# Release process for AudioBash

When creating a new release, follow these steps in order:

## 1. Update the release version

`package.json` carries two version states. The top-level `version` is the build and artifact version. `releasePolicy.publicVersion` is the version that the website advertises. Update the build version here. Do not change the public version or freeze the current release card before the new release assets are published.

Update `package.json` and the root package fields in `package-lock.json` without creating a tag. Then synchronize and check every generated documentation fallback and download filename:

```bash
npm version X.X.X --no-git-tag-version
npm run version:sync
npm run version:check
```

Review every generated change. While the build and public versions differ, the sync command pins documentation fallbacks to the existing public version and leaves download filenames unchanged. It must not change historical release text, dependency versions, dates, or release evidence.

## 2. Update README.md

If the release includes new features, update the Features section in README.md to reflect them.

## 3. Build the release candidate

Do not use the local macOS package command for release files. It creates development packages with ad hoc signing and an explicit notarization skip. After the exact reviewed commit reaches the current `master` branch, dispatch the release-candidate workflow for that commit:

```bash
gh workflow run .github/workflows/build.yml \
  --ref master \
  -f release_commit=EXACT_REVIEWED_COMMIT
```

Wait for all five job runs to pass: macOS arm64, macOS x64, Windows, Linux, and aggregate verification. Download all workflow artifacts, then run `scripts/verify-release-artifact-set.cjs` with the exact commit, repository, run ID, and run attempt before creating a tag or draft release.

## 4. Run tests

```bash
npx vitest run
```

All tests must pass before proceeding. Do not skip this step.

## 5. Commit and push

Review `git status --short` and every diff. Start with both package identity files, then stage every reviewed file reported by `git status --short`, including all files reported by `version:sync`:

```bash
git status --short
git add package.json package-lock.json
git add [every reviewed generated, test, documentation, and source file]
git commit -m "release: explain why this version is needed"
git push origin [branch]
```

## 6. Create and push the tag

```bash
git tag vX.X.X
git push origin vX.X.X
```

## 7. Create GitHub release

**The release MUST follow this template.** This is non-negotiable.

### Release title format
```
vX.X.X — Short description
```

### Release notes template

```markdown
<div align="center">

![AudioBash vX.X.X](https://audiobash.app/screenshots/[best-screenshot]-web.png)

<br>

### ⬇️ Download

<table>
<tr>
<td align="center" width="250">

**🖥️ Windows**
**[AudioBash.Setup.X.X.X.exe](https://github.com/jamditis/audiobash/releases/download/vX.X.X/AudioBash.Setup.X.X.X.exe)**
`SIZE MB` · Windows 10/11 x64

</td>
<td align="center" width="250">

**🍎 macOS — Apple Silicon**
**[AudioBash-X.X.X-arm64.dmg](https://github.com/jamditis/audiobash/releases/download/vX.X.X/AudioBash-X.X.X-arm64.dmg)**
M1 / M2 / M3 / M4

</td>
<td align="center" width="250">

**💻 macOS — Intel**
**[AudioBash-X.X.X-x64.dmg](https://github.com/jamditis/audiobash/releases/download/vX.X.X/AudioBash-X.X.X-x64.dmg)**
x64 Macs

</td>
</tr>
</table>

<br>

</div>

---

## What changed

[1-2 sentence summary of the release theme]

### [Section heading for major change category]

[Bullet points describing changes — use **bold** for feature names]

### [Additional sections as needed]

### Test results

**N passed** · N skipped · 0 failures across N test files.

---

<details>
<summary>Installation notes</summary>

### Windows
1. Download and run the `.exe` installer
2. Windows SmartScreen may warn — click **More info → Run anyway**
3. Launch AudioBash from desktop or Start Menu

### macOS
1. Download the `.dmg` for your Mac type
2. Drag AudioBash to Applications
3. Open AudioBash normally from Applications
4. Grant microphone permission when prompted

If Gatekeeper warns or blocks the verified download, stop the release and investigate its signature, notarization ticket, stapling, quarantine path, and uploaded hash. Do not publish bypass instructions.

</details>

---

**Full changelog**: https://github.com/jamditis/audiobash/compare/vPREVIOUS...vX.X.X
```

### Key requirements
- **Hero screenshot** at the top — pick the most visually striking `-web.png` from `docs/screenshots/`
- **Three-column download table** with direct download links for all platforms
- **File size** shown for Windows installer (use backtick code formatting)
- **Platform badges** with emojis (🖥️ Windows, 🍎 Apple Silicon, 💻 Intel)
- **Collapsible installation notes** — same content every release, keeps the page clean
- **Test results** section with exact pass/skip/fail counts
- **Full changelog** link at the bottom comparing to previous version tag

### All platforms in every release

Every release must attach the exact seven files from the verified release-candidate workflow: two macOS DMGs, two macOS zip files, one Windows installer, one Linux AppImage, and one Linux Debian package. Task 14 must download the workflow artifacts, verify their manifest and hashes again, and attach those same bytes. Do not rebuild files from a tag or reuse files from an earlier release.

The owner can approve a release without Mac files when Apple blocks the Mac build. This is the only exception. The Windows and Linux jobs must pass on the exact commit. The aggregate check cannot run, so check the three files against the `SHA256-windows-x64.txt` and `SHA256-linux-x64.txt` files from the same run, attach those three files, and record this in the release evidence. For such a release, "seven files" in the later steps and the checklist means these three files, and the notes say which version stays the Mac download.

```bash
node scripts/verify-release-artifact-set.cjs artifacts RELEASE_COMMIT OWNER/REPOSITORY RUN_ID RUN_ATTEMPT
```

### Command
```bash
gh release create vX.X.X --draft \
  --title "vX.X.X — Short description" \
  --notes "$(cat <<'EOF'
[paste release notes here]
EOF
)" \
  "artifacts/macos-arm64/AudioBash-X.X.X-arm64.dmg" \
  "artifacts/macos-arm64/AudioBash-X.X.X-arm64.zip" \
  "artifacts/macos-x64/AudioBash-X.X.X-x64.dmg" \
  "artifacts/macos-x64/AudioBash-X.X.X-x64.zip" \
  "artifacts/windows-x64/AudioBash.Setup.X.X.X.exe" \
  "artifacts/linux-x64/AudioBash-X.X.X.AppImage" \
  "artifacts/linux-x64/AudioBash-X.X.X.deb"
```

Do not publish the draft until Task 14 downloads every attachment again and verifies its hash against the candidate manifest.

## 8. Activate the public version

Do this only after the GitHub release is published, all seven direct asset URLs return the verified files, and the release manifest still passes. Freeze the previous release card, remove all `data-version` and `data-download` attributes from it, and author the new current release card. Update current release copy on the homepage, latest page, release page, and macOS page.

Set `releasePolicy.publicVersion` in `package.json` to the top-level package version. Set `releasePolicy.macPublicVersion` to the newest version that has Mac files. When a release has no Mac files, leave this version, the Mac text and the macOS page unchanged. Then synchronize, check, test, and review every generated documentation change:

```bash
npm run version:sync
npm run version:check
npx vitest run tests/unit/docsReleases.test.ts tests/unit/syncVersion.test.ts
```

Commit and push the public activation separately. Confirm the deployed site resolves each download button to the already-published verified asset. If any URL or hash differs, revert the public activation and stop.

## Checklist

- [ ] Version bumped in `package.json` and the root `package-lock.json` fields without a tag
- [ ] `npm run version:sync` completed and every generated change reviewed
- [ ] `npm run version:check` passed
- [ ] README.md updated with new features (if applicable)
- [ ] Release-candidate workflow dispatched from `master` with `release_commit` set to the exact reviewed commit
- [ ] All five job runs passed for the exact reviewed commit
- [ ] `scripts/verify-release-artifact-set.cjs` passed on the downloaded workflow artifacts
- [ ] Both downloaded macOS DMGs opened normally under Gatekeeper without a bypass
- [ ] `AudioBash-X.X.X-arm64.dmg` verified and ready for the draft release
- [ ] `AudioBash-X.X.X-arm64.zip` verified and ready for the draft release
- [ ] `AudioBash-X.X.X-x64.dmg` verified and ready for the draft release
- [ ] `AudioBash-X.X.X-x64.zip` verified and ready for the draft release
- [ ] `AudioBash.Setup.X.X.X.exe` verified and ready for the draft release
- [ ] `AudioBash-X.X.X.AppImage` verified and ready for the draft release
- [ ] `AudioBash-X.X.X.deb` verified and ready for the draft release
- [ ] All tests passing
- [ ] Changes committed and pushed
- [ ] Git tag created and pushed
- [ ] GitHub release created with hero screenshot + download table template
- [ ] The exact seven verified files uploaded to the draft release
- [ ] Every draft attachment downloaded again and matched to the candidate manifest before publication
- [ ] GitHub release published and all seven direct asset URLs returned the verified files
- [ ] Previous release card frozen and the new current release card authored
- [ ] `releasePolicy.publicVersion` advanced only after publication
- [ ] `releasePolicy.macPublicVersion` advanced when the release has Mac files, and unchanged when it has none
- [ ] Public activation tests, version check, deployed links, and hashes passed
