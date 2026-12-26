require("dotenv").config();
const { REST, Routes, SlashCommandBuilder, ChannelType } = require("discord.js");

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;

if (!token || !clientId || !guildId) {
  console.error("FEHLER: Bitte DISCORD_TOKEN, CLIENT_ID und GUILD_ID in KataBump unter Environment Variables setzen.");
  process.exit(1);
}

const commands = [
  new SlashCommandBuilder()
    .setName("embed")
    .setDescription("Sendet ein Embed direkt mit den angegebenen Textfeldern")
    .addStringOption(option => option.setName("titel").setDescription("Titel des Embeds").setMaxLength(256).setRequired(false))
    .addStringOption(option => option.setName("beschreibung").setDescription("Text im Embed").setMaxLength(4000).setRequired(false))
    .addStringOption(option => option.setName("text").setDescription("Normaler Nachrichtentext oberhalb des Embeds").setMaxLength(2000).setRequired(false))
    .addStringOption(option => option.setName("farbe").setDescription("Hex-Farbcode, zum Beispiel #2ECC71").setMaxLength(7).setRequired(false))
    .addStringOption(option => option.setName("footer").setDescription("Kleiner Text am unteren Rand").setMaxLength(2048).setRequired(false))
    .addChannelOption(option => option.setName("kanal").setDescription("Zielkanal (optional)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .setDMPermission(false)
    .toJSON(),
];

const rest = new REST({ version: "10" }).setToken(token);

(async () => {
  try {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
    console.log("✅ /embed wurde erfolgreich für deinen Discord-Server registriert.");
  } catch (error) {
    console.error("❌ /embed konnte nicht registriert werden:", error.message || error);
    process.exitCode = 1;
  }
})();
