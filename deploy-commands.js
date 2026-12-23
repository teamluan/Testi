require("dotenv").config();
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require("discord.js");
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;
if (!token || !clientId) {
  console.error("FEHLER: DISCORD_TOKEN und CLIENT_ID müssen gesetzt sein.");
  process.exit(1);
}
const commands = [
  new SlashCommandBuilder()
    .setName("embed")
    .setDescription("Öffnet den interaktiven Embed-Builder")
    .addChannelOption(option => option.setName("kanal").setDescription("Kanal, in dem das Embed gesendet werden soll").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setDMPermission(false)
    .toJSON(),
];
const rest = new REST({ version: "10" }).setToken(token);
(async () => {
  try {
    if (guildId) {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
      console.log("✅ Slash-Commands wurden für den angegebenen Server registriert.");
    } else {
      await rest.put(Routes.applicationCommands(clientId), { body: commands });
      console.log("✅ Globale Slash-Commands wurden registriert. Die Anzeige kann etwas dauern.");
    }
  } catch (error) {
    console.error("❌ Commands konnten nicht registriert werden:", error);
    process.exitCode = 1;
  }
})();
