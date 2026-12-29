// Shows one desktop alert for an interruption. Only when "desktopAlert" is true in tracker.json.
//   node alert.mjs <<'EOF'     {"title":"...","text":"..."} on stdin
//   node alert.mjs --test      shows a sample, also when alerts are off
// Run it from the tracker folder, or add --root <folder>. The text comes on stdin, so the shell never reads it as a command.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fail, loadTracker } from './lib.mjs';
const argv = process.argv.slice(2);
const { config } = loadTracker(argv);
const test = argv.includes('--test');
let input = { title: 'Work tracker', text: 'This is a test alert.' };
if (!test) try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) { fail(`Input is not valid JSON: ${e.message}`); }
const { title, text } = input ?? {};
if (typeof title !== 'string' || typeof text !== 'string' || !title || !text) fail('Give a title and a text.');
if (!config.desktopAlert && !test) { console.log('Desktop alerts are off in tracker.json.'); process.exit(0); }
// The text is passed as data (environment or argument), never as part of a command.
const env = { ...process.env, TRACKER_TITLE: title.slice(0, 100), TRACKER_TEXT: text.slice(0, 200) };
const toast = `
$ErrorActionPreference = 'Stop'
[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime]
$a = [Security.SecurityElement]::Escape($env:TRACKER_TITLE); $b = [Security.SecurityElement]::Escape($env:TRACKER_TEXT)
$x = New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$a</text><text>$b</text></binding></visual></toast>")
$id = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show((New-Object Windows.UI.Notifications.ToastNotification $x))`;
const [command, args] = process.platform === 'win32' ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(toast, 'utf16le').toString('base64')]]
  : process.platform === 'darwin' ? ['osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', '--', env.TRACKER_TITLE, env.TRACKER_TEXT]]
    : ['notify-send', ['--', env.TRACKER_TITLE, env.TRACKER_TEXT]];
try { execFileSync(command, args, { env, windowsHide: true, timeout: 20000, stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { fail(`Alert failed: ${(e.stderr?.toString() || e.message).trim().slice(0, 300)}`); }
console.log('Alert sent. The system can still hide it, for example in Do Not Disturb.');
