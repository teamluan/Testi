require("dotenv").config();
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require("discord.js");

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
    .setDescription("Öffnet den interaktiven Embed-Builder")
    .addChannelOption(option =>
      option
        .setName("kanal")
        .setDescription("Kanal, in dem das Embed gesendet werden soll")
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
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
