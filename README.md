# Team Luan – Discord Bot

Der Bot stellt aktuell den Slash-Command **/embed** bereit.

## /embed
- Normaler Nachrichtentext
- Embed-Titel und Beschreibung
- Hex-Farbe, zum Beispiel #2ECC71
- Footer
- Optionaler Zielkanal
- Der Befehl wird beim Bot-Start automatisch global registriert.

## KataBump einrichten
1. Node.js 20 oder neuer verwenden.
2. Als Startbefehl `npm start` eintragen.
3. Im Dateimanager eine Datei namens **.env** erstellen (nicht nur .env.example).
4. In die Datei ausschließlich diese Zeile eintragen und den Platzhalter durch deinen neuen Bot-Token ersetzen:

```env
DISCORD_TOKEN=DEIN_NEUER_BOT_TOKEN
```

5. Pakete installieren: `npm install`.
6. Bot starten: `npm start`.

Du brauchst keine zusätzlichen Variablen wie CLIENT_ID oder GUILD_ID. Der Bot verwendet seine eigene Anwendungs-ID und registriert /embed global. Globale Discord-Slash-Commands können etwas Zeit benötigen, bis sie überall angezeigt werden.

## Berechtigungen
Beim Einladen des Bots müssen die Scopes `bot` und `applications.commands` ausgewählt sein. Im Zielkanal benötigt der Bot **Kanal ansehen**, **Nachrichten senden** und **Links einbetten**.

## Sicherheit
- Niemals den echten Token in GitHub oder Chats speichern.
- `.env` und `node_modules` sind durch `.gitignore` ausgeschlossen.
- Wenn ein Token bereits geteilt wurde, im Discord Developer Portal zurücksetzen und nur den neuen Token in die private `.env`-Datei auf KataBump eintragen.
