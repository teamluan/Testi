require("dotenv").config();
const { Client, GatewayIntentBits, Events, EmbedBuilder } = require("discord.js");

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error("FEHLER: DISCORD_TOKEN fehlt. Bitte in KataBump unter Environment Variables setzen.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, readyClient => {
  console.log(`✅ Eingeloggt als ${readyClient.user.tag}`);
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

    if (!plainText && !title && !description && !footer) {
      return interaction.reply({
        content: "❌ Bitte gib mindestens **text**, **titel**, **beschreibung** oder **footer** an.",
        ephemeral: true
      });
    }

    if (!target || !target.isTextBased() || !target.isSendable()) {
      return interaction.reply({ content: "❌ In diesen Kanal kann ich keine Nachricht senden.", ephemeral: true });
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
          content: "❌ Ungültige Farbe. Bitte nutze einen Hex-Code wie **#2ECC71**.",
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
      content: `✅ Deine Nachricht wurde in ${target} gesendet.`,
      ephemeral: true
    });
  } catch (error) {
    console.error("Fehler beim /embed-Befehl:", error);
    const message = {
      content: "❌ Das Embed konnte nicht gesendet werden. Prüfe, ob ich im Zielkanal Nachrichten senden und Links einbetten darf.",
      ephemeral: true
    };
    if (interaction.deferred || interaction.replied) await interaction.followUp(message).catch(() => {});
    else await interaction.reply(message).catch(() => {});
  }
});

client.login(token);
