require("dotenv").config();
const {
  Client, GatewayIntentBits, Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  PermissionFlagsBits,
} = require("discord.js");

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error("FEHLER: DISCORD_TOKEN fehlt. Bitte in KataBump unter Environment Variables setzen.");
  process.exit(1);
}
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const sessions = new Map();
const SESSION_TTL = 15 * 60 * 1000;
const COLORS = {
  standard: null, rot: 0xE74C3C, orange: 0xE67E22, gelb: 0xF1C40F,
  gruen: 0x2ECC71, blau: 0x3498DB, lila: 0x9B59B6, schwarz: 0x23272A, weiss: 0xFFFFFF,
};

function isValidHttpUrl(value) {
  if (!value) return true;
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:"; }
  catch { return false; }
}
function makeEmbed(data) {
  const embed = new EmbedBuilder();
  if (data.title) embed.setTitle(data.title.slice(0, 256));
  if (data.description) embed.setDescription(data.description.slice(0, 4096));
  if (data.color !== null) embed.setColor(data.color);
  if (data.image) embed.setImage(data.image);
  if (data.thumbnail) embed.setThumbnail(data.thumbnail);
  if (data.footer) embed.setFooter({ text: data.footer.slice(0, 2048) });
  return embed;
}
function hasEmbedContent(data) {
  return Boolean(data.title || data.description || data.image || data.thumbnail || data.footer);
}
function makePreview(data) {
  const payload = {};
  if (data.plainText) payload.content = data.plainText.slice(0, 2000);
  if (hasEmbedContent(data)) payload.embeds = [makeEmbed(data)];
  return payload;
}
function menuRows(id) {
  const first = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`embed:plain:${id}`).setLabel("Normaler Text").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`embed:content:${id}`).setLabel("Titel & Embed-Text").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`embed:color:${id}`).setLabel("Farbe").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`embed:image:${id}`).setLabel("Bild").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`embed:thumbnail:${id}`).setLabel("Thumbnail").setStyle(ButtonStyle.Secondary),
  );
  const second = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`embed:footer:${id}`).setLabel("Footer").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`embed:preview:${id}`).setLabel("Vorschau").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`embed:send:${id}`).setLabel("Embed senden").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`embed:cancel:${id}`).setLabel("Abbrechen").setStyle(ButtonStyle.Danger),
  );
  return [first, second];
}
function panelText(data) {
  return [
    "**Embed-Builder**",
    "Stelle deine Nachricht über die Buttons zusammen. Die Vorschau zeigt dir, wie sie später aussieht.",
    "",
    `Normaler Text: ${data.plainText ? "✅ gesetzt" : "—"}`,
    `Titel: ${data.title || "—"}`,
    `Embed-Text: ${data.description ? "✅ gesetzt" : "—"}`,
    `Farbe: ${data.color === null ? "Standard" : "ausgewählt"}`,
    `Bild: ${data.image ? "✅ gesetzt" : "—"}`,
    `Thumbnail: ${data.thumbnail ? "✅ gesetzt" : "—"}`,
    `Footer: ${data.footer || "—"}`,
    "",
    "Bild- und Thumbnail-Felder benötigen eine direkte HTTP(S)-Bildadresse.",
  ].join("\n");
}
function makeModal(id, type) {
  if (type === "content") {
    const modal = new ModalBuilder().setCustomId(`embedmodal:content:${id}`).setTitle("Titel und Embed-Text");
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("title").setLabel("Titel (optional)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(256)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("description").setLabel("Embed-Text").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(4000)),
    );
    return modal;
  }
  const configs = {
    plain: ["Normaler Text", "Text außerhalb des Embeds", "Dein normaler Nachrichtentext …", TextInputStyle.Paragraph, 2000],
    image: ["Embed-Bild", "Bild-URL", "https://example.com/bild.png", TextInputStyle.Short, 500],
    thumbnail: ["Thumbnail", "Thumbnail-URL", "https://example.com/logo.png", TextInputStyle.Short, 500],
    footer: ["Footer", "Footer-Text", "Zum Beispiel: Team Luan", TextInputStyle.Short, 2048],
  };
  const [title, label, placeholder, style, max] = configs[type];
  const modal = new ModalBuilder().setCustomId(`embedmodal:${type}:${id}`).setTitle(title);
  modal.addComponents(new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId("value").setLabel(label).setPlaceholder(placeholder).setStyle(style).setRequired(false).setMaxLength(max)
  ));
  return modal;
}

