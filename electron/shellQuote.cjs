// Shell selection and safe "change directory" command construction.
//
// Extracted from main.cjs so the security-critical quoting logic can be unit-tested in isolation:
// a regression here is a command-injection hole. These functions have no Electron dependencies.

const fs = require('fs');
const path = require('path');

function getDefaultShell() {
  return process.platform === 'win32' ? 'powershell.exe' : process.env.SHELL || 'bash';
}

function isInstalled(file) {
  try {
    if (process.platform === 'win32') {
      // lstat, because stat fails on the app execution alias of a Microsoft Store PowerShell 7.
      return !fs.lstatSync(file).isDirectory();
    }
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// The shells a person can select on this platform. The first one is the default. The renderer only
// sends an id, so it can never choose an executable path. `path` is null when it is not installed.
function listShells() {
  const { env } = process;
  const pathDirs = (env.PATH || env.Path || '').split(path.delimiter).filter(path.isAbsolute);
  const find = (candidates) => candidates.find(isInstalled) || null;
  const inDirs = (dirs, name) => dirs.map((dir) => path.join(dir, name));

  if (process.platform === 'win32') {
    const systemRoot = env.SystemRoot || 'C:\\Windows';
    const programFiles = env.ProgramFiles || 'C:\\Program Files';
    const gitDirs = [path.join(programFiles, 'Git', 'bin')];
    if (env.LOCALAPPDATA) gitDirs.push(path.join(env.LOCALAPPDATA, 'Programs', 'Git', 'bin'));
    // Windows' own bash.exe starts WSL. It exits at once when no distribution is installed, and it
    // cannot open the Windows paths that buildCdCommand writes.
    const isWslDir = (dir) =>
      dir.toLowerCase().startsWith(systemRoot.toLowerCase()) || /\\WindowsApps\\?$/i.test(dir);

    return [
      { id: 'powershell', label: 'Windows PowerShell', path: getDefaultShell() },
      {
        id: 'pwsh',
        label: 'PowerShell 7',
        path: find(inDirs([path.join(programFiles, 'PowerShell', '7'), ...pathDirs], 'pwsh.exe')),
      },
      {
        id: 'cmd',
        label: 'Command Prompt',
        path: find([path.join(systemRoot, 'System32', 'cmd.exe')]),
      },
      {
        id: 'bash',
        label: 'Git Bash',
        path: find(inDirs([...gitDirs, ...pathDirs.filter((dir) => !isWslDir(dir))], 'bash.exe')),
      },
    ];
  }

  // An app started from the Finder or a desktop launcher gets a short PATH.
  const dirs = [...pathDirs, '/bin', '/usr/bin', '/usr/local/bin', '/opt/homebrew/bin'];
  return [
    { id: 'system', label: 'System shell', path: getDefaultShell() },
    { id: 'bash', label: 'Bash', path: find(inDirs(dirs, 'bash')) },
    { id: 'pwsh', label: 'PowerShell 7', path: find(inDirs(dirs, 'pwsh')) },
  ];
}

// The shell to start for a saved id. When it is not installed, this is the default shell, and
// `missing` names the selected one so the interface can say so.
function resolveShell(id) {
  const shells = listShells();
  const selected = shells.find((shell) => shell.id === id) || shells[0];
  return selected.path ? { ...selected, missing: null } : { ...shells[0], missing: selected.label };
}

// The current directory in Git Bash output, as a Windows path. Its prompt sets the window title to
// "MINGW64:/c/work". Returns null when there is no title or the folder is not on a Windows drive.
function readGitBashCwd(data) {
  const titles = [...data.matchAll(/\x1b\]0;[^\x07:]*:\/([a-z])(\/[^\x07]*)?\x07/gi)];
  const last = titles[titles.length - 1];
  return last ? `${last[1].toUpperCase()}:${(last[2] || '/').replace(/\//g, '\\')}` : null;
}

// Build a safe "change directory" command line for a specific shell. The path is quoted so its
// contents can never be parsed as shell syntax; quoting rules differ per shell, so the caller
// passes the shell the PTY was actually spawned with rather than inferring it from process.platform.
// Returns { command } on success or { error } when the shell has no safe quoting for the path.
function buildCdCommand(shell, dir) {
  const name = path.basename(String(shell || '')).toLowerCase();

  // PowerShell / PowerShell Core: single-quoted strings are literal; an embedded quote is doubled.
  // -LiteralPath disables wildcard expansion so [], *, ? in the path stay literal.
  if (name.includes('powershell') || name === 'pwsh' || name === 'pwsh.exe') {
    return { command: `Set-Location -LiteralPath '${dir.replace(/'/g, "''")}'` };
  }

  // cmd.exe: wrap the path in double quotes (cd /d "..."). Inside double quotes, command
  // metacharacters (& | < > ^ ; ( ) $ `) are literal, so paths like "C:\Program Files (x86)\App"
  // are safe. The characters that remain dangerous inside quotes are: % (environment expansion),
  // ! (delayed expansion), a literal double quote (breaks out of the quoting), and CR/LF (would
  // terminate the command line). Reject only those.
  if (name === 'cmd' || name === 'cmd.exe') {
    if (/["%!\r\n]/.test(dir)) {
      return { error: 'Directory path contains characters unsupported by cmd.exe' };
    }
    return { command: `cd /d "${dir}"` };
  }

  // POSIX shells (bash, zsh, sh, dash, ksh, fish, ...): single-quoted strings are literal; an
  // embedded quote is closed, escaped, and reopened ('\'').
  return { command: `cd '${dir.replace(/'/g, "'\\''")}'` };
}

module.exports = { getDefaultShell, listShells, resolveShell, readGitBashCwd, buildCdCommand };
