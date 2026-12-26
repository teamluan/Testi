require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Events,
  EmbedBuilder,
  SlashCommandBuilder,
  REST,
  Routes,
  ChannelType
} = require("discord.js");

const token = process.env.DISCORD_TOKEN;

if (!token || !token.trim()) {
  console.error("FEHLER: DISCORD_TOKEN fehlt. Lege in KataBump eine Datei namens .env mit DISCORD_TOKEN=... an.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const commands = [
  new SlashCommandBuilder()
    .setName("embed")
    .setDescription("Sendet eine Nachricht oder ein Embed")
    .addStringOption(option => option.setName("titel").setDescription("Titel des Embeds").setMaxLength(256).setRequired(false))
    .addStringOption(option => option.setName("beschreibung").setDescription("Text im Embed").setMaxLength(4000).setRequired(false))
    .addStringOption(option => option.setName("text").setDescription("Normaler Nachrichtentext").setMaxLength(2000).setRequired(false))
    .addStringOption(option => option.setName("farbe").setDescription("Hex-Farbcode, zum Beispiel #2ECC71").setMaxLength(7).setRequired(false))
    .addStringOption(option => option.setName("footer").setDescription("Kleiner Text am unteren Rand").setMaxLength(2048).setRequired(false))
    .addChannelOption(option => option.setName("kanal").setDescription("Zielkanal (optional)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .setDMPermission(false)
    .toJSON()
];

client.once(Events.ClientReady, async readyClient => {
  console.log(`Eingeloggt als ${readyClient.user.tag}`);

  try {
    const rest = new REST({ version: "10" }).setToken(token);
    await rest.put(Routes.applicationCommands(readyClient.user.id), { body: commands });
    console.log("/embed wurde global registriert. Die Anzeige in Discord kann etwas dauern.");
  } catch (error) {
    console.error("/embed konnte nicht registriert werden:", error.message || error);
  }
});

client.on(Events.Error, error => console.error("Discord-Client-Fehler:", error));
process.on("unhandledRejection", error => console.error("Nicht behandelter Fehler:", error));

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "embed") return;

  try {
    const title = interaction.options.getString("titel");
    const description = interaction.options.getString("beschreibung");
    const plainText = interaction.options.getString("text");
    const colorInput = interaction.options.getString("farbe");
    const footer = interaction.options.getString("footer");
    const target = interaction.options.getChannel("kanal") || interaction.channel;

    if (!plainText && !title && !description && !footer && !colorInput) {
      return interaction.reply({
        content: "Bitte gib mindestens **text**, **titel**, **beschreibung**, **farbe** oder **footer** an.",
        ephemeral: true
      });
    }

    if (!target || !target.isTextBased() || !target.isSendable()) {
      return interaction.reply({ content: "In diesen Kanal kann ich keine Nachricht senden.", ephemeral: true });
    }

    const embed = new EmbedBuilder();
    let hasEmbed = false;

    if (title) { embed.setTitle(title); hasEmbed = true; }
    if (description) { embed.setDescription(description); hasEmbed = true; }
    if (footer) { embed.setFooter({ text: footer }); hasEmbed = true; }

    if (colorInput) {
      const normalized = colorInput.startsWith("#") ? colorInput.slice(1) : colorInput;
      if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
        return interaction.reply({
          content: "Ungültige Farbe. Bitte nutze einen Hex-Code wie **#2ECC71**.",
          ephemeral: true
        });
      }
      embed.setColor(parseInt(normalized, 16));
      hasEmbed = true;
    }

    const payload = {};
    if (plainText) payload.content = plainText;
    if (hasEmbed) payload.embeds = [embed];

    await target.send(payload);
    return interaction.reply({
      content: `Deine Nachricht wurde in ${target} gesendet.`,
      ephemeral: true
    });
  } catch (error) {
    console.error("Fehler beim /embed-Befehl:", error);
    const message = {
      content: "Das Embed konnte nicht gesendet werden. Prüfe die Kanalberechtigungen des Bots.",
      ephemeral: true
    };
    if (interaction.deferred || interaction.replied) await interaction.followUp(message).catch(() => {});
    else await interaction.reply(message).catch(() => {});
  }
});

client.login(token).catch(error => {
  console.error("Discord-Login fehlgeschlagen. Prüfe, ob DISCORD_TOKEN korrekt und aktuell ist.");
  console.error(error.message || error);
  process.exit(1);
});
