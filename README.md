# Team Luan – Discord Bot

Der Bot stellt aktuell **/embed** und **/setup** bereit.

## /embed
- Normaler Nachrichtentext
- Embed-Titel und Beschreibung
- Hex-Farbe, zum Beispiel #2ECC71
- Footer
- Optionaler Zielkanal
- Die erlaubten Rollen können über /setup festgelegt werden.

## /setup
Nur Server-Administratoren können den Befehl öffnen.

- **/embed – Rollen festlegen:** Wähle aus, welche Serverrollen /embed verwenden dürfen.
- **/embed – Rechte zurücksetzen:** Entfernt die Rollenbeschränkung. Danach kann /embed wieder jedes Mitglied verwenden.
- Server-Administratoren behalten immer Zugriff.
- Die Einstellungen werden automatisch in `server-config.json` gespeichert und bleiben nach Neustarts erhalten.
- Neue Befehle können später in dasselbe Rechte-System aufgenommen werden.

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

Du brauchst keine zusätzlichen Variablen wie CLIENT_ID oder GUILD_ID. Der Bot verwendet seine eigene Anwendungs-ID und registriert die Slash-Commands global. Globale Discord-Slash-Commands können etwas Zeit benötigen, bis sie überall angezeigt werden.

## Berechtigungen
Beim Einladen des Bots müssen die Scopes `bot` und `applications.commands` ausgewählt sein. Im Zielkanal benötigt der Bot **Kanal ansehen**, **Nachrichten senden** und **Links einbetten**.

## Sicherheit
- Niemals den echten Token in GitHub oder Chats speichern.
- `.env` und `node_modules` sind durch `.gitignore` ausgeschlossen.
- Wenn ein Token bereits geteilt wurde, im Discord Developer Portal zurücksetzen und nur den neuen Token in die private `.env`-Datei auf KataBump eintragen.
