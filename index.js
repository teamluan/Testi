require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const {
  Client,
  GatewayIntentBits,
  Events,
  EmbedBuilder,
  SlashCommandBuilder,
  REST,
  Routes,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  AuditLogEvent,
  PermissionFlagsBits
} = require("discord.js");

const token = process.env.DISCORD_TOKEN;

if (!token || !token.trim()) {
  console.error("FEHLER: DISCORD_TOKEN fehlt. Lege in KataBump eine Datei namens .env mit DISCORD_TOKEN=... an.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const CONFIG_PATH = path.join(__dirname, "server-config.json");

// Pro Server gespeicherte Einstellungen. Die Datei wird automatisch angelegt.
let serverConfig = {};
try {
  if (fs.existsSync(CONFIG_PATH)) {
    serverConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  }
} catch (error) {
  console.error("server-config.json konnte nicht gelesen werden:", error.message);
  serverConfig = {};
}

function saveConfig() {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(serverConfig, null, 2), "utf8");
}

function getGuildConfig(guildId) {
  if (!serverConfig[guildId]) serverConfig[guildId] = { commandRoles: {} };
  if (!serverConfig[guildId].commandRoles) serverConfig[guildId].commandRoles = {};
  return serverConfig[guildId];
}

function isServerAdmin(interaction) {
  return Boolean(
    interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
    interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  );
}

async function sendLog(guild, embed) {
  if (!guild) return;
  const channelId = getGuildConfig(guild.id).logChannelId;
  if (!channelId) return;
  try {
    const channel = await guild.channels.fetch(channelId);
    if (channel && channel.isTextBased() && channel.isSendable()) {
      await channel.send({ embeds: [embed] });
    }
  } catch (error) {
    console.error("Log-Nachricht konnte nicht gesendet werden:", error.message || error);
  }
}

function logEmbed(title, description, color = 0x5865F2) {
  return new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(description)
    .setTimestamp();
}

async function logCommandResult(interaction, status, message, color) {
  await sendLog(interaction.guild, logEmbed(
    `/${interaction.commandName} – ${status}`,
    `**Person:** ${interaction.user.tag} (${interaction.user.id})\n**Ergebnis:** ${message}`,
    color
  ));
}

function hasCommandAccess(interaction, commandName) {
  if (isServerAdmin(interaction)) return true;
  const allowedRoles = getGuildConfig(interaction.guildId).commandRoles[commandName] || [];
  // Noch keine Rollen festgelegt: Der Befehl bleibt für alle Mitglieder verfügbar.
  if (allowedRoles.length === 0) return true;
  const memberRoles = interaction.member?.roles;
  const memberRoleIds = memberRoles?.cache
    ? [...memberRoles.cache.keys()]
    : (Array.isArray(memberRoles) ? memberRoles : []);
  return memberRoleIds.some(roleId => allowedRoles.includes(roleId));
}

function setupPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle("Bot-Setup")
    .setDescription(
      "Hier kannst du die Einstellungen deines Servers verwalten.\n\n" +
      "**Befehlsrechte:** Lege fest, welche Rollen einen Befehl verwenden dürfen. " +
      "Server-Administratoren behalten immer Zugriff.\n\n" +
      "**Log-Kanal:** Protokolliert Command-Nutzung und erkannte Kicks durch den Bot.\n\n" +
      "**Befehle:** /embed und /dm"
    )
    .setFooter({ text: "Die Einstellungen werden dauerhaft gespeichert." });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("setup:embed_roles")
      .setLabel("/embed – Rollen festlegen")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("setup:reset_embed")
      .setLabel("/embed – Rechte zurücksetzen")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("setup:dm_roles")
      .setLabel("/dm – Rollen festlegen")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("setup:reset_dm")
      .setLabel("/dm – Rechte zurücksetzen")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("setup:set_log_channel")
      .setLabel("Log-Kanal festlegen")
      .setStyle(ButtonStyle.Success)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("setup:remove_log_channel")
      .setLabel("Log-Kanal entfernen")
      .setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row, row2], ephemeral: true };
}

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
    .toJSON(),

  new SlashCommandBuilder()
    .setName("dm")
    .setDescription("Sendet einer Person eine Direktnachricht")
    .addUserOption(option => option.setName("person").setDescription("Empfänger aus dem Server auswählen").setRequired(false))
    .addStringOption(option => option.setName("benutzer_id").setDescription("Alternativ die Discord-Benutzer-ID eingeben").setMaxLength(20).setRequired(false))
    .addStringOption(option => option.setName("titel").setDescription("Titel des Embeds").setMaxLength(256).setRequired(false))
    .addStringOption(option => option.setName("beschreibung").setDescription("Text im Embed").setMaxLength(4000).setRequired(false))
    .addStringOption(option => option.setName("text").setDescription("Normaler Nachrichtentext").setMaxLength(2000).setRequired(false))
    .addStringOption(option => option.setName("farbe").setDescription("Hex-Farbcode, zum Beispiel #2ECC71").setMaxLength(7).setRequired(false))
    .addStringOption(option => option.setName("footer").setDescription("Kleiner Text am unteren Rand").setMaxLength(2048).setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Öffnet die Einstellungen des Bots")
    // Sichtbar in der Befehlsliste; die Berechtigung wird sicher im Handler geprüft.
    .setDefaultMemberPermissions(null)
    .setDMPermission(false)
    .toJSON()
];

