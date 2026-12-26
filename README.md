# Team Luan – Discord Bot

Der Bot enthält aktuell ausschließlich den Slash-Command **/embed**.

## /embed
- Öffnet einen privaten Embed-Builder.
- Optionaler Zielkanal.
- Normaler Nachrichtentext außerhalb des Embeds.
- Embed-Titel und Beschreibung.
- Farben: Standard, Rot, Orange, Gelb, Grün, Blau, Lila, Schwarz und Weiß.
- Bild, Thumbnail und Footer.
- Private Vorschau und anschließendes Senden.
- Benutzung für Mitglieder mit **Nachrichten verwalten**.

## KataBump einrichten
1. Verwende Node.js 20 oder neuer.
2. Stelle unter **Startup** den Startbefehl auf `npm start`.
3. Trage unter **Environment Variables** diese drei Werte ein:

| Variable | Woher? |
|---|---|
| `DISCORD_TOKEN` | Bot-Token aus dem Discord Developer Portal |
| `CLIENT_ID` | Application ID deiner Discord-Anwendung |
| `GUILD_ID` | Server-ID deines Discord-Servers |

4. Installiere die Pakete mit `npm install`.
5. Registriere den Slash-Command einmalig mit `npm run commands`.
6. Starte den Bot mit `npm start`.

**Wichtig:** `npm start` startet nur den Bot. `npm run commands` registriert **/embed** auf dem Server. Beide Schritte sind nötig. Die Registrierung erfolgt als Server-Command, damit /embed normalerweise direkt verfügbar ist.

## Discord-Berechtigungen
Beim Einladen des Bots müssen die Scopes `bot` und `applications.commands` ausgewählt sein. Der Bot benötigt im Zielkanal **Kanal ansehen**, **Nachrichten senden** und **Links einbetten**. Der ausführende Nutzer benötigt **Nachrichten verwalten**.

## Sicherheit
- Den Bot-Token niemals in GitHub hochladen oder im Chat teilen. Nutze ausschließlich KataBump-Environment-Variablen.
- Falls ein Token versehentlich geteilt wurde, widerrufe ihn im Discord Developer Portal und erstelle einen neuen.
- `.env` und `node_modules` sind in `.gitignore` eingetragen.
- GitHub-Änderungen werden nicht automatisch nach KataBump übertragen. Aktualisiere dort die Dateien bzw. lade das Repository neu.
