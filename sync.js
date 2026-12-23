require("dotenv").config();

const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs");
const path = require("node:path");

const execFileAsync = promisify(execFile);
const ROOT = __dirname;
const REPO_URL = process.env.SYNC_REPO_URL || "https://github.com/teamluan/Testi.git";
const BRANCH = process.env.SYNC_BRANCH || "main";
const INTERVAL_MS = Math.max(30_000, Number(process.env.SYNC_INTERVAL_MS) || 60_000);
const BOT_FILE = path.join(ROOT, "index.js");

let botProcess = null;
let checking = false;
let stopping = false;
let restarting = false;
let restartTimer = null;

async function git(args) {
  const { stdout } = await execFileAsync("git", args, {
    cwd: ROOT,
    maxBuffer: 10 * 1024 * 1024,
    timeout: 120_000,
  });
  return stdout.trim();
}

async function ensureRepository() {
  try {
    await git(["rev-parse", "--is-inside-work-tree"]);
  } catch {
    console.log("[SYNC] Git-Repository wird eingerichtet …");
    await git(["init"]);
  }

  try {
    await git(["remote", "get-url", "origin"]);
    await git(["remote", "set-url", "origin", REPO_URL]);
  } catch {
    await git(["remote", "add", "origin", REPO_URL]);
  }

  console.log(`[SYNC] Verbinde mit ${REPO_URL} (Branch: ${BRANCH})`);
  await git(["fetch", "--depth=1", "origin", BRANCH]);

  // Das Repository ist die Quelle der Wahrheit. .env und node_modules
  // bleiben erhalten, da sie nicht versioniert werden.
  await git(["checkout", "-B", BRANCH, `origin/${BRANCH}`]);
  await git(["reset", "--hard", `origin/${BRANCH}`]);
}

function stopBot() {
  return new Promise(resolve => {
    if (!botProcess) return resolve();
    const current = botProcess;
    botProcess = null;
    const forceTimer = setTimeout(() => {
      if (current.exitCode === null && current.signalCode === null) current.kill("SIGKILL");
    }, 10_000);
    forceTimer.unref?.();
    current.once("exit", () => {
      clearTimeout(forceTimer);
      resolve();
    });
    current.kill("SIGTERM");
  });
}

function startBot() {
  if (stopping) return;
  if (!process.env.DISCORD_TOKEN || !process.env.DISCORD_TOKEN.trim()) {
    console.error("[CONFIG] DISCORD_TOKEN fehlt. Trage den Bot-Token in KataBump unter Startup/Environment Variables ein und starte den Server danach neu.");
    console.error("[CONFIG] Der Sync-Manager bleibt aktiv; der Discord-Bot wird erst mit gesetztem Token gestartet.");
    return;
  }
  if (!fs.existsSync(BOT_FILE)) {
    console.error("[SYNC] index.js wurde nicht gefunden. Bot wird nicht gestartet.");
    return;
  }

  console.log("[SYNC] Starte Discord-Bot …");
  const child = spawn(process.execPath, [BOT_FILE], {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit",
  });
  botProcess = child;

  child.on("error", error => {
    console.error("[SYNC] Bot-Prozess konnte nicht gestartet werden:", error);
  });

  child.on("exit", (code, signal) => {
    if (botProcess === child) botProcess = null;
    if (stopping || restarting) return;
    console.error(`[SYNC] Bot-Prozess beendet (Code: ${code}, Signal: ${signal || "keins"}).`);
    console.log("[SYNC] Neuer Startversuch in 5 Sekunden …");
    clearTimeout(restartTimer);
    restartTimer = setTimeout(startBot, 5_000);
    restartTimer.unref?.();
  });
}

async function installDependencies() {
  if (!fs.existsSync(path.join(ROOT, "package.json"))) {
    throw new Error("package.json fehlt im Projektverzeichnis.");
  }
  console.log("[SYNC] Installiere/aktualisiere Node.js-Abhängigkeiten …");
  await execFileAsync("npm", ["install", "--omit=dev"], {
    cwd: ROOT,
    maxBuffer: 10 * 1024 * 1024,
    timeout: 180_000,
  });
}

async function checkForUpdates(initial = false) {
  if (checking || stopping) return;
  checking = true;

  try {
    await git(["fetch", "--depth=1", "origin", BRANCH]);
    const localCommit = await git(["rev-parse", "HEAD"]);
    const remoteCommit = await git(["rev-parse", `origin/${BRANCH}`]);

    if (localCommit === remoteCommit && !initial) {
      console.log("[SYNC] Kein neuer Commit – alles aktuell.");
      return;
    }

    let changedFiles = [];
    if (localCommit !== remoteCommit) {
      changedFiles = (await git(["diff", "--name-only", localCommit, remoteCommit]))
        .split("\n").filter(Boolean);
    }

    const dependenciesChanged = initial ||
      changedFiles.some(file => file === "package.json" || file === "package-lock.json");

    console.log(initial
      ? "[SYNC] Ersteinrichtung abgeschlossen. Dateien werden vorbereitet …"
      : `[SYNC] Neuer Commit erkannt: ${remoteCommit.slice(0, 7)}`);
    if (changedFiles.length) {
      console.log("[SYNC] Geänderte Dateien:", changedFiles.join(", "));
    }

    restarting = true;
    await stopBot();
    await git(["reset", "--hard", `origin/${BRANCH}`]);

    if (dependenciesChanged) await installDependencies();

    restarting = false;
    startBot();
    console.log("[SYNC] Synchronisierung abgeschlossen.");
  } catch (error) {
    restarting = false;
    console.error("[SYNC] Synchronisierung fehlgeschlagen:", error.stderr || error.message || error);
    if (!botProcess && !stopping) startBot();
  } finally {
    checking = false;
  }
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[SYNC] ${signal} erhalten. Bot wird beendet …`);
  clearTimeout(restartTimer);
  await stopBot();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

(async () => {
  try {
    await ensureRepository();
    await checkForUpdates(true);
    setInterval(() => checkForUpdates(false), INTERVAL_MS);
    console.log(`[SYNC] Auto-Sync aktiv – Prüfung alle ${Math.round(INTERVAL_MS / 1000)} Sekunden.`);
  } catch (error) {
    console.error("[SYNC] Start fehlgeschlagen:", error.stderr || error.message || error);
    process.exit(1);
  }
})();