const rest = new REST({ version: "10" }).setToken(token);

async function registerGuildCommands(guild, applicationId) {
  try {
    await rest.put(Routes.applicationGuildCommands(applicationId, guild.id), { body: commands });
    console.log(`Slash-Commands für Server "${guild.name}" (${guild.id}) registriert.`);
  } catch (error) {
    console.error(`Slash-Commands für Server ${guild.id} konnten nicht registriert werden:`, error.message || error);
  }
}

client.once(Events.ClientReady, async readyClient => {
  console.log(`Eingeloggt als ${readyClient.user.tag}`);

  try {
    // Alte globale Befehle entfernen; Server-Befehle erscheinen danach direkt.
    await rest.put(Routes.applicationCommands(readyClient.user.id), { body: [] });
    console.log("Alte globale Slash-Commands entfernt.");

    for (const guild of readyClient.guilds.cache.values()) {
      await registerGuildCommands(guild, readyClient.user.id);
    }
  } catch (error) {
    console.error("Slash-Commands konnten nicht vollständig registriert werden:", error.message || error);
  }
});

client.on(Events.GuildCreate, async guild => {
  if (!client.user) return;
  await registerGuildCommands(guild, client.user.id);
});

client.on(Events.Error, error => console.error("Discord-Client-Fehler:", error));
process.on("unhandledRejection", error => console.error("Nicht behandelter Fehler:", error));

