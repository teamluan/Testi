# Team Luan – Discord Bot

Der Bot stellt aktuell **/embed**, **/dm** und **/setup** bereit.

## /embed
- Normaler Nachrichtentext
- Embed-Titel und Beschreibung
- Hex-Farbe, zum Beispiel #2ECC71
- Footer
- Optionaler Zielkanal
- Die erlaubten Rollen können über /setup festgelegt werden.

## /dm
Sendet einer ausgewählten Person eine Direktnachricht mit denselben Gestaltungsoptionen wie `/embed`:
- Empfänger über `person` (Discord-Auswahl) oder alternativ `benutzer_id` (numerische Discord-ID); genau eine der beiden Angaben verwenden.
- Normaler Nachrichtentext
- Embed-Titel und Beschreibung
- Hex-Farbe und Footer
- Der Log-Kanal protokolliert die Command-Nutzung sowie den Empfänger. Der private Nachrichteninhalt wird aus Datenschutzgründen nicht im Server-Log gespeichert.
- Die erlaubten Rollen für `/dm` können ebenfalls über `/setup` festgelegt werden.

## /setup
Nur Server-Administratoren können den Befehl öffnen.

- **/embed – Rollen festlegen:** Wähle aus, welche Serverrollen /embed verwenden dürfen.
- **/embed – Rechte zurücksetzen:** Entfernt die Rollenbeschränkung.
- **/dm – Rollen festlegen:** Wählt aus, welche Rollen `/dm` verwenden dürfen.
- **/dm – Rechte zurücksetzen:** Entfernt die Rollenbeschränkung für `/dm`.
- **Log-Kanal festlegen:** Wähle einen Textkanal, in den Bot-Protokolle geschickt werden.
- **Log-Kanal entfernen:** Schaltet die Discord-Protokolle wieder aus.
- Protokolliert, wer welchen Slash-Command verwendet hat (auch abgewiesene Command-Versuche).
- Erkennt, wenn dieses Bot-Konto ein Mitglied gekickt hat, und protokolliert Mitglied, Zeitpunkt und ggf. Kick-Grund.
- Server-Administratoren behalten immer Zugriff auf geschützte Setup-Einstellungen.
- Die Einstellungen werden automatisch in `server-config.json` gespeichert und bleiben nach Neustarts erhalten.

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

Du brauchst keine zusätzlichen Variablen wie CLIENT_ID oder GUILD_ID. Der Bot registriert `/embed` und `/setup` automatisch als Server-Befehle auf jedem Server, auf dem er Mitglied ist. Dadurch erscheinen neue Befehle normalerweise direkt in der Discord-Befehlsauswahl. Beim Start entfernt der Bot alte globale Registrierungen, damit keine veralteten Einträge stören. Wenn der Bot einem weiteren Server beitritt, registriert er die Befehle dort automatisch.

## Discord-Berechtigungen
Beim Einladen des Bots müssen die Scopes `bot` und `applications.commands` ausgewählt sein. Im Log-Kanal benötigt der Bot **Kanal ansehen** und **Nachrichten senden**. Für Kick-Protokolle benötigt er zusätzlich **Audit-Log einsehen**.

**Wichtig für Kick-Protokolle:** Im Discord Developer Portal unter *Bot → Privileged Gateway Intents* muss **Server Members Intent** aktiviert sein. Der Bot verwendet dafür zusätzlich den Gateway-Intent `GuildMembers`.

## Sicherheit
- Niemals den echten Token in GitHub oder Chats speichern.
- `.env` und `node_modules` sind durch `.gitignore` ausgeschlossen.
- Wenn ein Token bereits geteilt wurde, im Discord Developer Portal zurücksetzen und nur den neuen Token in die private `.env`-Datei auf KataBump eintragen.