client.once(Events.ClientReady, readyClient => console.log(`✅ Eingeloggt als ${readyClient.user.tag}`));
client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === "embed") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        return interaction.reply({ content: "❌ Du benötigst **Nachrichten verwalten**, um den Embed-Builder zu verwenden.", ephemeral: true });
      }
      const target = interaction.options.getChannel("kanal") || interaction.channel;
      if (!target?.isTextBased() || !target.isSendable()) {
        return interaction.reply({ content: "❌ In diesen Kanal kann ich keine Nachricht senden.", ephemeral: true });
      }
      const id = `${interaction.user.id}-${Date.now()}`;
      const data = { userId: interaction.user.id, channelId: target.id, plainText: "", title: "", description: "", color: null, image: "", thumbnail: "", footer: "" };
      sessions.set(id, data);
      const timeout = setTimeout(() => sessions.delete(id), SESSION_TTL);
      timeout.unref?.();
      return interaction.reply({ content: `${panelText(data)}\n\n**Zielkanal:** <#${target.id}>`, components: menuRows(id), ephemeral: true });
    }

    if (interaction.isButton()) {
      const [, action, id] = interaction.customId.split(":");
      const data = sessions.get(id);
      if (!data || data.userId !== interaction.user.id) {
        return interaction.reply({ content: "Diese Embed-Sitzung ist abgelaufen oder gehört jemand anderem. Starte mit /embed eine neue.", ephemeral: true });
      }
      if (action === "cancel") {
        sessions.delete(id);
        return interaction.update({ content: "Embed-Erstellung abgebrochen.", components: [] });
      }
      if (action === "preview") return interaction.reply({ ...makePreview(data), ephemeral: true });
      if (action === "send") {
        if (!data.plainText && !hasEmbedContent(data)) {
          return interaction.reply({ content: "Bitte füge zuerst einen normalen Nachrichtentext oder einen Embed-Inhalt hinzu.", ephemeral: true });
        }
        const channel = await client.channels.fetch(data.channelId);
        if (!channel?.isTextBased() || !channel.isSendable()) {
          return interaction.reply({ content: "Der Zielkanal ist nicht verfügbar oder ich kann dort nicht schreiben.", ephemeral: true });
        }
        await channel.send(makePreview(data));
        sessions.delete(id);
        return interaction.update({ content: `✅ Dein Embed wurde in <#${data.channelId}> gesendet.`, components: [] });
      }
      if (action === "color") {
        const select = new StringSelectMenuBuilder().setCustomId(`embedcolor:${id}`).setPlaceholder("Wähle eine Embed-Farbe").addOptions(
          { label: "Standard", value: "standard" }, { label: "Rot", value: "rot" },
          { label: "Orange", value: "orange" }, { label: "Gelb", value: "gelb" },
          { label: "Grün", value: "gruen" }, { label: "Blau", value: "blau" },
          { label: "Lila", value: "lila" }, { label: "Schwarz", value: "schwarz" },
          { label: "Weiß", value: "weiss" },
        );
        return interaction.reply({ content: "Welche Farbe soll dein Embed haben?", components: [new ActionRowBuilder().addComponents(select)], ephemeral: true });
      }
      if (["plain", "content", "image", "thumbnail", "footer"].includes(action)) return interaction.showModal(makeModal(id, action));
    }

    if (interaction.isStringSelectMenu() && interaction.customId.startsWith("embedcolor:")) {
      const id = interaction.customId.split(":")[1];
      const data = sessions.get(id);
      if (!data || data.userId !== interaction.user.id) return interaction.reply({ content: "Diese Embed-Sitzung ist abgelaufen. Starte mit /embed eine neue.", ephemeral: true });
      const selected = interaction.values[0];
      data.color = COLORS[selected];
      sessions.set(id, data);
      return interaction.update({ content: `✅ Farbe gespeichert: **${selected === "standard" ? "Standard" : selected}**`, components: [] });
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("embedmodal:")) {
      const [, type, id] = interaction.customId.split(":");
      const data = sessions.get(id);
      if (!data || data.userId !== interaction.user.id) return interaction.reply({ content: "Diese Embed-Sitzung ist abgelaufen. Starte mit /embed eine neue.", ephemeral: true });
      if (type === "content") {
        data.title = interaction.fields.getTextInputValue("title").trim();
        data.description = interaction.fields.getTextInputValue("description").trim();
      } else {
        const value = interaction.fields.getTextInputValue("value").trim();
        if (["image", "thumbnail"].includes(type) && !isValidHttpUrl(value)) {
          return interaction.reply({ content: "Bitte gib eine gültige HTTP- oder HTTPS-Bildadresse ein.", ephemeral: true });
        }
        data[type === "plain" ? "plainText" : type] = value;
      }
      sessions.set(id, data);
      return interaction.reply({ content: `✅ Gespeichert. Kehre zum Embed-Builder zurück und nutze **Vorschau** oder **Embed senden**.\n\n${panelText(data)}`, ephemeral: true });
    }
  } catch (error) {
    console.error("Fehler bei einer Interaktion:", error);
    const response = { content: "❌ Dabei ist ein Fehler aufgetreten. Bitte versuche es erneut.", ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(response).catch(() => {});
    else await interaction.reply(response).catch(() => {});
  }
});
client.login(token);
