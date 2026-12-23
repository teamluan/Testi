# Team Luan – Discord Bot

Ein Discord.js-Bot mit einem interaktiven **/embed**-Builder.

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
- Node.js 20 oder neuer.
- Eine Discord-Anwendung und ein Bot.

## Einrichtung
1. Repository auf deinen Host (z. B. KataBump) laden.
2. `npm install` ausführen.
3. Folgende Environment Variables beim Hoster setzen:

| Variable | Wert |
|---|---|
| `DISCORD_TOKEN` | Token deines Bots |
| `CLIENT_ID` | Application ID deiner Discord-Anwendung |
| `GUILD_ID` | Optional: Server-ID für sofortige Registrierung |

**Wichtig:** Den Bot-Token niemals in GitHub hochladen oder im Chat teilen. Nutze ausschließlich geschützte Environment Variables.

## Slash-Command registrieren
Einmalig ausführen:
```bash
npm run commands
```
Mit gesetzter `GUILD_ID` wird der Command nur auf diesem Server registriert. Ohne `GUILD_ID` erfolgt die globale Registrierung; die Anzeige kann etwas dauern.

## Bot starten
```bash
npm start
```

## Discord-Berechtigungen
Beim Einladen die Scopes `bot` und `applications.commands` auswählen. Der Bot benötigt mindestens **Kanäle ansehen**, **Nachrichten senden** und **Links einbetten**. Der Nutzer benötigt **Nachrichten verwalten**. Der Bot muss außerdem im ausgewählten Zielkanal schreiben dürfen.

## KataBump
- Startdatei: `index.js`
- Startbefehl: `npm start`
- Node.js-Version: 20 oder neuer
