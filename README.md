# Team Luan – Discord Bot

Ein Discord.js-Bot mit interaktivem **/embed**-Builder.

## Funktionen
- `/embed` öffnet ein privates Builder-Menü.
- Optionaler Zielkanal.
- Normaler Nachrichtentext außerhalb des Embeds.
- Embed-Titel und Beschreibung.
- Farbauswahl: Standard, Rot, Orange, Gelb, Grün, Blau, Lila, Schwarz oder Weiß.
- Bild und Thumbnail über eine HTTP(S)-Bildadresse.
- Footer-Text, private Vorschau und anschließendes Senden.
- Zugriff für Mitglieder mit **Nachrichten verwalten**.

## Voraussetzungen
- KataBump-Server mit Node.js 20 oder neuer.
- Eine Discord-Anwendung und ein Bot.

## Einrichtung auf KataBump

1. Lade das Repository in den Projektordner deines KataBump-Servers oder klone es dort.
2. Stelle im KataBump-Tab **Startup** den Startbefehl auf **`npm start`** (alternativ `node index.js`).
3. Lege in KataBump unter **Environment Variables** diese Variablen an:

| Variable | Wert |
|---|---|
| `DISCORD_TOKEN` | Token deines Bots |
| `CLIENT_ID` | Application ID deiner Discord-Anwendung (für Slash-Command-Registrierung) |
| `GUILD_ID` | Optional: Server-ID für sofortige Slash-Command-Registrierung |

4. Starte den Server. Der Bot wird direkt über `index.js` gestartet. Es gibt keinen GitHub-Sync-Manager mehr.

**Falls du das Repository noch nicht geklont hast:** In einem leeren Projektordner kannst du in der KataBump-Konsole ausführen:
```bash
git clone https://github.com/teamluan/Testi.git .
npm install
```

## Slash-Command registrieren
Einmalig in der Konsole ausführen:
```bash
npm run commands
```
Mit gesetzter `GUILD_ID` wird der Command nur auf diesem Server registriert. Ohne `GUILD_ID` erfolgt die globale Registrierung; die Anzeige kann etwas dauern.

## Sicherheit
- Den Bot-Token niemals in GitHub hochladen oder im Chat teilen. Nutze KataBump-Environment-Variablen.
- `.env` und `node_modules` sind in `.gitignore` eingetragen.
- Änderungen an GitHub werden nicht mehr automatisch auf KataBump übertragen. Nach Änderungen musst du die Dateien selbst aktualisieren bzw. das Repository neu laden.

## Discord-Berechtigungen
Beim Einladen die Scopes `bot` und `applications.commands` auswählen. Der Bot benötigt mindestens **Kanäle ansehen**, **Nachrichten senden** und **Links einbetten**. Der Nutzer benötigt **Nachrichten verwalten**. Der Bot muss außerdem im ausgewählten Zielkanal schreiben dürfen.
