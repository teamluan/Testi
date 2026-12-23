# Team Luan – Discord Bot

Ein Discord.js-Bot mit interaktivem **/embed**-Builder und automatischer GitHub-Synchronisierung für KataBump.

## Funktionen
- `/embed` öffnet ein privates Builder-Menü.
- Optionaler Zielkanal.
- Normaler Nachrichtentext außerhalb des Embeds.
- Embed-Titel und Beschreibung.
- Farbauswahl: Standard, Rot, Orange, Gelb, Grün, Blau, Lila, Schwarz oder Weiß.
- Bild und Thumbnail über eine HTTP(S)-Bildadresse.
- Footer-Text, private Vorschau und anschließendes Senden.
- Zugriff für Mitglieder mit **Nachrichten verwalten**.
- GitHub-Auto-Sync: prüft standardmäßig jede Minute auf neue Commits.
- Übernimmt hinzugefügte, geänderte und gelöschte Dateien.
- Startet den Discord-Bot nach einem Update neu.
- Installiert Node.js-Abhängigkeiten erneut, wenn `package.json` oder `package-lock.json` geändert wurde.

## Voraussetzungen
- KataBump-Server mit Node.js 20 oder neuer.
- Git ist auf dem Host verfügbar (KataBump dokumentiert Git-Klonen über die Serverkonsole).
- Eine Discord-Anwendung und ein Bot.

## Einrichtung auf KataBump

**Wichtig:** Das GitHub-Repository ist die Quelle der Wahrheit. Beim ersten Start richtet `sync.js` das Git-Repository im Projektordner ein und setzt die Dateien auf den Stand des Branches. Sichere vorher Dateien, die nicht im GitHub-Repository liegen und die du behalten möchtest.

1. Lade das Repository in den Projektordner deines KataBump-Servers oder klone es dort.
2. Stelle im KataBump-Tab **Startup** den Startbefehl auf **`npm start`** (alternativ `node sync.js`). **Nicht `node index.js` verwenden**, da dadurch der GitHub-Sync-Manager umgangen wird.
3. Setze die Node.js-Version auf 20 oder neuer.
4. Lege die folgenden Environment Variables in KataBump an:

| Variable | Wert |
|---|---|
| `DISCORD_TOKEN` | Token deines Bots |
| `CLIENT_ID` | Application ID deiner Discord-Anwendung |
| `GUILD_ID` | Optional: Server-ID für sofortige Slash-Command-Registrierung |
| `SYNC_REPO_URL` | Optional; Standard: `https://github.com/teamluan/Testi.git` |
| `SYNC_BRANCH` | Optional; Standard: `main` |
| `SYNC_INTERVAL_MS` | Optional; Standard: `60000` (eine Minute) |

5. Starte den Server. `sync.js` lädt den aktuellen Stand, installiert bei Bedarf Abhängigkeiten und startet danach `index.js`.

**Falls du das Repository noch nicht geklont hast:** In einem leeren Projektordner kannst du in der KataBump-Konsole ausführen:
```bash
git clone https://github.com/teamluan/Testi.git .
```
Danach in Startup als Startdatei `sync.js` auswählen.

## Slash-Command registrieren
Einmalig in der Konsole ausführen:
```bash
npm run commands
```
Mit gesetzter `GUILD_ID` wird der Command nur auf diesem Server registriert. Ohne `GUILD_ID` erfolgt die globale Registrierung; die Anzeige kann etwas dauern.

## Wie der Sync arbeitet
- Alle 60 Sekunden wird `git fetch` ausgeführt.
- Gibt es keinen neuen Commit, läuft der Bot unverändert weiter.
- Bei einem neuen Commit wird der Bot kontrolliert beendet, der lokale Projektstand aktualisiert und anschließend neu gestartet.
- Git übernimmt Änderungen und Ergänzungen; durch `git reset --hard` werden auch Dateien entfernt, die im neuen Commit gelöscht wurden.
- `.env` und `node_modules` werden nicht versioniert und bleiben beim Update erhalten.
- Der Bot läuft als Kindprozess des Sync-Managers. Dadurch kann der Manager den Bot nach einem Update neu starten, ohne dass der KataBump-Hauptprozess beendet wird.

## Sicherheit
- Den Bot-Token niemals in GitHub hochladen oder im Chat teilen. Nutze KataBump-Environment-Variablen.
- `.env` und `node_modules` sind in `.gitignore` eingetragen.
- Änderungen direkt im KataBump-Dateimanager werden beim nächsten Sync überschrieben, wenn sie nicht auch in GitHub stehen.

## Discord-Berechtigungen
Beim Einladen die Scopes `bot` und `applications.commands` auswählen. Der Bot benötigt mindestens **Kanäle ansehen**, **Nachrichten senden** und **Links einbetten**. Der Nutzer benötigt **Nachrichten verwalten**. Der Bot muss außerdem im ausgewählten Zielkanal schreiben dürfen.