// Erkennt Kicks, die tatsächlich vom Bot-Konto ausgeführt wurden.
// Dafür braucht der Bot die Serverberechtigung "Audit-Log einsehen".
client.on(Events.GuildMemberRemove, async member => {
  try {
    const logs = await member.guild.fetchAuditLogs({
      type: AuditLogEvent.MemberKick,
      limit: 5
    });
    const entry = logs.entries.find(item =>
      item.target?.id === member.id &&
      item.executor?.id === client.user.id &&
      Date.now() - item.createdTimestamp < 15000
    );
    if (!entry) return;

    await sendLog(member.guild, logEmbed(
      "Mitglied durch Bot gekickt",
      `**Mitglied:** ${member.user.tag} (${member.id})\n**Ausgeführt durch:** ${entry.executor.tag}\n**Grund:** ${entry.reason || "Kein Grund angegeben"}`,
      0xE74C3C
    ));
  } catch (error) {
    console.error("Kick-Audit-Log konnte nicht geprüft werden:", error.message || error);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand() && ["embed", "dm"].includes(interaction.commandName)) {
      const recipient = interaction.commandName === "dm"
        ? (interaction.options.getUser("person")?.id || interaction.options.getString("benutzer_id") || "Nicht angegeben")
        : null;
      const details = [
        interaction.options.getString("titel") ? `**Titel:** ${interaction.options.getString("titel")}` : null,
        interaction.options.getString("beschreibung") ? `**Beschreibung:** ${interaction.options.getString("beschreibung")}` : null,
        interaction.options.getString("text") ? `**Nachricht:** ${interaction.options.getString("text")}` : null,
        interaction.options.getString("farbe") ? `**Farbe:** ${interaction.options.getString("farbe")}` : null,
        interaction.options.getString("footer") ? `**Footer:** ${interaction.options.getString("footer")}` : null,
        recipient ? `**DM-Empfänger-ID:** ${recipient}` : null
      ].filter(Boolean).join("\n");
      await sendLog(interaction.guild, logEmbed(
        "Command angefragt",
        `**Person:** ${interaction.user.tag} (${interaction.user.id})\n**Command:** /${interaction.commandName}\n**Kanal:** ${interaction.channel ? interaction.channel.toString() : "Unbekannt"}\n**Status:** Wird geprüft\n\n${details || "Keine Nachrichtendaten"}`,
        0xF1C40F
      ));
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "setup") {
      if (!isServerAdmin(interaction)) {
        return interaction.reply({ content: "Du benötigst die Berechtigung „Server verwalten“ oder „Administrator“, um das Bot-Setup zu öffnen.", ephemeral: true });
      }
      return interaction.reply(setupPanel());
    }

    if (interaction.isButton() && interaction.customId.startsWith("setup:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) {
        return interaction.reply({ content: "Nur Server-Administratoren dürfen diese Einstellung ändern.", ephemeral: true });
      }

      if (interaction.customId === "setup:embed_roles" || interaction.customId === "setup:dm_roles") {
        const commandName = interaction.customId === "setup:dm_roles" ? "dm" : "embed";
        const currentRoles = getGuildConfig(interaction.guildId).commandRoles[commandName] || [];
        const menu = new RoleSelectMenuBuilder()
          .setCustomId(`setup:roles:${commandName}`)
          .setPlaceholder(`Rollen auswählen, die /${commandName} nutzen dürfen`)
          .setMinValues(0)
          .setMaxValues(25);

        const row = new ActionRowBuilder().addComponents(menu);
        return interaction.reply({
          content: currentRoles.length
            ? `Wähle die Rollen aus, die **/${commandName}** verwenden dürfen.`
            : `Für **/${commandName}** sind aktuell keine Rollen eingeschränkt. Wähle die erlaubten Rollen aus.`,
          components: [row],
          ephemeral: true
        });
      }

      if (interaction.customId === "setup:reset_embed" || interaction.customId === "setup:reset_dm") {
        const commandName = interaction.customId === "setup:reset_dm" ? "dm" : "embed";
        delete getGuildConfig(interaction.guildId).commandRoles[commandName];
        saveConfig();
        return interaction.reply({
          content: `Die Rechte für **/${commandName}** wurden zurückgesetzt. Der Befehl ist wieder für alle Mitglieder verfügbar. Administratoren haben immer Zugriff.`,
          ephemeral: true
        });
      }

      if (interaction.customId === "setup:set_log_channel") {
        const menu = new ChannelSelectMenuBuilder()
          .setCustomId("setup:log_channel")
          .setPlaceholder("Textkanal für Bot-Logs auswählen")
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1)
          .setMaxValues(1);
        return interaction.reply({
          content: "Wähle den Kanal aus, in den die Bot-Protokolle gesendet werden sollen.",
          components: [new ActionRowBuilder().addComponents(menu)],
          ephemeral: true
        });
      }

      if (interaction.customId === "setup:remove_log_channel") {
        delete getGuildConfig(interaction.guildId).logChannelId;
        saveConfig();
        return interaction.reply({
          content: "Der Log-Kanal wurde entfernt. Es werden keine Logs mehr in Discord gesendet.",
          ephemeral: true
        });
      }
    }

    if (interaction.isChannelSelectMenu() && interaction.customId === "setup:log_channel") {
      if (!interaction.guild || !isServerAdmin(interaction)) {
        return interaction.reply({ content: "Nur Server-Administratoren dürfen den Log-Kanal ändern.", ephemeral: true });
      }
      getGuildConfig(interaction.guildId).logChannelId = interaction.values[0];
      saveConfig();
      const selectedChannel = interaction.guild.channels.cache.get(interaction.values[0]);
      await interaction.update({
        content: `Der Log-Kanal wurde gespeichert: ${selectedChannel || "<#"+interaction.values[0]+">"}\nAb jetzt werden Command-Nutzungen und erkannte Kicks durch den Bot dort protokolliert.`,
        components: []
      });
      await sendLog(interaction.guild, logEmbed("Log-System aktiviert", `Der Log-Kanal wurde von ${interaction.user} eingerichtet.`, 0x2ECC71));
      return;
    }

    if (interaction.isRoleSelectMenu() && interaction.customId.startsWith("setup:roles:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) {
        return interaction.reply({ content: "Nur Server-Administratoren dürfen diese Einstellung ändern.", ephemeral: true });
      }

      const commandName = interaction.customId.split(":")[2];
      if (!["embed", "dm"].includes(commandName)) {
        return interaction.reply({ content: "Unbekannter Befehl.", ephemeral: true });
      }
      getGuildConfig(interaction.guildId).commandRoles[commandName] = interaction.values;
      saveConfig();

      const roleNames = interaction.values.length
        ? interaction.values.map(id => interaction.guild.roles.cache.get(id)?.name || "Unbekannte Rolle").join(", ")
        : "Keine Rollen ausgewählt";

      return interaction.update({
        content: `Die erlaubten Rollen für **/${commandName}** wurden gespeichert.\n**Auswahl:** ${roleNames}\n\nServer-Administratoren behalten immer Zugriff.`,
        components: []
      });
    }

    if (!interaction.isChatInputCommand()) return;


    if (interaction.commandName === "dm") {
      if (!hasCommandAccess(interaction, "dm")) {
        await logCommandResult(interaction, "VERWEIGERT", "Keine Berechtigung für /dm.", 0xE74C3C);
        return interaction.reply({
          content: "Du hast keine Berechtigung, **/dm** zu verwenden. Bitte wende dich an einen Server-Administrator.",
          ephemeral: true
        });
      }

      const selectedUser = interaction.options.getUser("person");
      const userId = interaction.options.getString("benutzer_id");
      if ((!selectedUser && !userId) || (selectedUser && userId)) {
        await logCommandResult(interaction, "VERWEIGERT", "Es muss genau ein Empfänger angegeben werden.", 0xE74C3C);
        return interaction.reply({
          content: "Bitte gib entweder **person** oder **benutzer_id** an – nicht beides.",
          ephemeral: true
        });
      }

      if (userId && !/^\\d{17,20}$/.test(userId)) {
        await logCommandResult(interaction, "VERWEIGERT", "Ungültige Benutzer-ID.", 0xE74C3C);
        return interaction.reply({
          content: "Die Benutzer-ID ist ungültig. Bitte kopiere die numerische Discord-ID.",
          ephemeral: true
        });
      }

      let recipient;
      try {
        recipient = selectedUser || await client.users.fetch(userId);
      } catch {
        await logCommandResult(interaction, "VERWEIGERT", "Die angegebene Benutzer-ID wurde nicht gefunden.", 0xE74C3C);
        return interaction.reply({
          content: "Diese Discord-Benutzer-ID konnte nicht gefunden werden.",
          ephemeral: true
        });
      }

      const title = interaction.options.getString("titel");
      const description = interaction.options.getString("beschreibung");
      const plainText = interaction.options.getString("text");
      const colorInput = interaction.options.getString("farbe");
      const footer = interaction.options.getString("footer");

      if (!plainText && !title && !description && !footer && !colorInput) {
        await logCommandResult(interaction, "VERWEIGERT", "Es wurde kein Nachrichteninhalt angegeben.", 0xE74C3C);
        return interaction.reply({
          content: "Bitte gib mindestens **text**, **titel**, **beschreibung**, **farbe** oder **footer** an.",
          ephemeral: true
        });
      }

      const embed = new EmbedBuilder();
      let hasEmbed = false;
      if (title) { embed.setTitle(title); hasEmbed = true; }
      if (description) { embed.setDescription(description); hasEmbed = true; }
      if (footer) { embed.setFooter({ text: footer }); hasEmbed = true; }

      if (colorInput) {
        const normalized = colorInput.startsWith("#") ? colorInput.slice(1) : colorInput;
        if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
          await logCommandResult(interaction, "VERWEIGERT", "Ungültiger Farbcode.", 0xE74C3C);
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

      try {
        await recipient.send(payload);
      } catch (error) {
        await logCommandResult(interaction, "FEHLGESCHLAGEN", `DM an ${recipient.tag} konnte nicht gesendet werden: ${error.message || "Unbekannter Fehler"}`, 0xE74C3C);
        return interaction.reply({
          content: `Die Direktnachricht an **${recipient.tag}** konnte nicht gesendet werden. Möglicherweise sind DMs deaktiviert oder der Bot wurde blockiert.`,
          ephemeral: true
        });
      }

      await logCommandResult(interaction, "ERFOLGREICH", `DM erfolgreich an ${recipient.tag} (${recipient.id}) gesendet.`, 0x2ECC71);
      return interaction.reply({
        content: `Die Direktnachricht wurde an **${recipient.tag}** gesendet. Der Command und Empfänger wurden im Log-Kanal protokolliert.`,
        ephemeral: true
      });
    }

    if (interaction.commandName === "embed") {
      if (!hasCommandAccess(interaction, "embed")) {
        await logCommandResult(interaction, "VERWEIGERT", "Keine Berechtigung für /embed.", 0xE74C3C);
        return interaction.reply({
          content: "Du hast keine Berechtigung, **/embed** zu verwenden. Bitte wende dich an einen Server-Administrator.",
          ephemeral: true
        });
      }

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
        await logCommandResult(interaction, "VERWEIGERT", "Zielkanal ist nicht beschreibbar.", 0xE74C3C);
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

      try {
        await target.send(payload);
      } catch (error) {
        await logCommandResult(interaction, "FEHLGESCHLAGEN", `Nachricht konnte in ${target} nicht gesendet werden: ${error.message || "Unbekannter Fehler"}`, 0xE74C3C);
        return interaction.reply({ content: "Die Nachricht konnte nicht gesendet werden. Prüfe die Bot-Berechtigungen.", ephemeral: true });
      }
      await logCommandResult(interaction, "ERFOLGREICH", `Nachricht wurde in ${target} gesendet.`, 0x2ECC71);
      return interaction.reply({ content: `Deine Nachricht wurde in ${target} gesendet.`, ephemeral: true });
    }
  } catch (error) {
    console.error("Fehler bei einer Interaktion:", error);
    const message = { content: "Die Aktion ist fehlgeschlagen. Prüfe die Bot- und Kanalberechtigungen.", ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(message).catch(() => {});
    else await interaction.reply(message).catch(() => {});
  }
});

client.login(token).catch(error => {
  console.error("Discord-Login fehlgeschlagen. Prüfe, ob DISCORD_TOKEN korrekt und aktuell ist.");
  console.error(error.message || error);
  process.exit(1);
});
