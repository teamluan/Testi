// Syntax fix verified: ban template is clean; deploy this exact main-branch file.
require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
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
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ModalBuilder,
  FileUploadBuilder,
  LabelBuilder,
  TextInputBuilder,
  TextInputStyle,
  AuditLogEvent,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const token = process.env.DISCORD_TOKEN;

if (!token || !token.trim()) {
  console.error("FEHLER: DISCORD_TOKEN fehlt. Lege in KataBump eine Datei namens .env mit DISCORD_TOKEN=... an.");
  process.exit(1);
}

// Die Teamliste verwendet Discord-Präsenzen für Online-/Abwesend-/Offline-Status.
// Presence Intent muss zusätzlich im Discord Developer Portal aktiviert sein.
const clientIntents = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildPresences
];
const client = new Client({ intents: clientIntents });
const PRESENCE_INTENT_ENABLED = true;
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

const verificationChallenges = new Map();
const setupRoleDrafts = new Map();
const teamListRoleDrafts = new Map();
const TEAM_LIST_POSITIONS = ["Projektinhaber", "Stv. Projektinhaber", "Projektleitung", "Stv. Projektleitung", "Management", "Stv. Management", "Teamleitung", "Stv. Teamleitung", "Moderationsleitung", "Stv. Moderationsleitung", "Supportleitung", "Stv. Supportleitung", "Fraktionsverwaltung", "Stv. Fraktionsverwaltung", "Eventmanagement", "Stv. Eventmanagement", "Admin", "Senior Moderator", "Moderator", "Junior Moderator", "Senior Supporter", "Supporter", "Test Supporter"];

function getGuildConfig(guildId) {
  if (!serverConfig[guildId]) serverConfig[guildId] = { commandRoles: {} };
  if (!serverConfig[guildId].verification) serverConfig[guildId].verification = { message: "Klicke auf den Button unten, um dich zu verifizieren und deine Serverrolle zu erhalten." };
  if (!serverConfig[guildId].welcomeLeave) serverConfig[guildId].welcomeLeave = { welcome: { message: "Willkommen [User] auf unserem Server!" }, leave: { message: "[User] hat den Server verlassen." } };
  if (!serverConfig[guildId].welcomeLeave.welcome) serverConfig[guildId].welcomeLeave.welcome = { message: "Willkommen [User] auf unserem Server!" };
  if (!serverConfig[guildId].welcomeLeave.leave) serverConfig[guildId].welcomeLeave.leave = { message: "[User] hat den Server verlassen." };
  if (!serverConfig[guildId].rp) serverConfig[guildId].rp = { startText: "Das Roleplay hat begonnen!", stopText: "Das Roleplay ist beendet." };
  if (!serverConfig[guildId].commandRoles) serverConfig[guildId].commandRoles = {};
  if (!serverConfig[guildId].moderationMessages) serverConfig[guildId].moderationMessages = {};
  if (!serverConfig[guildId].teamList) serverConfig[guildId].teamList = { roles: {} };
  if (!serverConfig[guildId].teamList.roles) serverConfig[guildId].teamList.roles = {};
  if (!serverConfig[guildId].teamList.appearance) serverConfig[guildId].teamList.appearance = {};
  // Bestehende Teamrollen aus den alten Positions-Zuordnungen übernehmen.
  if (!Array.isArray(serverConfig[guildId].teamList.roleIds)) {
    const oldRoles = serverConfig[guildId].teamList.roles || {};
    serverConfig[guildId].teamList.roleIds = [...new Set(Object.values(oldRoles).flatMap(value => Array.isArray(value) ? value : (value ? [value] : [])))];
  }
  return serverConfig[guildId];
}

function getVerificationRoleIds(config) {
  const ids = Array.isArray(config.roleIds) ? config.roleIds : (config.roleId ? [config.roleId] : []);
  return [...new Set(ids.filter(Boolean))];
}

function isServerAdmin(interaction) {
  return Boolean(
    interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
    interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  );
}

async function sendLog(guild, embed, category = "general") {
  if (!guild) return;
  const config = getGuildConfig(guild.id);
  const channelId = config.logChannels?.[category] || config.logChannelId;
  if (!channelId) return;
  try {
    const channel = await guild.channels.fetch(channelId);
    if (channel && channel.isTextBased() && channel.isSendable()) {
      await channel.send({ embeds: [embed] });
    }
  } catch (error) {
    console.error(`Log-Nachricht (${category}) konnte nicht gesendet werden:`, error.message || error);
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
  const category = ["kick", "softkick", "ban", "timeout", "untimeout"].includes(interaction.commandName) ? "moderation" : "commands";
  await sendLog(interaction.guild, logEmbed(
    `/${interaction.commandName} – ${status}`,
    `**Person:** ${interaction.user.tag} (${interaction.user.id})\n**Ergebnis:** ${message}`,
    color
  ), category);
}


const DEFAULT_MODERATION_MESSAGES = {
  kick: "Hallo {user}, du wurdest von **{server}** gekickt.\n**Grund:** {grund}\n\nServer-Link: {invite}",
  softkick: "Hallo {user}, du wurdest von **{server}** entfernt.\n**Grund:** {grund}\n\nServer-Link: {invite}",
  ban: "Hallo {user}, du wurdest von **{server}** gebannt.\n**Grund:** {grund}\n**Dauer:** {dauer}",
  timeout: "Hallo {user}, du hast auf **{server}** einen Timeout erhalten.\n**Grund:** {grund}\n**Dauer:** {dauer}\n**Ende:** {ende}",
  timeout_end: "Hallo {user}, dein Timeout auf **{server}** ist {status}.\nDu kannst wieder normal am Server teilnehmen."
};

function moderationTemplate(guild, key) {
  const saved = getGuildConfig(guild.id).moderationMessages[key];
  if (!saved) return DEFAULT_MODERATION_MESSAGES[key];
  // Alte fehlerhafte Ban-Vorlagen bereinigen, falls versehentlich "ban: \"" mitgespeichert wurde.
  if (key === "ban") {
    return saved.trim()
      .replace(/^ban\s*:\s*["']?/, "")
      .replace(/["']\s*$/, "");
  }
  return saved;
}
function fillModerationTemplate(template, values) {
  return template.replace(/\{(user|server|grund|dauer|ende|invite|status)\}/g, (_, key) => String(values[key] ?? "Nicht angegeben"));
}
async function sendModerationDM(user, guild, key, values = {}) {
  const invite = values.invite || getGuildConfig(guild.id).inviteUrl || "Kein Einladungslink hinterlegt";
  const content = fillModerationTemplate(moderationTemplate(guild, key), {
    user: user.username, server: guild.name, grund: "Kein Grund angegeben",
    dauer: key === "ban" ? "Permanent" : "Nicht angegeben", ende: "Nicht angegeben", invite, status: "beendet", ...values
  });
  const titles = {
    kick: "Du wurdest vom Server entfernt",
    softkick: "Du wurdest vom Server entfernt",
    ban: "Du wurdest gebannt",
    timeout: "Du hast einen Timeout erhalten",
    timeout_end: "Dein Timeout ist beendet"
  };
  const colors = { kick: 0xE67E22, softkick: 0xE67E22, ban: 0xE74C3C, timeout: 0xF1C40F, timeout_end: 0x2ECC71 };
  const embed = new EmbedBuilder()
    .setColor(colors[key] || 0x5865F2)
    .setTitle(titles[key] || "Moderationsinformation")
    .setDescription(content.slice(0, 4000))
    .setFooter({ text: guild.name })
    .setTimestamp();
  try {
    await user.send({ embeds: [embed] });
    return true;
  } catch (embedError) {
    console.error(`Embed-DM an ${user.tag} fehlgeschlagen:`, embedError.message || embedError);
    // Fallback: Falls Discord das Embed ablehnt, wird der Inhalt als normale DM versucht.
    try {
      await user.send({ content: content.slice(0, 2000) });
      await sendLog(guild, logEmbed("DM als Text zugestellt", `**Empfänger:** ${user.tag} (${user.id})\n**Hinweis:** Das Embed konnte nicht gesendet werden; die Textnachricht wurde als Ersatz verschickt.`, 0xF1C40F), "moderation");
      return true;
    } catch (textError) {
      console.error(`Text-DM an ${user.tag} ebenfalls fehlgeschlagen:`, textError.message || textError);
      await sendLog(guild, logEmbed("DM nicht zugestellt", `**Empfänger:** ${user.tag} (${user.id})\n**Vorlage:** ${key}\n**Discord-Fehler:** ${textError.message || "Unbekannter Fehler"}\nDMs sind möglicherweise deaktiviert oder der Bot wurde blockiert.`, 0xE67E22), "moderation");
      return false;
    }
  }
}

async function finishTimeoutNotification(guildId, userId, status) {
  const config = getGuildConfig(guildId);
  const pending = config.timeoutNotifications || {};
  const record = pending[userId];
  if (!record) return;
  delete pending[userId];
  config.timeoutNotifications = pending;
  saveConfig();
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  const user = await client.users.fetch(userId).catch(() => null);
  if (!user) return;
  await sendModerationDM(user, guild, "timeout_end", { status });
  await sendLog(guild, logEmbed("Timeout beendet", `**Mitglied:** ${user.tag} (${user.id})\n**Status:** ${status}`, 0x2ECC71), "moderation");
}

async function checkExpiredTimeouts() {
  for (const [guildId, config] of Object.entries(serverConfig)) {
    const pending = config.timeoutNotifications || {};
    for (const [userId, record] of Object.entries(pending)) {
      if (Number(record.endAt) <= Date.now()) {
        await finishTimeoutNotification(guildId, userId, "abgelaufen");
      }
    }
  }
}

async function checkExpiredBans() {
  for (const [guildId, config] of Object.entries(serverConfig)) {
    const pending = config.temporaryBans || {};
    for (const [userId, record] of Object.entries(pending)) {
      if (Number(record.endAt) > Date.now()) continue;
      const guild = client.guilds.cache.get(guildId);
      if (!guild) continue;
      try {
        await guild.bans.remove(userId, "Zeitlich begrenzter Bann abgelaufen");
        delete pending[userId];
        config.temporaryBans = pending;
        saveConfig();
        await sendLog(guild, logEmbed("Zeitlich begrenzter Bann abgelaufen", `**Mitglied-ID:** ${userId}\n**Dauer:** ${record.durationLabel || "Zeitlich begrenzt"}\nDer Bann wurde automatisch aufgehoben.`, 0x2ECC71), "moderation");
      } catch (error) {
        // Discord-Fehler 10026 bedeutet: Für diese ID existiert kein Bann mehr.
        // Den abgelaufenen Eintrag entfernen, damit nicht alle 30 Sekunden
        // erneut ein fehlgeschlagener Entbannungsversuch protokolliert wird.
        if (Number(error.code) === 10026 || /unknown ban/i.test(String(error.message || ""))) {
          delete pending[userId];
          config.temporaryBans = pending;
          saveConfig();
          console.log(`Automatische Entbannung für ${userId} übersprungen: Bann existiert nicht mehr.`);
          continue;
        }
        console.error(`Automatische Entbannung für ${userId} fehlgeschlagen:`, error.message || error);
        await sendLog(guild, logEmbed("Automatische Entbannung fehlgeschlagen", `**Mitglied-ID:** ${userId}\n**Fehler:** ${error.message || "Unbekannter Fehler"}`, 0xE74C3C), "moderation");
      }
    }
  }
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

function roleSettingsPanel(guild, commandName, selectedRoleIds) {
  const roleNames = selectedRoleIds.map(id => guild.roles.cache.get(id)?.name || "Unbekannte Rolle");
  const summary = roleNames.length ? roleNames.map(name => `• ${name}`).join("\n") : "Noch keine Rollen ausgewählt.";
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle(`Einstellungen für /${commandName}`)
    .setDescription(`**Aktuell ausgewählt:**\n${summary}\n\nWähle unten die Rollen aus, die **/${commandName}** benutzen dürfen. Die Auswahl wird erst mit **Speichern** übernommen.\nServer-Administratoren behalten immer Zugriff.`);
  const menu = new RoleSelectMenuBuilder()
    .setCustomId(`setup:role_draft:${commandName}`)
    .setPlaceholder("Erlaubte Rollen auswählen")
    .setMinValues(0)
    .setMaxValues(25);
  if (selectedRoleIds.length) menu.setDefaultRoles(...selectedRoleIds);
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(menu),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`setup:role_save:${commandName}`).setLabel("Speichern").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`setup:role_reset:${commandName}`).setLabel("Zurücksetzen").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("setup:menu:commands").setLabel("Zurück").setStyle(ButtonStyle.Secondary)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}


function teamListRolePicker(guild, userId, page = 0) {
  const config = getGuildConfig(guild.id).teamList;
  const draftKey = `${guild.id}:${userId}`;
  if (!teamListRoleDrafts.has(draftKey)) {
    teamListRoleDrafts.set(draftKey, [...(Array.isArray(config.roleIds) ? config.roleIds : [])]);
  }
  const draftIds = teamListRoleDrafts.get(draftKey);
  const allRoles = [...guild.roles.cache.values()]
    .filter(role => role.id !== guild.id)
    .sort((a, b) => b.position - a.position || a.name.localeCompare(b.name, "de"));
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(allRoles.length / pageSize));
  const currentPage = Math.max(0, Math.min(page, pageCount - 1));
  const pageRoles = allRoles.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const selectedIds = new Set(draftIds);
  const menu = new StringSelectMenuBuilder()
    .setCustomId("teamlist:roles_page_select")
    .setPlaceholder("Rollen auf dieser Seite auswählen")
    .setMinValues(0)
    .setMaxValues(Math.max(1, pageRoles.length))
    .addOptions(pageRoles.map((role, index) => ({
      label: `${currentPage * pageSize + index + 1}. ${role.name}`.slice(0, 100),
      value: role.id,
      default: selectedIds.has(role.id)
    })));
  const visibleList = pageRoles.length
    ? pageRoles.map((role, index) => `${currentPage * pageSize + index + 1}. ${selectedIds.has(role.id) ? "☑️" : "⬜"} ${role.name}`).join("\n")
    : "Keine Rollen vorhanden.";
  const selectedCount = draftIds.filter(id => guild.roles.cache.has(id)).length;
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle("Teamliste – Rollen auswählen")
    .setDescription(
      "Wähle die Rollen aus. Sie werden automatisch nach der Discord-Rollenhierarchie von oben nach unten sortiert.\n\n" +
      `**Rollen ${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, allRoles.length)} von ${allRoles.length}**\n` +
      visibleList +
      `\n\n**Ausgewählt: ${selectedCount}** • Seite ${currentPage + 1}/${pageCount}\n` +
      "Nutze „Weiter“ für die nächsten Rollen. Änderungen werden erst mit „Speichern“ übernommen."
    );
  const navigation = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`setup:teamlist:roles_page:${Math.max(0, currentPage - 1)}`).setLabel("◀ Zurück").setStyle(ButtonStyle.Secondary).setDisabled(currentPage === 0),
    new ButtonBuilder().setCustomId(`setup:teamlist:roles_page:${Math.min(pageCount - 1, currentPage + 1)}`).setLabel("Weiter ▶").setStyle(ButtonStyle.Secondary).setDisabled(currentPage >= pageCount - 1)
  );
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setup:teamlist:roles_save").setLabel("Speichern").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("setup:teamlist:roles_cancel").setLabel("Abbrechen").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu), navigation, actions], flags: MessageFlags.Ephemeral };
}
function teamListMessagePayload(guild, embed) {
  // Leert auch alten Nachrichteninhalt mit Rollen-Pings, wenn eine bestehende
  // Teamliste aktualisiert wird. Rollen werden nur als Text im Embed angezeigt.
  return {
    content: "",
    embeds: [embed],
    allowedMentions: { parse: [] }
  };
}
async function buildTeamListEmbed(guild) {
  const config = getGuildConfig(guild.id).teamList;
  await guild.members.fetch(PRESENCE_INTENT_ENABLED ? { withPresences: true } : {}).catch(() => null);
  const selectedRoles = (Array.isArray(config.roleIds) ? config.roleIds : []).map(id => guild.roles.cache.get(id)).filter(Boolean).sort((a, b) => b.position - a.position);
  const lines = [];
  if (!selectedRoles.length) lines.push("Es wurden noch keine Teamrollen ausgewählt.");
  for (const role of selectedRoles) {
    const members = [...role.members.values()].filter(member => !member.user.bot);
    const online = members.filter(member => member.presence?.status && member.presence.status !== "offline").length;
    lines.push("**<@&" + role.id + "> — " + (PRESENCE_INTENT_ENABLED ? online + "/" + members.length + " online" : "Status nicht verfügbar • " + members.length + " Mitglieder") + "**");
    if (!members.length) lines.push("Keine Mitglieder");
    else {
      const names = members.map(member => {
        const status = member.presence?.status;
        const displayName = member.displayName || member.user.username;
        if (!PRESENCE_INTENT_ENABLED) return displayName;
        const dot = status === "online" ? "🟢" : status === "idle" ? "🟡" : status === "dnd" ? "🔴" : "⚫";
        return dot + " " + displayName;
      });
      lines.push(names.join("\n"));
    }
    lines.push("");
  }
  const appearance = config.appearance || {};
  const color = /^#?[0-9a-fA-F]{6}$/.test(appearance.color || "") ? parseInt((appearance.color || "").replace("#", ""), 16) : 0x5865F2;
  const embed = new EmbedBuilder().setColor(color).setTitle((appearance.title || "DRP | Teamliste").slice(0, 256))
    .setDescription(((appearance.description || "Teamliste von DRP") + "\n\n" + lines.join("\n").trim()).slice(0, 4096))
    .setFooter({ text: ((appearance.footer || "🟢 Online • 🟡 Abwesend • 🔴 Nicht stören • ⚫ Offline") + " • Nächstes Update:").slice(0, 1900) + " <t:" + Math.floor((Number(config.nextUpdateAt) || (Date.now() + 600000)) / 1000) + ":R>" }).setTimestamp();
  const imageUrl = appearance.imageUrl || config.imageUrl;
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) embed.setImage(imageUrl);
  return embed;
}
async function refreshTeamList(guild) {
  const config = getGuildConfig(guild.id).teamList;
  if (!config.channelId || !config.messageId) return;
  const channel = await guild.channels.fetch(config.channelId).catch(() => null);
  if (!channel?.isTextBased() || !channel.isSendable()) return;
  const message = await channel.messages.fetch(config.messageId).catch(() => null);
  if (!message) return;
  config.nextUpdateAt = Date.now() + 600000;
  saveConfig();
  const embed = await buildTeamListEmbed(guild);
  await message.edit(teamListMessagePayload(guild, embed)).catch(error => console.error("Teamliste-Update:", error.message || error));
}

function setupPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle("Bot-Setup")
    .setDescription(
      "Wähle zuerst einen Bereich aus. Danach bekommst du eine eigene Auswahl mit den passenden Einstellungen.\n\n" +
      "**Verifizierung:** Rolle, Kanal, Text und Veröffentlichung.\n" +
      "**Willkommen & Verlassen:** Eigene Kanäle, Texte und Bilder für Beitritt und Austritt. [User] pingt das Mitglied.\n" +
      "**RP-Steuerung:** RP-Start-/Stop-Buttons in einem Kanal und ein Status-Embed in einem zweiten Kanal, jeweils mit eigenem GIF.\n" +
      "**Logs:** Für Verifizierung, Commands, Moderation und Mitglieder jeweils einen eigenen Kanal.\n" +
      "**Befehle:** Rollenrechte für alle Slash-Commands.\n" +
      "**Moderation:** DM-Texte und Server-Einladungslink.\n" +
      "**Teamliste:** Discord-Rollen den Teampositionen zuordnen und Status anzeigen."
    )
    .setFooter({ text: "Alle Einstellungen werden dauerhaft gespeichert." });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setup:menu:verification").setLabel("Verifizierung").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("setup:menu:logs").setLabel("Logs").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("setup:menu:commands").setLabel("Befehle").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("setup:menu:moderation").setLabel("Moderation").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("setup:menu:server").setLabel("Server").setStyle(ButtonStyle.Secondary)
  );
  const memberMessagesRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setup:menu:welcome").setLabel("Willkommen bearbeiten").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("setup:menu:leave").setLabel("Verlassen bearbeiten").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("setup:menu:rp").setLabel("RP-Steuerung").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("setup:menu:teamlist").setLabel("Teamliste").setStyle(ButtonStyle.Success)
  );
  return { embeds: [embed], components: [row, memberMessagesRow], flags: MessageFlags.Ephemeral };
}

function setupSubmenu(title, description, buttons) {
  const embed = new EmbedBuilder().setColor(0x5865F2).setTitle(title).setDescription(description);
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder().addComponents(...buttons.slice(i, i + 5)));
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setup:back").setLabel("Zurück zum Hauptmenü").setStyle(ButtonStyle.Secondary)
  ));
  return { embeds: [embed], components: rows, flags: MessageFlags.Ephemeral };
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
    .setName("kick")
    .setDescription("Entfernt ein Mitglied vom Server")
    .setDefaultMemberPermissions(null)
    .addUserOption(o => o.setName("person").setDescription("Mitglied").setRequired(true))
    .addStringOption(o => o.setName("grund").setDescription("Grund").setMaxLength(400).setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("softkick")
    .setDescription("Sendet dem Mitglied eine Nachricht und entfernt es vom Server")
    .setDefaultMemberPermissions(null)
    .addUserOption(o => o.setName("person").setDescription("Mitglied").setRequired(true))
    .addStringOption(o => o.setName("grund").setDescription("Grund").setMaxLength(400).setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Sperrt ein Mitglied vom Server")
    .setDefaultMemberPermissions(null)
    .addUserOption(o => o.setName("person").setDescription("Mitglied").setRequired(true))
    .addStringOption(o => o.setName("dauer").setDescription("Bann-Dauer").addChoices(
      { name: "Permanent", value: "permanent" },
      { name: "1 Tag", value: "1d" },
      { name: "7 Tage", value: "7d" },
      { name: "30 Tage", value: "30d" }
    ).setRequired(false))
    .addStringOption(o => o.setName("grund").setDescription("Grund").setMaxLength(400).setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Versetzt ein Mitglied in den Timeout")
    .setDefaultMemberPermissions(null)
    .addUserOption(o => o.setName("person").setDescription("Mitglied").setRequired(true))
    .addIntegerOption(o => o.setName("minuten").setDescription("Dauer in Minuten (1–40320)").setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption(o => o.setName("grund").setDescription("Grund").setMaxLength(400).setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("untimeout")
    .setDescription("Hebt den Timeout eines Mitglieds auf")
    .setDefaultMemberPermissions(null)
    .addUserOption(o => o.setName("person").setDescription("Mitglied").setRequired(true))
    .addStringOption(o => o.setName("grund").setDescription("Grund").setMaxLength(400).setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("giverole")
    .setDescription("Gibt einem Mitglied oder allen Mitgliedern eine Rolle")
    .setDefaultMemberPermissions(null)
    .addRoleOption(o => o.setName("rolle").setDescription("Rolle, die vergeben werden soll").setRequired(true))
    .addUserOption(o => o.setName("person").setDescription("Einzelnes Mitglied (alternativ zu alle)").setRequired(false))
    .addBooleanOption(o => o.setName("alle").setDescription("Rolle an alle Mitglieder vergeben (@everyone)").setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("removerole")
    .setDescription("Entfernt eine Rolle bei einem Mitglied oder allen Mitgliedern")
    .setDefaultMemberPermissions(null)
    .addRoleOption(o => o.setName("rolle").setDescription("Rolle, die entfernt werden soll").setRequired(true))
    .addUserOption(o => o.setName("person").setDescription("Einzelnes Mitglied (alternativ zu alle)").setRequired(false))
    .addBooleanOption(o => o.setName("alle").setDescription("Rolle bei allen Mitgliedern entfernen (@everyone)").setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("teamliste")
    .setDescription("Veröffentlicht oder aktualisiert die DRP-Teamliste")
    .addChannelOption(option => option.setName("kanal").setDescription("Zielkanal (optional)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Öffnet die Einstellungen des Bots")
    // Sichtbar in der Befehlsliste; die Berechtigung wird sicher im Handler geprüft.
    .setDefaultMemberPermissions(null)
    .setDMPermission(false)
    .toJSON(),

  new SlashCommandBuilder()
    .setName("parteisetup")
    .setDescription("Erstellt die vollständige Partei-Serverstruktur mit Rollen und Kanälen")
    .setDMPermission(false)
    .toJSON()
];

const rest = new REST({ version: "10" }).setToken(token);

async function registerGuildCommands(guild, applicationId) {
  try {
    await rest.put(Routes.applicationGuildCommands(applicationId, guild.id), { body: commands });
    console.log(`Slash-Commands für Server "${guild.name}" (${guild.id}) registriert.`);
  } catch (error) {
    console.error(`Slash-Commands für Server "${guild.name}" (${guild.id}) konnten nicht registriert werden:`, error);
    console.error("Discord-REST-Details:", error.rawError || error.errors || error.message || error);
  }
}

client.once(Events.ClientReady, async readyClient => {
  console.log(`Eingeloggt als ${readyClient.user.tag}`);
  await checkExpiredTimeouts();
  await checkExpiredBans();
  for (const guild of readyClient.guilds.cache.values()) {
    refreshTeamList(guild).catch(error => console.error("Teamliste beim Bot-Start konnte nicht aktualisiert werden:", error));
  }
  setInterval(() => checkExpiredTimeouts().catch(error => console.error("Timeout-Prüfung fehlgeschlagen:", error)), 30000);
  setInterval(() => checkExpiredBans().catch(error => console.error("Bann-Prüfung fehlgeschlagen:", error)), 30000);
  setInterval(() => refreshRPOnlineDurations().catch(error => console.error("RP-Zeitprüfung fehlgeschlagen:", error)), 60000);
  setInterval(() => { for (const guild of readyClient.guilds.cache.values()) refreshTeamList(guild).catch(error => console.error("Teamliste-Update:", error)); }, 600000);

  try {
    // Alte globale Befehle entfernen; Server-Befehle erscheinen danach direkt.
    await rest.put(Routes.applicationCommands(readyClient.user.id), { body: [] });
    console.log("Alte globale Slash-Commands entfernt.");

    for (const guild of readyClient.guilds.cache.values()) {
      await registerGuildCommands(guild, readyClient.user.id);
    }
  } catch (error) {
    console.error("Slash-Commands konnten nicht vollständig registriert werden:", error);
    console.error("Discord-REST-Details:", error.rawError || error.errors || error.message || error);
  }
});

client.on(Events.GuildCreate, async guild => {
  if (!client.user) return;
  await registerGuildCommands(guild, client.user.id);
});

client.on(Events.Error, error => console.error("Discord-Client-Fehler:", error));
process.on("unhandledRejection", error => console.error("Nicht behandelter Fehler:", error));

// Erkennt manuelle Timeout-Aufhebungen. Natürliche Abläufe werden zusätzlich per Zeitprüfung erkannt.
client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
  const oldUntil = oldMember.communicationDisabledUntilTimestamp;
  const newUntil = newMember.communicationDisabledUntilTimestamp;

  // Manuell über Discord gesetzter Timeout: Bot-eigene Slash-Command-DMs nicht doppelt senden.
  if (!oldUntil && newUntil && newUntil > Date.now()) {
    try {
      await new Promise(resolve => setTimeout(resolve, 800));
      const logs = await newMember.guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 6 });
      const entry = logs.entries.find(item =>
        item.target?.id === newMember.id &&
        item.executor?.id !== client.user.id &&
        Date.now() - item.createdTimestamp < 15000 &&
        item.changes?.some(change => change.key === "communication_disabled_until")
      );
      if (entry) {
        const durationMs = newUntil - Date.now();
        const minutes = Math.max(1, Math.ceil(durationMs / 60000));
        await sendModerationDM(newMember.user, newMember.guild, "timeout", {
          grund: entry.reason || "Kein Grund angegeben",
          dauer: `${minutes} Minute(n)`,
          ende: new Date(newUntil).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })
        });
        await sendLog(newMember.guild, logEmbed(
          "Manueller Timeout",
          `**Mitglied:** ${newMember.user.tag} (${newMember.id})\n**Ausgeführt durch:** ${entry.executor.tag}\n**Grund:** ${entry.reason || "Kein Grund angegeben"}`,
          0xF1C40F
        ), "moderation");
      }
    } catch (error) {
      console.error("Manueller Timeout konnte nicht erkannt werden:", error.message || error);
    }
    return;
  }

  if (!oldUntil || newUntil) return;
  const pending = getGuildConfig(newMember.guild.id).timeoutNotifications?.[newMember.id];
  if (!pending) return;
  await finishTimeoutNotification(newMember.guild.id, newMember.id, oldUntil <= Date.now() ? "abgelaufen" : "von der Moderation aufgehoben");
});

// Erkennt Kicks, die tatsächlich vom Bot-Konto ausgeführt wurden.
// Dafür braucht der Bot die Serverberechtigung "Audit-Log einsehen".
function formatRPDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map(value => String(value).padStart(2, "0")).join(":");
}

async function refreshRPOnlineDurations() {
  for (const guild of client.guilds.cache.values()) {
    const rp = getGuildConfig(guild.id).rp;
    if (!rp?.onlineSince || !rp.statusMessageId) continue;
    const channel = await guild.channels.fetch(rp.statusMessageChannelId || rp.statusChannelId).catch(() => null);
    if (!channel || !channel.isTextBased()) continue;
    const message = await channel.messages.fetch(rp.statusMessageId).catch(() => null);
    if (!message || !message.embeds?.[0]) continue;
    const elapsed = formatRPDuration(Date.now() - Number(rp.onlineSince));
    const embed = EmbedBuilder.from(message.embeds[0])
      .setFields(
        ...message.embeds[0].fields.filter(field => field.name !== "Gesamte Online-Zeit"),
        { name: "Gesamte Online-Zeit", value: elapsed, inline: true }
      );
    await message.edit({ embeds: [embed] }).catch(error => {
      console.error("RP-Online-Zeit konnte nicht aktualisiert werden:", error.message || error);
    });
  }
}

async function publishRPStatus(guild, status, actor = null) {
  const config = getGuildConfig(guild.id).rp;
  if (!config?.statusChannelId) throw new Error("Es wurde noch kein RP-Status-Kanal festgelegt.");
  const channel = await guild.channels.fetch(config.statusChannelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !channel.isSendable()) throw new Error("Der RP-Status-Kanal ist nicht verfügbar.");
  const isStart = status === "start";
  const isOffline = status === "offline";
  if (isStart) config.onlineSince = Date.now();
  else if (status === "stop" || isOffline) config.onlineSince = null;
  const onlineDuration = config.onlineSince ? formatRPDuration(Date.now() - Number(config.onlineSince)) : "00:00:00";
  const embed = new EmbedBuilder()
    .setColor(isStart ? 0x2ECC71 : isOffline ? 0x747F8D : 0xE74C3C)
    .setTitle(isStart ? "🟢 Roleplay gestartet" : isOffline ? "⚫ Roleplay offline" : "🔴 Roleplay beendet")
    .setDescription(isStart
      ? (config.startText || "Das Roleplay hat begonnen!")
      : isOffline
        ? "Das Roleplay ist aktuell offline. Drücke auf „RP Start“, um es zu starten."
        : (config.stopText || "Das Roleplay ist beendet."))
    .addFields({ name: "Gesamte Online-Zeit", value: onlineDuration, inline: true })
    .setTimestamp();
  const gif = isStart ? config.startGifUrl : isOffline ? null : config.stopGifUrl;
  if (gif) embed.setImage(gif);
  const rolePings = isStart ? [config.startRoleOneId, config.startRoleTwoId].filter(Boolean) : [];
  const pingContent = rolePings.map(id => `<@&${id}>`).join(" ") || null;
  const allowedMentions = { roles: rolePings, parse: [] };
  // Immer nur eine aktuelle RP-Statusmeldung behalten. Die alte Nachricht wird
  // auch dann im ursprünglich gespeicherten Kanal gesucht, wenn der Status-Kanal
  // zwischenzeitlich in /setup geändert wurde.
  if (config.statusMessageId) {
    const previousChannelId = config.statusMessageChannelId || config.statusChannelId;
    const previousChannel = await guild.channels.fetch(previousChannelId).catch(() => null);
    if (previousChannel && previousChannel.isTextBased()) {
      const previousMessage = await previousChannel.messages.fetch(config.statusMessageId).catch(() => null);
      if (previousMessage) {
        try {
          await previousMessage.delete();
        } catch (error) {
          throw new Error("Die alte RP-Statusnachricht konnte nicht gelöscht werden. Prüfe, ob der Bot im bisherigen Status-Kanal Nachrichten verwalten darf.");
        }
      }
    }
    // Falls die alte Nachricht bereits manuell gelöscht wurde, wird einfach
    // die neue Statusmeldung erstellt.
    delete config.statusMessageId;
    delete config.statusMessageChannelId;
  }
  const message = await channel.send({ content: pingContent, embeds: [embed], allowedMentions });
  config.statusMessageId = message.id;
  config.statusMessageChannelId = channel.id;
  saveConfig();
  if (actor && (status === "start" || status === "stop")) {
    await sendLog(guild, logEmbed(status === "start" ? "RP gestartet" : "RP beendet", `**Ausgeführt von:** ${actor.tag} (${actor.id})\n**Aktion:** ${status === "start" ? "RP Start" : "RP Stop"}`, status === "start" ? 0x2ECC71 : 0xE74C3C), "rp");
  }
}

async function logSetupChange(guild, user, setting, value) {
  if (!guild || !user) return;
  await sendLog(guild, logEmbed("Setup geändert", `**Geändert von:** ${user.tag} (${user.id})\n**Einstellung:** ${setting}\n**Neuer Wert:** ${String(value).slice(0, 1000)}`, 0x5865F2), "setup");
}

async function sendWelcomeLeaveMessage(member, type) {
  const guildConfig = getGuildConfig(member.guild.id);
  const config = guildConfig.welcomeLeave[type];
  // Der unter /setup > Logs eingestellte Join-/Leave-Log-Kanal hat Vorrang.
  // So wird pro Ereignis nur eine Nachricht gesendet.
  const targetChannelId = guildConfig.logChannels?.members || config?.channelId;
  if (!targetChannelId) return;
  try {
    const channel = await member.guild.channels.fetch(targetChannelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !channel.isSendable()) return;
    const isJoin = type === "welcome";
    const fallback = isJoin ? "Willkommen [User] auf unserem Server!" : "[User] hat den Server verlassen.";
    const embedText = (config?.message || fallback).replace(/\[User\]/gi, member.displayName);
    const embed = new EmbedBuilder()
      .setColor(isJoin ? 0x2ECC71 : 0xE67E22)
      .setTitle(isJoin ? "Mitglied beigetreten" : "Mitglied hat den Server verlassen")
      .setDescription(embedText)
      .addFields(
        { name: "Mitglied", value: member.user.tag, inline: true },
        { name: "Benutzer-ID", value: member.id, inline: true }
      )
      .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
      .setTimestamp();
    if (config?.imageUrl) embed.setImage(config.imageUrl);
    // Nur der Ping steht außerhalb des Embeds; Text und Log-Details sind im Embed.
    await channel.send({ content: member.toString(), embeds: [embed], allowedMentions: { users: [member.id], parse: [] } });
  } catch (error) {
    console.error("Join-/Leave-Log konnte nicht gesendet werden:", error.message || error);
  }
}

client.on(Events.GuildMemberAdd, async member => {
  await sendWelcomeLeaveMessage(member, "welcome");
});

client.on(Events.GuildMemberRemove, async member => {
  await sendWelcomeLeaveMessage(member, "leave");
  try {
    await new Promise(resolve => setTimeout(resolve, 800));
    const logs = await member.guild.fetchAuditLogs({
      type: AuditLogEvent.MemberKick,
      limit: 6
    });
    const entry = logs.entries.find(item =>
      item.target?.id === member.id &&
      Date.now() - item.createdTimestamp < 15000
    );
    if (!entry) return;

    if (entry.executor?.id !== client.user.id) {
      await sendModerationDM(member.user, member.guild, "kick", {
        grund: entry.reason || "Kein Grund angegeben"
      });
      await sendLog(member.guild, logEmbed(
        "Manueller Kick",
        `**Mitglied:** ${member.user.tag} (${member.id})\n**Ausgeführt durch:** ${entry.executor?.tag || "Unbekannt"}\n**Grund:** ${entry.reason || "Kein Grund angegeben"}`,
        0xE74C3C
      ), "moderation");
    } else {
      await sendLog(member.guild, logEmbed(
        "Mitglied durch Bot gekickt",
        `**Mitglied:** ${member.user.tag} (${member.id})\n**Ausgeführt durch:** ${entry.executor.tag}\n**Grund:** ${entry.reason || "Kein Grund angegeben"}`,
        0xE74C3C
      ), "moderation");
    }
  } catch (error) {
    console.error("Kick-Audit-Log konnte nicht geprüft werden:", error.message || error);
  }
});

client.on(Events.GuildBanAdd, async ban => {
  try {
    await new Promise(resolve => setTimeout(resolve, 800));
    const logs = await ban.guild.fetchAuditLogs({
      type: AuditLogEvent.MemberBanAdd,
      limit: 6
    });
    const entry = logs.entries.find(item =>
      item.target?.id === ban.user.id &&
      Date.now() - item.createdTimestamp < 15000
    );
    if (!entry || entry.executor?.id === client.user.id) return;

    await sendModerationDM(ban.user, ban.guild, "ban", {
      grund: entry.reason || "Kein Grund angegeben",
      dauer: "Permanent"
    });
    await sendLog(ban.guild, logEmbed(
      "Manueller Bann",
      `**Mitglied:** ${ban.user.tag} (${ban.user.id})\n**Ausgeführt durch:** ${entry.executor?.tag || "Unbekannt"}\n**Grund:** ${entry.reason || "Kein Grund angegeben"}`,
      0xE74C3C
    ), "moderation");
  } catch (error) {
    console.error("Manueller Bann konnte nicht erkannt werden:", error.message || error);
  }
});

async function respondToInteraction(interaction, payload) {
  if (interaction.deferred) {
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const editablePayload = { ...payload };
      delete editablePayload.flags;
      return interaction.editReply(editablePayload);
    }
    return interaction.editReply(payload);
  }
  if (interaction.replied) return interaction.followUp(payload);
  return interaction.reply(payload);
}

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand() && !interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }
  } catch (ackError) {
    console.error("Slash-Command konnte nicht rechtzeitig bestätigt werden:", ackError.message || ackError);
    return;
  }
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === "parteisetup") {
      if (!isServerAdmin(interaction)) {
        return respondToInteraction(interaction, { content: "Du benötigst die Berechtigung „Server verwalten“ oder „Administrator“, um das Partei-Setup auszuführen.", flags: MessageFlags.Ephemeral });
      }
      const guild = interaction.guild;
      if (!guild) return respondToInteraction(interaction, { content: "Dieser Befehl funktioniert nur auf einem Discord-Server.", flags: MessageFlags.Ephemeral });
      const botMember = guild.members.me || await guild.members.fetchMe();
      if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles) || !botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return respondToInteraction(interaction, { content: "Mir fehlen die Berechtigungen **Rollen verwalten** und **Kanäle verwalten**. Bitte gib sie mir und führe /parteisetup erneut aus.", flags: MessageFlags.Ephemeral });
      }
      await interaction.editReply({ content: "Das Partei-Server-Setup wird erstellt. Bitte warte kurz …" });
      const roleNames = [
        "Gast", "Unterstützer", "Neumitglied", "Vollmitglied", "Ehrenmitglied",
        "Stummgeschaltet", "Abstimmungsberechtigt", "Veranstaltungen", "Ankündigungen",
        "Bot", "Supporter", "Moderator", "Administrator",
        "Veranstaltungsplanung", "Medienteam", "Verwaltungsmitarbeiter", "Politikreferent", "Presseabteilung", "Pressesprecher",
        "Koordinator", "Referent", "Abteilungsleiter", "Stellvertretender Kreisvorsitzender", "Kreisvorsitzender",
        "Stellvertretender Landesvorsitzender", "Landesvorsitzender", "Vorstandsmitglied", "Bundesvorstand",
        "Bundesgeschäftsführer", "Generalsekretär", "Stellvertretender Parteivorsitzender", "Parteivorsitzender"
      ];
      const roleIds = {};
      let createdRoles = 0;
      let existingRoles = 0;
      // Rollen von unten nach oben anlegen, damit die Parteiführung oben in der Hierarchie steht.
      for (const name of roleNames) {
        let role = guild.roles.cache.find(item => item.name === name);
        if (role) existingRoles++;
        else {
          role = await guild.roles.create({
            name,
            mentionable: false,
            reason: "Automatisches Partei-Server-Setup"
          });
          createdRoles++;
        }
        roleIds[name] = role.id;
      }
      const channelGroups = [
        { name: "INFORMATIONEN", channels: ["ankündigungen", "parteisatzung", "willkommen", "verifizierung", "parteiprogramm", "parteivorstellung", "termine"], access: "public" },
        { name: "ÖFFENTLICHE BEREICHE", channels: ["allgemein", "nachrichten", "diskussionen", "fragen", "kontakt", "sprachkanal"], access: "public" },
        { name: "MITGLIEDERBEREICH", channels: ["mitglieder-chat", "mitglieder-infos", "anträge", "abstimmungen", "mitgliederversammlung"], access: "members" },
        { name: "PARTEIFÜHRUNG", channels: ["vorstand-ankündigungen", "vorstand-chat", "interne-dokumente", "sitzungsprotokolle", "beschlüsse"], access: "leadership" },
        { name: "ABTEILUNGEN", channels: ["organisation", "kommunikation", "verwaltung", "planung", "zusammenarbeit"], access: "members" },
        { name: "PARTEITAGE", channels: ["parteitag-infos", "tagesordnung", "parteitag-diskussion", "parteitags-abstimmungen", "parteitagsprotokolle"], access: "members" },
        { name: "VERWALTUNG", channels: ["bewerbungen", "moderations-logs", "server-logs", "bot-logs", "leitung-intern"], access: "staff" }
      ];
      const memberRoleNames = ["Neumitglied", "Vollmitglied", "Ehrenmitglied", "Unterstützer", "Parteivorsitzender", "Stellvertretender Parteivorsitzender", "Generalsekretär", "Bundesgeschäftsführer", "Bundesvorstand", "Vorstandsmitglied", "Landesvorsitzender", "Stellvertretender Landesvorsitzender", "Kreisvorsitzender", "Stellvertretender Kreisvorsitzender", "Abteilungsleiter", "Referent", "Koordinator", "Pressesprecher", "Presseabteilung", "Politikreferent", "Verwaltungsmitarbeiter", "Medienteam", "Veranstaltungsplanung"];
      const leadershipRoleNames = ["Parteivorsitzender", "Stellvertretender Parteivorsitzender", "Generalsekretär", "Bundesgeschäftsführer", "Bundesvorstand", "Vorstandsmitglied"];
      const staffRoleNames = ["Administrator", "Moderator"];
      let createdCategories = 0;
      let createdChannels = 0;
      let existingChannels = 0;
      for (const group of channelGroups) {
        let category = guild.channels.cache.find(channel => channel.type === ChannelType.GuildCategory && channel.name === group.name);
        if (!category) {
          category = await guild.channels.create({ name: group.name, type: ChannelType.GuildCategory, reason: "Automatisches Partei-Server-Setup" });
          createdCategories++;
        }
        let overwrites = [];
        if (group.access !== "public") {
          overwrites.push({ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] });
          const allowedNames = group.access === "members" ? [...memberRoleNames, ...staffRoleNames] : group.access === "leadership" ? leadershipRoleNames : staffRoleNames;
          for (const name of allowedNames) {
            if (roleIds[name]) overwrites.push({ id: roleIds[name], allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages] });
          }
          if (group.access === "leadership") {
            for (const name of staffRoleNames) {
              if (roleIds[name]) overwrites.push({ id: roleIds[name], allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] });
            }
          }
        }
        for (const channelName of group.channels) {
          const type = channelName === "sprachkanal" ? ChannelType.GuildVoice : ChannelType.GuildText;
          const existing = guild.channels.cache.find(channel => channel.parentId === category.id && channel.name === channelName && channel.type === type);
          if (existing) { existingChannels++; continue; }
          await guild.channels.create({
            name: channelName,
            type,
            parent: category.id,
            permissionOverwrites: overwrites,
            reason: "Automatisches Partei-Server-Setup"
          });
          createdChannels++;
        }
      }
      return interaction.editReply({
        content: "**Partei-Server-Setup abgeschlossen.**\n\n**Rollen:** " + createdRoles + " erstellt, " + existingRoles + " bereits vorhanden.\n**Kategorien:** " + createdCategories + " erstellt.\n**Kanäle:** " + createdChannels + " erstellt, " + existingChannels + " bereits vorhanden.\n\nDie vorhandenen Rollen und Kanäle wurden nicht gelöscht oder überschrieben. Die Rolle **Administrator** erhält absichtlich nicht automatisch Administratorrechte. Weise diese Rechte nur vertrauenswürdigen Personen manuell zu.\n\nFalls Discord die Erstellung abbricht, prüfe die Bot-Rechte und die Rollenposition des Bots und führe den Befehl erneut aus."
      });
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "setup") {
      if (!isServerAdmin(interaction)) {
        return respondToInteraction(interaction, { content: "Du benötigst die Berechtigung „Server verwalten“ oder „Administrator“, um das Bot-Setup zu öffnen.", flags: MessageFlags.Ephemeral });
      }
      return respondToInteraction(interaction, setupPanel());
    }

    if (interaction.isButton() && interaction.customId.startsWith("rp:control:")) {
      if (!interaction.guild) return respondToInteraction(interaction, { content: "Diese Buttons funktionieren nur auf einem Server.", flags: MessageFlags.Ephemeral });
      const status = interaction.customId.endsWith(":start") ? "start" : "stop";
      if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        await publishRPStatus(interaction.guild, status, interaction.user);
        return interaction.editReply({ content: status === "start" ? "RP wurde gestartet. Die vorherige Statusnachricht wurde gelöscht und eine neue gesendet." : "RP wurde gestoppt. Die vorherige Statusnachricht wurde gelöscht und eine neue gesendet." });
      } catch (error) {
        return interaction.editReply({ content: "RP-Status konnte nicht aktualisiert werden: " + error.message });
      }
    }

    if (interaction.isButton() && interaction.customId === "verify:claim") {
      if (!interaction.guild || !interaction.member) {
        return respondToInteraction(interaction, { content: "Die Verifizierung funktioniert nur auf einem Server.", flags: MessageFlags.Ephemeral });
      }

      const config = getGuildConfig(interaction.guildId).verification;
      const verificationRoleIds = getVerificationRoleIds(config);
      if (verificationRoleIds.length === 0) {
        return respondToInteraction(interaction, { content: "Die Verifizierung wurde noch nicht eingerichtet. Bitte informiere das Serverteam.", flags: MessageFlags.Ephemeral });
      }
      const currentRoleIds = interaction.member.roles?.cache
        ? [...interaction.member.roles.cache.keys()]
        : (Array.isArray(interaction.member.roles) ? interaction.member.roles : []);
      if (verificationRoleIds.every(roleId => currentRoleIds.includes(roleId))) {
        return respondToInteraction(interaction, { content: "Du bist bereits verifiziert. Eine erneute Verifizierung ist nicht möglich.", flags: MessageFlags.Ephemeral });
      }

      // Das Modal muss sofort geöffnet werden: Discord erlaubt dafür nur ein kurzes Antwortfenster.
      // Rollen- und Mitgliederabfragen erfolgen deshalb erst nach dem Absenden.
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const configuredCodes = Array.isArray(config.codes) ? config.codes.filter(Boolean) : [];
      const code = configuredCodes.length
        ? configuredCodes[crypto.randomInt(0, configuredCodes.length)]
        : Array.from({ length: 10 }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join("");
      verificationChallenges.set(`${interaction.guildId}:${interaction.user.id}`, {
        code,
        expiresAt: Date.now() + 5 * 60 * 1000,
        attempts: 0
      });

      // DM-Versand und Anzeige in der Überschrift sind getrennte Einstellungen.
      const showCodeInModal = config.showCode !== false;
      if (config.sendCodeDM === true) {
        try {
          await interaction.user.send({ content: `Dein Verifizierungscode für **${interaction.guild.name}** lautet: **${code}**

Der Code ist 5 Minuten gültig.` });
        } catch {
          verificationChallenges.delete(`${interaction.guildId}:${interaction.user.id}`);
          return respondToInteraction(interaction, { content: "Deine DMs sind geschlossen. Aktiviere deine Direktnachrichten, damit du deinen Verifizierungscode erhalten kannst.", flags: MessageFlags.Ephemeral });
        }
      }
      const modal = new ModalBuilder()
        .setCustomId("verify:submit")
        .setTitle(showCodeInModal ? `Code: ${code}` : (config.modalTitle || "Verifizierung"));
      const input = new TextInputBuilder()
        .setCustomId("code")
        .setLabel(config.modalInputLabel || "Gib deinen Verifizierungscode ein")
        .setPlaceholder(config.modalPlaceholder || "Dein Verifizierungscode")
        .setStyle(TextInputStyle.Short)
        .setMinLength(1)
        .setMaxLength(32)
        .setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      try {
        await interaction.showModal(modal);
      } catch (error) {
        verificationChallenges.delete(`${interaction.guildId}:${interaction.user.id}`);
        console.error("Verifizierungsfenster konnte nicht geöffnet werden:", error);
        return respondToInteraction(interaction, {
          content: `Das Eingabefenster konnte nicht geöffnet werden. Discord-Fehler: ${error.message || "Unbekannt"}. Bitte klicke erneut auf Verifizieren.`,
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId === "teamlist:gif_upload_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const file = interaction.fields.getUploadedFiles("teamlist_gif_file")?.first();
      if (!file || !file.contentType?.startsWith("image/") || !file.name?.toLowerCase().endsWith(".gif")) {
        return respondToInteraction(interaction, { content: "Bitte wähle eine gültige GIF-Datei (.gif) aus.", flags: MessageFlags.Ephemeral });
      }
      const config = getGuildConfig(interaction.guildId).teamList;
      config.appearance = config.appearance || {};
      config.appearance.imageUrl = file.url;
      config.imageUrl = file.url;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Teamliste: GIF", "GIF-Datei hochgeladen");
      await refreshTeamList(interaction.guild);
      return respondToInteraction(interaction, { content: "GIF gespeichert. Die Teamliste wurde aktualisiert.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId === "teamlist:appearance_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const title = interaction.fields.getTextInputValue("title").trim();
      const description = interaction.fields.getTextInputValue("description").trim();
      const color = interaction.fields.getTextInputValue("color").trim();
      const footer = interaction.fields.getTextInputValue("footer").trim();
      const imageUrl = interaction.fields.getTextInputValue("image_url").trim();
      if (color && !/^#?[0-9a-fA-F]{6}$/.test(color)) return respondToInteraction(interaction, { content: "Ungültige Farbe. Bitte gib einen HEX-Farbcode wie #5865F2 ein.", flags: MessageFlags.Ephemeral });
      if (imageUrl && !/^https?:\/\//i.test(imageUrl)) return respondToInteraction(interaction, { content: "Der Bild-/GIF-Link muss mit http:// oder https:// beginnen.", flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId).teamList;
      config.appearance = {
        title: title || "DRP | Teamliste",
        description,
        color: color || "#5865F2",
        footer: footer || "🟢 Online • 🟡 Abwesend • 🔴 Nicht stören • ⚫ Offline",
        imageUrl: imageUrl || null
      };
      config.imageUrl = imageUrl || null;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Teamliste: Aussehen", "Titel, Beschreibung, Farbe, Fußzeile und Bild/GIF aktualisiert");
      await refreshTeamList(interaction.guild);
      return respondToInteraction(interaction, { content: "Aussehen gespeichert. Die veröffentlichte Teamliste wurde aktualisiert, falls sie bereits veröffentlicht ist.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId === "teamlist:image_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const value = interaction.fields.getTextInputValue("image_url").trim();
      if (value && !/^https?:\/\//i.test(value)) return respondToInteraction(interaction, { content: "Bitte nutze einen gültigen Bild- oder GIF-Link, der mit http:// oder https:// beginnt.", flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId).teamList;
      config.imageUrl = value || null;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Teamliste: Bild/GIF", value || "Entfernt");
      await refreshTeamList(interaction.guild);
      return respondToInteraction(interaction, { content: value ? "Bild/GIF-Link gespeichert. Die veröffentlichte Teamliste wurde aktualisiert." : "Bild/GIF wurde entfernt.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId === "verify:submit") {
      if (!interaction.guild) return respondToInteraction(interaction, { content: "Die Verifizierung funktioniert nur auf einem Server.", flags: MessageFlags.Ephemeral });
      const key = `${interaction.guildId}:${interaction.user.id}`;
      const challenge = verificationChallenges.get(key);
      if (!challenge || challenge.expiresAt <= Date.now()) {
        verificationChallenges.delete(key);
        return respondToInteraction(interaction, { content: "Dein Code ist abgelaufen. Klicke erneut auf „Verifizieren“, um einen neuen Code zu erhalten.", flags: MessageFlags.Ephemeral });
      }

      const enteredCode = interaction.fields.getTextInputValue("code").trim().toUpperCase();
      if (enteredCode !== challenge.code.toUpperCase()) {
        challenge.attempts += 1;
        if (challenge.attempts >= 5) {
          verificationChallenges.delete(key);
          return respondToInteraction(interaction, { content: "Der Code war 5-mal falsch. Bitte starte die Verifizierung erneut, um einen neuen Code zu erhalten.", flags: MessageFlags.Ephemeral });
        }
        return respondToInteraction(interaction, { content: `Der Code ist leider falsch. Du hast noch ${5 - challenge.attempts} Versuch(e). Starte die Eingabe über den Button erneut.`, flags: MessageFlags.Ephemeral });
      }

      const config = getGuildConfig(interaction.guildId).verification;
      const verificationRoleIds = getVerificationRoleIds(config);
      if (verificationRoleIds.length === 0) {
        verificationChallenges.delete(key);
        return respondToInteraction(interaction, { content: "Es wurden keine Verifizierungsrollen eingerichtet. Bitte informiere das Serverteam.", flags: MessageFlags.Ephemeral });
      }
      const roles = (await Promise.all(verificationRoleIds.map(roleId => interaction.guild.roles.fetch(roleId).catch(() => null)))).filter(Boolean);
      if (roles.length !== verificationRoleIds.length) {
        verificationChallenges.delete(key);
        return respondToInteraction(interaction, { content: "Mindestens eine Verifizierungsrolle wurde nicht gefunden. Bitte informiere das Serverteam.", flags: MessageFlags.Ephemeral });
      }
      const botMember = await interaction.guild.members.fetchMe();
      const unassignable = roles.filter(role => role.position >= botMember.roles.highest.position);
      if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles) || unassignable.length) {
        return respondToInteraction(interaction, { content: `Der Bot kann nicht alle Verifizierungsrollen vergeben. Prüfe **Rollen verwalten** und die Rollen-Hierarchie. Nicht vergebbar: ${unassignable.map(role => role.name).join(", ") || "Berechtigung fehlt"}.`, flags: MessageFlags.Ephemeral });
      }

      const member = await interaction.guild.members.fetch(interaction.user.id);
      const missingRoles = roles.filter(role => !member.roles.cache.has(role.id));
      if (missingRoles.length === 0) {
        verificationChallenges.delete(key);
        return respondToInteraction(interaction, { content: "Du bist bereits verifiziert. Du kannst die Verifizierung nur einmal durchführen.", flags: MessageFlags.Ephemeral });
      }
      await member.roles.add(missingRoles, "10-stelliger Verifizierungscode korrekt eingegeben.");
      verificationChallenges.delete(key);
      const roleNames = roles.map(role => role.name);
      await sendLog(interaction.guild, logEmbed("Mitglied verifiziert", `**Mitglied:** ${interaction.user.tag} (${interaction.user.id})\n**Rollen:** ${roleNames.join(", ")}\n**Methode:** Zufälliger 10-stelliger Code`, 0x2ECC71), "verification");
      const successMessage = config.successMessage || "Erfolgreich verifiziert! Du hast folgende Rollen erhalten:\n{roles}";
      const roleList = roles.map(role => `• **${role.name}**`).join("\n");
      const renderedSuccessMessage = successMessage
        .replace(/\{roles\}/gi, roleList)
        .replace(/\{user\}/gi, interaction.user.toString())
        .replace(/\{server\}/gi, interaction.guild.name);
      return respondToInteraction(interaction, { content: renderedSuccessMessage.slice(0, 2000), flags: MessageFlags.Ephemeral });
    }

    if (interaction.isButton() && interaction.customId.startsWith("setup:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) {
        return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen diese Einstellung ändern.", flags: MessageFlags.Ephemeral });
      }

      if (interaction.customId === "setup:back") {
        const panel = setupPanel();
        return interaction.update({ embeds: panel.embeds, components: panel.components });
      }
      if (interaction.customId === "setup:teamlist:configure") {
        teamListRoleDrafts.set(`${interaction.guildId}:${interaction.user.id}`, [...(getGuildConfig(interaction.guildId).teamList.roleIds || [])]);
        return interaction.update(teamListRolePicker(interaction.guild, interaction.user.id, 0));
      }
      if (interaction.customId.startsWith("setup:teamlist:roles_page:")) {
        const page = Number(interaction.customId.split(":").pop()) || 0;
        return interaction.update(teamListRolePicker(interaction.guild, interaction.user.id, page));
      }
      if (interaction.customId === "setup:teamlist:roles_cancel") {
        teamListRoleDrafts.delete(`${interaction.guildId}:${interaction.user.id}`);
        return interaction.update(setupSubmenu("Teamliste – Einstellungen", "Die Rollenauswahl wurde abgebrochen.", [
          new ButtonBuilder().setCustomId("setup:teamlist:configure").setLabel("Rollen auswählen").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("setup:teamlist:appearance").setLabel("Aussehen bearbeiten").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("setup:teamlist:gif_upload").setLabel("GIF-Datei auswählen").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("setup:teamlist:publish").setLabel("Teamliste veröffentlichen").setStyle(ButtonStyle.Success)
        ]));
      }
      if (interaction.customId === "setup:teamlist:roles_save") {
        const draftKey = `${interaction.guildId}:${interaction.user.id}`;
        const config = getGuildConfig(interaction.guildId).teamList;
        const chosen = (teamListRoleDrafts.get(draftKey) || []).filter(id => interaction.guild.roles.cache.has(id));
        config.roleIds = [...new Set(chosen)].sort((a, b) => (interaction.guild.roles.cache.get(b)?.position || 0) - (interaction.guild.roles.cache.get(a)?.position || 0));
        teamListRoleDrafts.delete(draftKey);
        saveConfig();
        await logSetupChange(interaction.guild, interaction.user, "Teamliste: Rollen", config.roleIds.length ? config.roleIds.map(id => "<@&" + id + ">").join(", ") : "Alle Rollen entfernt");
        return interaction.update(setupSubmenu("Teamliste – Einstellungen", "Die Rollen wurden gespeichert und nach der Discord-Hierarchie sortiert.", [
          new ButtonBuilder().setCustomId("setup:teamlist:configure").setLabel("Rollen auswählen").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("setup:teamlist:appearance").setLabel("Aussehen bearbeiten").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("setup:teamlist:gif_upload").setLabel("GIF-Datei auswählen").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("setup:teamlist:publish").setLabel("Teamliste veröffentlichen").setStyle(ButtonStyle.Success)
        ]));
      }
      if (interaction.customId === "setup:teamlist:commonrole") {
        const config = getGuildConfig(interaction.guildId).teamList;
        const selected = config.commonRoleId ? interaction.guild.roles.cache.get(config.commonRoleId) : null;
        const menu = new RoleSelectMenuBuilder().setCustomId("teamlist:common_role").setPlaceholder("Allgemeine Teamrolle auswählen").setMinValues(0).setMaxValues(1);
        if (selected) menu.setDefaultRoles(selected.id);
        const embed = new EmbedBuilder().setColor(0x5865F2).setTitle("Allgemeine Teamrolle")
          .setDescription("Wähle die Rolle aus, deren Mitglieder oben als Gesamtzahl angezeigt werden. Leere Auswahl entfernt die Rolle.");
        return interaction.update({ embeds: [embed], components: [
          new ActionRowBuilder().addComponents(menu),
          new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("setup:menu:teamlist").setLabel("Zurück zu Teamlisten-Einstellungen").setStyle(ButtonStyle.Secondary))
        ] });
      }
      if (interaction.customId === "setup:teamlist:gif_upload") {
        const upload = new FileUploadBuilder().setCustomId("teamlist_gif_file").setMinValues(1).setMaxValues(1).setFileTypes("image");
        const label = new LabelBuilder().setLabel("GIF-Datei auswählen").setDescription("Wähle eine GIF-Datei von deinem Gerät aus.").setFileUploadComponent(upload);
        const modal = new ModalBuilder().setCustomId("teamlist:gif_upload_modal").setTitle("Teamlisten-GIF hochladen").addLabelComponents(label);
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:teamlist:appearance") {
        const appearance = getGuildConfig(interaction.guildId).teamList.appearance || {};
        const modal = new ModalBuilder().setCustomId("teamlist:appearance_modal").setTitle("Teamliste gestalten");
        const makeField = (id, label, style, maxLength, value) => {
          const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(false).setMaxLength(maxLength);
          if (value) field.setValue(value.slice(0, maxLength));
          return new ActionRowBuilder().addComponents(field);
        };
        modal.addComponents(
          makeField("title", "Titel", TextInputStyle.Short, 256, appearance.title || "DRP | Teamliste"),
          makeField("description", "Text über der Teamliste", TextInputStyle.Paragraph, 1000, appearance.description || ""),
          makeField("color", "Farbe als HEX, z. B. #5865F2", TextInputStyle.Short, 7, appearance.color || "#5865F2"),
          makeField("footer", "Fußzeile", TextInputStyle.Short, 200, appearance.footer || "🟢 Online • 🟡 Abwesend • 🔴 Nicht stören • ⚫ Offline"),
          makeField("image_url", "Bild/GIF-Link (leer = entfernen)", TextInputStyle.Short, 1000, appearance.imageUrl || getGuildConfig(interaction.guildId).teamList.imageUrl || "")
        );
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:teamlist:publish") {
        try {
          const channel = await interaction.guild.channels.fetch(interaction.channelId).catch(() => null);
          if (!channel?.isTextBased() || !channel.isSendable()) {
            return respondToInteraction(interaction, { content: "Der ursprüngliche Kanal ist nicht verfügbar oder kann keine Nachrichten empfangen.", flags: MessageFlags.Ephemeral });
          }
          const config = getGuildConfig(interaction.guildId).teamList;
          config.nextUpdateAt = Date.now() + 600000;
          const embed = await buildTeamListEmbed(interaction.guild);
          // Immer zuerst eine echte neue Nachricht senden. Erst danach die alte ersetzen.
          const publishedMessage = await channel.send(teamListMessagePayload(interaction.guild, embed));
          if (!publishedMessage?.id) throw new Error("Discord hat keine Nachrichten-ID zurückgegeben.");
          if (config.channelId && config.messageId) {
            const oldChannel = await interaction.guild.channels.fetch(config.channelId).catch(() => null);
            if (oldChannel?.isTextBased()) {
              const oldMessage = await oldChannel.messages.fetch(config.messageId).catch(() => null);
              if (oldMessage && oldMessage.id !== publishedMessage.id) await oldMessage.delete().catch(error => console.error("Alte Teamliste konnte nicht gelöscht werden:", error.message || error));
            }
          }
          config.channelId = channel.id;
          config.messageId = publishedMessage.id;
          saveConfig();
          return interaction.update({ content: `Teamliste wurde als neue Nachricht in ${channel} gesendet. Sie wird automatisch alle 10 Minuten aktualisiert.`, embeds: [], components: [] });
        } catch (error) {
          console.error("Teamliste konnte über /setup nicht gesendet werden:", error);
          return interaction.update({ content: `Teamliste konnte nicht gesendet werden: ${error.message || "Unbekannter Fehler"}`, embeds: [], components: [] });
        }
      }
      if (interaction.customId.startsWith("setup:menu:")) {
        const section = interaction.customId.split(":")[2];
        const make = (id, label, style = ButtonStyle.Primary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
        if (section === "verification") {
          return interaction.update(setupSubmenu("Verifizierung", "Wähle eine Einstellung aus. Jede Aktion öffnet die nächste Auswahl.", [
            make("setup:verification_role", "Verifizierungsrollen wählen"),
            make("setup:verification_codes", "Eigene Verifizierungscodes festlegen", ButtonStyle.Secondary),
            make("setup:verification_toggle_code_display", `Code oben anzeigen: ${(getGuildConfig(interaction.guildId).verification.showCode !== false) ? "AN" : "AUS"}`, ButtonStyle.Secondary),
            make("setup:verification_toggle_dm", `Code per DM senden: ${getGuildConfig(interaction.guildId).verification.sendCodeDM === true ? "AN" : "AUS"}`, ButtonStyle.Secondary),
            make("setup:verification_channel", "Verifizierungskanal wählen"),
            make("setup:verification_text", "Verifizierungstext bearbeiten", ButtonStyle.Secondary),
            make("setup:verification_success_message", "Erfolgsnachricht bearbeiten", ButtonStyle.Secondary),
            make("setup:verification_modal_text", "Code-Eingabefenster bearbeiten", ButtonStyle.Secondary),
            make("setup:verification_image_help", "Bild hinzufügen", ButtonStyle.Secondary),
            make("setup:verification_publish", "Nachricht veröffentlichen", ButtonStyle.Success)
          ]));
        }
        if (section === "welcome" || section === "leave") {
          const type = section;
          const buttons = [
            make("setup:welcome_leave_channel:" + type, "Kanal auswählen"),
            make("setup:welcome_leave_text:" + type, "Nachricht bearbeiten", ButtonStyle.Secondary),
            make("setup:welcome_leave_image:" + type, "Bild hinzufügen", ButtonStyle.Secondary),
            make("setup:welcome_leave_remove:" + type, "Nachricht entfernen", ButtonStyle.Danger)
          ];
          return interaction.update(setupSubmenu(
            type === "welcome" ? "Willkommensnachricht bearbeiten" : "Verlassensnachricht bearbeiten",
            "Hier kannst du den Kanal auswählen, den Nachrichtentext mit [User] bearbeiten, ein Bild hinzufügen oder die Nachricht deaktivieren.",
            buttons
          ));
        }
        // Alter Menüpunkt bleibt als Rückwärtskompatibilität erhalten.
        if (section === "welcome" || section === "leave") {
          const type = section;
          const buttons = [
            make("setup:welcome_leave_channel:" + type, "Kanal auswählen"),
            make("setup:welcome_leave_text:" + type, "Nachricht bearbeiten", ButtonStyle.Secondary),
            make("setup:welcome_leave_image:" + type, "Bild hinzufügen", ButtonStyle.Secondary),
            make("setup:welcome_leave_remove:" + type, "Nachricht entfernen", ButtonStyle.Danger)
          ];
          return interaction.update(setupSubmenu(
            type === "welcome" ? "Willkommensnachricht bearbeiten" : "Verlassensnachricht bearbeiten",
            "Hier kannst du den Kanal festlegen, den Nachrichtentext mit [User] bearbeiten, ein Bild hinzufügen oder die Nachricht deaktivieren.",
            buttons
          ));
        }
        if (section === "welcome_leave") {
          return interaction.update(setupSubmenu("Willkommen & Verlassen", "Wähle aus, ob du die Willkommens- oder Verlassensnachricht bearbeiten möchtest.", [
            new ButtonBuilder().setCustomId("setup:welcome_leave:welcome").setLabel("Willkommensnachricht").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId("setup:welcome_leave:leave").setLabel("Verlassensnachricht").setStyle(ButtonStyle.Secondary)
          ]));
        }
        if (section === "rp") {
          const rp = getGuildConfig(interaction.guildId).rp;
          return interaction.update(setupSubmenu("RP-Steuerung einrichten",
            "Lege zwei getrennte Kanäle fest: einen für das Button-Panel und einen für das Status-Embed. Lade je ein GIF für RP-Start und RP-Stop hoch und veröffentliche danach das Panel.",
            [
              make("setup:rp:panel_channel", "Kanal für RP-Buttons wählen"),
              make("setup:rp:status_channel", "Kanal für Status-Embed wählen"),
              make("setup:rp:role_one", "Rolle 1 für RP-Start-Ping wählen", ButtonStyle.Secondary),
              make("setup:rp:role_two", "Rolle 2 für RP-Start-Ping wählen", ButtonStyle.Secondary),
              make("setup:rp:start_gif", "GIF für RP-Start hinzufügen", ButtonStyle.Secondary),
              make("setup:rp:stop_gif", "GIF für RP-Stop hinzufügen", ButtonStyle.Secondary),
              make("setup:rp:start_text", "RP-Start-Text bearbeiten", ButtonStyle.Secondary),
              make("setup:rp:stop_text", "RP-Stop-Text bearbeiten", ButtonStyle.Secondary),
              make("setup:rp:publish", "RP-Button-Panel senden", ButtonStyle.Success)
            ]));
        }
        if (section === "logs") {
          return interaction.update(setupSubmenu("Log-Einstellungen", "Wähle aus, für welche Ereignisse du einen eigenen Log-Kanal festlegen möchtest.", [
            make("setup:logcat:verification", "Verifizierungslogs"),
            make("setup:logcat:commands", "Command-Logs"),
            make("setup:logcat:moderation", "Moderationslogs"),
            make("setup:logcat:members", "Join-/Leave-Logs"),
            make("setup:logcat:rp", "Stop/Start Logs"),
            make("setup:logcat:setup", "Setup-Änderungslogs"),
            make("setup:logcat:general", "Allgemeiner Log-Kanal", ButtonStyle.Secondary),
            make("setup:logcat:remove", "Log-Kanal entfernen", ButtonStyle.Danger)
          ]));
        }
        if (section === "commands") {
          const editableCommands = commands.map(command => command.name).filter(name => name !== "setup");
          return interaction.update(setupSubmenu(
            "Befehlsrechte",
            "Wähle einen Slash-Command aus, um festzulegen, welche Rollen ihn verwenden dürfen. Wenn keine Rolle ausgewählt ist, ist der Befehl für alle Mitglieder freigegeben. Server-Administratoren behalten immer Zugriff. /setup bleibt aus Sicherheitsgründen Administratoren vorbehalten.",
            editableCommands.map(name => make(`setup:command:${name}`, `/${name}`))
          ));
        }
        if (section === "moderation") {
          return interaction.update(setupSubmenu("Moderation", "Wähle aus, welche Moderationseinstellung du bearbeiten möchtest.", [
            make("setup:moderation_templates", "Moderations-DMs bearbeiten"),
            make("setup:invite_url", "Server-Einladungslink setzen", ButtonStyle.Secondary)
          ]));
        }
        if (section === "teamlist") {
          const teamListConfig = getGuildConfig(interaction.guildId).teamList;
          const selectedCount = (teamListConfig.roleIds || []).filter(id => interaction.guild.roles.cache.has(id)).length;
          const appearance = teamListConfig.appearance || {};
          return interaction.update(setupSubmenu("Teamliste – Einstellungen", "**Ausgewählte Rollen:** " + selectedCount + "/25\n**Titel:** " + (appearance.title || "DRP | Teamliste") + "\n**Farbe:** " + (appearance.color || "#5865F2") + "\n**Bild/GIF:** " + ((appearance.imageUrl || teamListConfig.imageUrl) ? "Eingerichtet" : "Nicht eingerichtet") + "\n\nWähle nur die Rollen aus. Die Liste sortiert sie automatisch von oben nach unten nach der Discord-Rollen-Hierarchie.", [
            make("setup:teamlist:configure", "Rollen auswählen", ButtonStyle.Success),
            make("setup:teamlist:appearance", "Aussehen bearbeiten", ButtonStyle.Primary),
            make("setup:teamlist:gif_upload", "GIF-Datei auswählen", ButtonStyle.Secondary),
            make("setup:teamlist:publish", "Teamliste veröffentlichen", ButtonStyle.Success)
          ]));
        }
        if (section === "server") {
          return interaction.update(setupSubmenu("Server-Einstellungen", "Allgemeine Einstellungen für diesen Discord-Server.", [
            make("setup:invite_url", "Server-Einladungslink setzen")
          ]));
        }
      }
      if (interaction.customId.startsWith("setup:welcome_leave:")) {
        const type = interaction.customId.split(":")[2];
        if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
        const buttons = [
          make("setup:welcome_leave_channel:" + type, "Kanal auswählen"),
          make("setup:welcome_leave_text:" + type, "Nachricht bearbeiten", ButtonStyle.Secondary),
          make("setup:welcome_leave_image:" + type, "Bild hinzufügen", ButtonStyle.Secondary),
          make("setup:welcome_leave_remove:" + type, "Nachricht entfernen", ButtonStyle.Danger)
        ];
        return interaction.update(setupSubmenu(type === "welcome" ? "Willkommensnachricht" : "Verlassensnachricht", "Wähle einen Kanal, bearbeite den Text mit [User], füge ein Bild unten hinzu oder deaktiviere die Nachricht.", buttons));
      }
      if (interaction.customId.startsWith("setup:welcome_leave_channel:")) {
        const type = interaction.customId.split(":")[2];
        if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
        const menu = new ChannelSelectMenuBuilder()
          .setCustomId("setup:welcome_leave_channel_select:" + type)
          .setPlaceholder(type === "welcome" ? "Willkommenskanal auswählen" : "Verlassenskanal auswählen")
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return respondToInteraction(interaction, { content: "Wähle den Kanal für diese Nachricht aus.", components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
      }
      if (interaction.customId.startsWith("setup:welcome_leave_text:")) {
        const type = interaction.customId.split(":")[2];
        if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
        const current = getGuildConfig(interaction.guildId).welcomeLeave[type].message || "";
        const modal = new ModalBuilder().setCustomId("setup:welcome_leave_text_modal:" + type).setTitle(type === "welcome" ? "Willkommensnachricht" : "Verlassensnachricht");
        const input = new TextInputBuilder().setCustomId("message").setLabel("Nachricht – [User] pingt das Mitglied").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800).setValue(current.slice(0, 1800));
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }
      if (interaction.customId.startsWith("setup:welcome_leave_image:")) {
        const type = interaction.customId.split(":")[2];
        if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
        const upload = new FileUploadBuilder().setCustomId("welcome_leave_image_file").setMinValues(1).setMaxValues(1).setFileTypes("image");
        const uploadLabel = new LabelBuilder().setLabel("Bilddatei auswählen").setDescription("Das Bild wird unten im Embed angezeigt.").setFileUploadComponent(upload);
        const modal = new ModalBuilder().setCustomId("setup:welcome_leave_image_modal:" + type).setTitle(type === "welcome" ? "Willkommensbild hinzufügen" : "Verlassensbild hinzufügen").addLabelComponents(uploadLabel);
        return interaction.showModal(modal);
      }
      if (interaction.customId.startsWith("setup:welcome_leave_remove:")) {
        const type = interaction.customId.split(":")[2];
        if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
        const item = getGuildConfig(interaction.guildId).welcomeLeave[type];
        delete item.channelId;
        delete item.imageUrl;
        item.message = type === "welcome" ? "Willkommen [User] auf unserem Server!" : "[User] hat den Server verlassen.";
        saveConfig();
        await logSetupChange(interaction.guild, interaction.user, type === "welcome" ? "Willkommensnachricht" : "Verlassensnachricht", "deaktiviert und zurückgesetzt");
        return interaction.update({ content: type === "welcome" ? "Die Willkommensnachricht wurde deaktiviert und entfernt." : "Die Verlassensnachricht wurde deaktiviert und entfernt.", embeds: [], components: [] });
      }

      if (interaction.customId.startsWith("setup:rp:")) {
        if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen die RP-Steuerung einrichten.", flags: MessageFlags.Ephemeral });
        const action = interaction.customId.split(":")[2];
        if (action === "panel_channel" || action === "status_channel") {
          const menu = new ChannelSelectMenuBuilder()
            .setCustomId("setup:rp_channel_select:" + action)
            .setPlaceholder(action === "panel_channel" ? "Kanal für RP-Buttons auswählen" : "Kanal für RP-Status-Embed auswählen")
            .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setMinValues(1).setMaxValues(1);
          return respondToInteraction(interaction, { content: "Wähle den gewünschten Kanal aus.", components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
        }
        if (action === "role_one" || action === "role_two") {
          const menu = new RoleSelectMenuBuilder()
            .setCustomId("setup:rp_role_select:" + action)
            .setPlaceholder(action === "role_one" ? "Erste Ping-Rolle auswählen" : "Zweite Ping-Rolle auswählen")
            .setMinValues(1).setMaxValues(1);
          return respondToInteraction(interaction, { content: "Wähle die Rolle aus, die bei RP-Start gepingt werden soll.", components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
        }
        if (action === "start_gif" || action === "stop_gif") {
          const field = action === "start_gif" ? "rp_start_gif" : "rp_stop_gif";
          const upload = new FileUploadBuilder().setCustomId(field).setMinValues(1).setMaxValues(1).setFileTypes("image");
          const label = new LabelBuilder().setLabel("GIF-Datei auswählen").setDescription("Wähle ein animiertes GIF von deinem Gerät aus.").setFileUploadComponent(upload);
          const modal = new ModalBuilder().setCustomId("setup:rp_gif_modal:" + action).setTitle(action === "start_gif" ? "RP-Start-GIF" : "RP-Stop-GIF").addLabelComponents(label);
          return interaction.showModal(modal);
        }
        if (action === "start_text" || action === "stop_text") {
          const field = action === "start_text" ? "startText" : "stopText";
          const modal = new ModalBuilder().setCustomId("setup:rp_text_modal:" + field).setTitle(action === "start_text" ? "RP-Start-Text" : "RP-Stop-Text");
          const input = new TextInputBuilder().setCustomId("rp_text").setLabel("Text im Status-Embed").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800).setValue((getGuildConfig(interaction.guildId).rp[field] || "").slice(0,1800));
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          return interaction.showModal(modal);
        }
        if (action === "publish") {
          const rp = getGuildConfig(interaction.guildId).rp;
          if (!rp.panelChannelId || !rp.statusChannelId) return respondToInteraction(interaction, { content: "Bitte wähle zuerst sowohl den Kanal für die RP-Buttons als auch den Status-Embed-Kanal aus.", flags: MessageFlags.Ephemeral });
          const channel = await interaction.guild.channels.fetch(rp.panelChannelId).catch(() => null);
          if (!channel || !channel.isTextBased() || !channel.isSendable()) return respondToInteraction(interaction, { content: "Der RP-Button-Kanal ist nicht verfügbar.", flags: MessageFlags.Ephemeral });
          // Beim Veröffentlichen direkt einen bearbeitbaren Offline-Status im Status-Kanal anlegen.
          await publishRPStatus(interaction.guild, "offline");
          const panelEmbed = new EmbedBuilder().setColor(0x5865F2).setTitle("Roleplay-Steuerung").setDescription("Nutze die Buttons, um das Roleplay zu starten oder zu beenden. Bei RP Start und RP Stop wird die vorherige Statusnachricht gelöscht und eine neue gesendet.");
          const buttons = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("rp:control:start").setLabel("RP Start").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId("rp:control:stop").setLabel("RP Stop").setStyle(ButtonStyle.Danger)
          );
          const sent = await channel.send({ embeds: [panelEmbed], components: [buttons] });
          rp.panelMessageId = sent.id;
          saveConfig();
          await logSetupChange(interaction.guild, interaction.user, "RP-Button-Panel", `veröffentlicht in <#${channel.id}>`);
          return respondToInteraction(interaction, { content: "Das RP-Button-Panel wurde in " + channel.toString() + " gesendet.", flags: MessageFlags.Ephemeral });
        }
      }
      if (interaction.customId.startsWith("setup:logcat:")) {
        const category = interaction.customId.split(":")[2];
        if (category === "remove") {
          const config = getGuildConfig(interaction.guildId);
          delete config.logChannelId;
          delete config.logChannels;
          saveConfig();
          await logSetupChange(interaction.guild, interaction.user, "Log-Kanäle", "alle entfernt");
          return interaction.update({ content: "Alle gespeicherten Log-Kanäle wurden entfernt.", embeds: [], components: [] });
        }
        const names = { verification: "Verifizierungslogs", commands: "Command-Logs", moderation: "Moderationslogs", members: "Join-/Leave-Logs", rp: "Stop/Start Logs", setup: "Setup-Änderungslogs", general: "Allgemeine Logs" };
        const menu = new ChannelSelectMenuBuilder()
          .setCustomId(`setup:log_channel_select:${category}`)
          .setPlaceholder(`Kanal für ${names[category] || "Logs"} auswählen`)
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return interaction.update({
          content: `Wähle den Textkanal für **${names[category] || "Logs"}** aus. Diese Auswahl betrifft nur diese Log-Art.`,
          embeds: [], components: [new ActionRowBuilder().addComponents(menu), new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("setup:back").setLabel("Zurück zum Hauptmenü").setStyle(ButtonStyle.Secondary)
          )]
        });
      }

      if (interaction.customId.startsWith("setup:command:")) {
        const commandName = interaction.customId.split(":")[2];
        if (!commands.some(command => command.name === commandName) || commandName === "setup") return respondToInteraction(interaction, { content: "Unbekannter oder nicht bearbeitbarer Befehl.", flags: MessageFlags.Ephemeral });
        const key = `${interaction.guildId}:${interaction.user.id}:${commandName}`;
        const saved = getGuildConfig(interaction.guildId).commandRoles[commandName] || [];
        setupRoleDrafts.set(key, [...saved]);
        return interaction.update(roleSettingsPanel(interaction.guild, commandName, saved));
      }
      if (interaction.customId.startsWith("setup:role_save:")) {
        const commandName = interaction.customId.split(":")[2];
        if (!commands.some(command => command.name === commandName) || commandName === "setup") return respondToInteraction(interaction, { content: "Unbekannter oder nicht bearbeitbarer Befehl.", flags: MessageFlags.Ephemeral });
        const key = `${interaction.guildId}:${interaction.user.id}:${commandName}`;
        const selected = setupRoleDrafts.get(key) || [];
        getGuildConfig(interaction.guildId).commandRoles[commandName] = [...selected];
        saveConfig();
        await logSetupChange(interaction.guild, interaction.user, `Berechtigungen für /${commandName}`, selected.length ? selected.map(id => `<@&${id}>`).join(", ") : "für alle freigegeben");
        setupRoleDrafts.delete(key);
        return interaction.update({ content: `Gespeichert! **/${commandName}** dürfen folgende Rollen verwenden:\n${selected.length ? selected.map(id => `• <@&${id}>`).join("\n") : "Keine Rollen ausgewählt – der Befehl ist für alle verfügbar."}\n\nServer-Administratoren behalten immer Zugriff.`, embeds: [], components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("setup:menu:commands").setLabel("Zurück zu Befehlen").setStyle(ButtonStyle.Secondary))] });
      }
      if (interaction.customId.startsWith("setup:role_reset:")) {
        const commandName = interaction.customId.split(":")[2];
        if (!commands.some(command => command.name === commandName) || commandName === "setup") return respondToInteraction(interaction, { content: "Unbekannter oder nicht bearbeitbarer Befehl.", flags: MessageFlags.Ephemeral });
        const key = `${interaction.guildId}:${interaction.user.id}:${commandName}`;
        setupRoleDrafts.set(key, []);
        return interaction.update(roleSettingsPanel(interaction.guild, commandName, []));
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
        return respondToInteraction(interaction, {
          content: currentRoles.length
            ? `Wähle die Rollen aus, die **/${commandName}** verwenden dürfen.`
            : `Für **/${commandName}** sind aktuell keine Rollen eingeschränkt. Wähle die erlaubten Rollen aus.`,
          components: [row],
          flags: MessageFlags.Ephemeral
        });
      }

      if (interaction.customId === "setup:reset_embed" || interaction.customId === "setup:reset_dm") {
        const commandName = interaction.customId === "setup:reset_dm" ? "dm" : "embed";
        delete getGuildConfig(interaction.guildId).commandRoles[commandName];
        saveConfig();
        return respondToInteraction(interaction, {
          content: `Die Rechte für **/${commandName}** wurden zurückgesetzt. Der Befehl ist wieder für alle Mitglieder verfügbar. Administratoren haben immer Zugriff.`,
          flags: MessageFlags.Ephemeral
        });
      }

      if (interaction.customId === "setup:set_log_channel") {
        const menu = new ChannelSelectMenuBuilder()
          .setCustomId("setup:log_channel")
          .setPlaceholder("Allgemeinen Log-Kanal auswählen")
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return respondToInteraction(interaction, { content: "Wähle den allgemeinen Log-Kanal aus.", components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
      }

      if (interaction.customId === "setup:verification_toggle_code_display" || interaction.customId === "setup:verification_toggle_dm") {
        const verification = getGuildConfig(interaction.guildId).verification;
        const isDMSetting = interaction.customId === "setup:verification_toggle_dm";
        if (isDMSetting) {
          // DM-Einstellung ausschließlich über diesen Button ändern.
          verification.sendCodeDM = verification.sendCodeDM !== true;
        } else {
          // Anzeige im Eingabefenster unabhängig von der DM-Einstellung ändern.
          verification.showCode = verification.showCode === false;
        }
        saveConfig();
        const enabled = isDMSetting ? verification.sendCodeDM === true : verification.showCode !== false;
        await logSetupChange(interaction.guild, interaction.user, isDMSetting ? "Verifizierungscode per DM senden" : "Code oben im Verifizierungsfenster anzeigen", enabled ? "true" : "false");
        const make = (id, label, style = ButtonStyle.Primary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
        return interaction.update(setupSubmenu("Verifizierung", `${isDMSetting ? "Code per DM senden" : "Code oben anzeigen"} ist jetzt **${enabled ? "AN" : "AUS"}**.`, [
          make("setup:verification_role", "Verifizierungsrollen wählen"),
          make("setup:verification_codes", "Eigene Verifizierungscodes festlegen", ButtonStyle.Secondary),
          make("setup:verification_toggle_code_display", `Code oben anzeigen: ${verification.showCode !== false ? "AN" : "AUS"}`, ButtonStyle.Secondary),
          make("setup:verification_toggle_dm", `Code per DM senden: ${verification.sendCodeDM === true ? "AN" : "AUS"}`, ButtonStyle.Secondary),
          make("setup:verification_channel", "Verifizierungskanal wählen"),
          make("setup:verification_text", "Verifizierungstext bearbeiten", ButtonStyle.Secondary),
          make("setup:verification_success_message", "Erfolgsnachricht bearbeiten", ButtonStyle.Secondary),
          make("setup:verification_image_help", "Bild hinzufügen", ButtonStyle.Secondary),
          make("setup:verification_publish", "Nachricht veröffentlichen", ButtonStyle.Success)
        ]));
      }
      if (interaction.customId === "setup:verification_codes") {
        const config = getGuildConfig(interaction.guildId).verification;
        const currentCodes = Array.isArray(config.codes) ? config.codes : [];
        const modal = new ModalBuilder().setCustomId("setup:verification_codes_modal").setTitle("Eigene Verifizierungscodes");
        const input = new TextInputBuilder()
          .setCustomId("codes")
          .setLabel("Bis zu 10 Codes, durch Kommas getrennt")
          .setPlaceholder("Habdjkse, hsnbkh, ...")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
          .setMaxLength(500)
          .setValue(currentCodes.join(", ").slice(0, 500));
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:verification_role") {
        const menu = new RoleSelectMenuBuilder()
          .setCustomId("setup:verification_role_select")
          .setPlaceholder("Eine oder mehrere Verifizierungsrollen auswählen")
          .setMinValues(1)
          .setMaxValues(25);
        return respondToInteraction(interaction, {
          content: "Wähle eine oder mehrere Rollen aus, die Mitglieder nach erfolgreicher Verifizierung erhalten. Der Bot benötigt **Rollen verwalten** und seine höchste Rolle muss über allen ausgewählten Rollen stehen.",
          components: [new ActionRowBuilder().addComponents(menu)],
          flags: MessageFlags.Ephemeral
        });
      }
      if (interaction.customId === "setup:verification_channel") {
        const menu = new ChannelSelectMenuBuilder()
          .setCustomId("setup:verification_channel_select")
          .setPlaceholder("Verifizierungskanal auswählen")
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1)
          .setMaxValues(1);
        return respondToInteraction(interaction, {
          content: "Wähle den Kanal, in dem die Verifizierungsnachricht erscheinen soll.",
          components: [new ActionRowBuilder().addComponents(menu)],
          flags: MessageFlags.Ephemeral
        });
      }
      if (interaction.customId === "setup:verification_image_help" || interaction.customId === "setup:verification_image_modal") {
        const upload = new FileUploadBuilder()
          .setCustomId("verification_image_file")
          .setMinValues(1)
          .setMaxValues(1)
          .setFileTypes("image");
        const uploadLabel = new LabelBuilder()
          .setLabel("Bilddatei auswählen")
          .setDescription("Wähle ein Bild von deinem Gerät aus.")
          .setFileUploadComponent(upload);
        const modal = new ModalBuilder()
          .setCustomId("setup:verification_image_modal_submit")
          .setTitle("Verifizierungsbild hinzufügen")
          .addLabelComponents(uploadLabel);
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:verification_modal_text") {
        const config = getGuildConfig(interaction.guildId).verification;
        const modal = new ModalBuilder().setCustomId("setup:verification_modal_text_submit").setTitle("Code-Eingabefenster bearbeiten");
        const titleInput = new TextInputBuilder().setCustomId("modal_title").setLabel("Überschrift im Fenster").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(45).setValue((config.modalTitle || "Verifizierung").slice(0, 45));
        const labelInput = new TextInputBuilder().setCustomId("modal_label").setLabel("Text über dem Eingabefeld").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(45).setValue((config.modalInputLabel || "Gib deinen Verifizierungscode ein").slice(0, 45));
        const placeholderInput = new TextInputBuilder().setCustomId("modal_placeholder").setLabel("Platzhalter im Eingabefeld").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100).setValue((config.modalPlaceholder || "Dein Verifizierungscode").slice(0, 100));
        modal.addComponents(new ActionRowBuilder().addComponents(titleInput), new ActionRowBuilder().addComponents(labelInput), new ActionRowBuilder().addComponents(placeholderInput));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:verification_success_message") {
        const config = getGuildConfig(interaction.guildId).verification;
        const modal = new ModalBuilder()
          .setCustomId("setup:verification_success_message_modal")
          .setTitle("Erfolgsnachricht bearbeiten");
        const input = new TextInputBuilder()
          .setCustomId("success_message")
          .setLabel("Nachricht (max. 2000 Zeichen)")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(2000)
          .setValue((config.successMessage || "Erfolgreich verifiziert! Du hast folgende Rollen erhalten:\\n{roles}").slice(0, 2000));
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:verification_text") {
        const config = getGuildConfig(interaction.guildId).verification;
        const modal = new ModalBuilder().setCustomId("setup:verification_text_modal").setTitle("Verifizierungstext bearbeiten");
        const input = new TextInputBuilder().setCustomId("message").setLabel("Text der Verifizierungsnachricht").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(3500).setValue((config.message || "").slice(0, 3500));
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:verification_publish") {
        const config = getGuildConfig(interaction.guildId).verification;
        const verificationRoleIds = getVerificationRoleIds(config);
        if (verificationRoleIds.length === 0 || !config.channelId) {
          return respondToInteraction(interaction, { content: "Bitte wähle zuerst mindestens eine Verifizierungsrolle und einen Verifizierungskanal aus.", flags: MessageFlags.Ephemeral });
        }
        const channel = await interaction.guild.channels.fetch(config.channelId).catch(() => null);
        const roles = verificationRoleIds.map(roleId => interaction.guild.roles.cache.get(roleId)).filter(Boolean);
        if (!channel || !channel.isTextBased() || !channel.isSendable()) {
          return respondToInteraction(interaction, { content: "Der gespeicherte Verifizierungskanal ist nicht verfügbar oder der Bot kann dort nicht schreiben.", flags: MessageFlags.Ephemeral });
        }
        if (roles.length !== verificationRoleIds.length) return respondToInteraction(interaction, { content: "Mindestens eine gespeicherte Verifizierungsrolle existiert nicht mehr. Wähle die Rollen erneut aus.", flags: MessageFlags.Ephemeral });
        const verifyEmbed = new EmbedBuilder()
          .setColor(0x2ECC71)
          .setTitle("Server-Verifizierung")
          .setDescription(`${config.message || "Klicke auf den Button unten, um dich zu verifizieren und deine Serverrolle zu erhalten."}\n\n${Array.isArray(config.codes) && config.codes.length ? "Du erhältst einen der hinterlegten Verifizierungscodes. Gib ihn anschließend ein, um deine Rollen zu erhalten." : "Du erhältst einen zufälligen 10-stelligen Code aus Buchstaben und Zahlen. Gib ihn anschließend ein, um deine Rollen zu erhalten."}`)
          .setFooter({ text: interaction.guild.name });
        if (config.imageUrl) verifyEmbed.setImage(config.imageUrl);
        const verifyButton = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("verify:claim").setLabel("Verifizieren").setStyle(ButtonStyle.Success)
        );
        await channel.send({ embeds: [verifyEmbed], components: [verifyButton] });
        await logSetupChange(interaction.guild, interaction.user, "Verifizierungsnachricht", `veröffentlicht in <#${channel.id}>`);
        return respondToInteraction(interaction, { content: `Die Verifizierungsnachricht wurde in ${channel} veröffentlicht. Rollen: ${roles.map(role => `**${role.name}**`).join(", ")}.`, flags: MessageFlags.Ephemeral });
      }

      if (interaction.customId === "setup:moderation_templates") {
        const config = getGuildConfig(interaction.guildId);
        const modal = new ModalBuilder().setCustomId("setup:moderation_templates_modal").setTitle("Moderations-DM-Texte bearbeiten");
        for (const key of ["kick", "softkick", "ban", "timeout", "timeout_end"]) {
          const labels = {kick:"Kick-Nachricht",softkick:"Softkick-Nachricht",ban:"Ban-Nachricht",timeout:"Timeout-Nachricht",timeout_end:"Timeout-Ende / Aufhebung"};
          const input = new TextInputBuilder().setCustomId(key).setLabel(labels[key]).setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800).setValue((config.moderationMessages[key] || DEFAULT_MODERATION_MESSAGES[key]).slice(0,1800));
          modal.addComponents(new ActionRowBuilder().addComponents(input));
        }
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:invite_url") {
        const modal = new ModalBuilder().setCustomId("setup:invite_url_modal").setTitle("Server-Einladungslink");
        const input = new TextInputBuilder().setCustomId("invite").setLabel("Einladungslink (leer = entfernen)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(200);
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "setup:remove_log_channel") {
        delete getGuildConfig(interaction.guildId).logChannelId;
        saveConfig();
        return respondToInteraction(interaction, {
          content: "Der Log-Kanal wurde entfernt. Es werden keine Logs mehr in Discord gesendet.",
          flags: MessageFlags.Ephemeral
        });
      }
    }

    if (interaction.isModalSubmit() && interaction.customId === "setup:verification_codes_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const raw = interaction.fields.getTextInputValue("codes").trim();
      const codes = raw ? raw.split(/[,;\n]/).map(code => code.trim()).filter(Boolean) : [];
      if (codes.length > 10) return respondToInteraction(interaction, { content: "Du kannst maximal 10 eigene Verifizierungscodes festlegen.", flags: MessageFlags.Ephemeral });
      if (codes.some(code => !/^[A-Za-z0-9]{1,32}$/.test(code))) return respondToInteraction(interaction, { content: "Jeder Code darf nur aus 1–32 Buchstaben oder Zahlen bestehen. Trenne die Codes mit Kommas oder Zeilenumbrüchen.", flags: MessageFlags.Ephemeral });
      const uniqueCodes = [...new Set(codes.map(code => code.toUpperCase()))].map(normalized => codes.find(code => code.toUpperCase() === normalized));
      if (uniqueCodes.length !== codes.length) return respondToInteraction(interaction, { content: "Jeder Verifizierungscode muss einzigartig sein. Entferne doppelte Codes.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).verification.codes = uniqueCodes;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Eigene Verifizierungscodes", uniqueCodes.length ? `Codes: ${uniqueCodes.join(", ")}` : "entfernt – zufällige Codes aktiviert");
      return respondToInteraction(interaction, { content: uniqueCodes.length ? `Eigene Verifizierungscodes gespeichert.\n**Codes:** ${uniqueCodes.join(", ")}\nBei jeder Verifizierung wird einer dieser Codes zufällig ausgewählt.` : "Eigene Codes entfernt. Ab jetzt wird wieder automatisch ein zufälliger 10-stelliger Code erstellt.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId === "setup:verification_image_modal_submit") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const uploadedFiles = interaction.fields.getUploadedFiles("verification_image_file");
      const image = uploadedFiles?.first();
      if (!image) return respondToInteraction(interaction, { content: "Du hast keine Bilddatei ausgewählt.", flags: MessageFlags.Ephemeral });
      if (!image.contentType?.startsWith("image/")) return respondToInteraction(interaction, { content: "Bitte wähle eine Bilddatei aus.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).verification.imageUrl = image.url;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Verifizierungsbild", "Bild aktualisiert");
      return respondToInteraction(interaction, { content: "Bilddatei gespeichert. Klicke im Setup auf „Nachricht veröffentlichen“, damit sie angezeigt wird.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("setup:welcome_leave_text_modal:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const type = interaction.customId.split(":")[2];
      if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).welcomeLeave[type].message = interaction.fields.getTextInputValue("message");
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, type === "welcome" ? "Willkommensnachricht" : "Verlassensnachricht", "Text geändert");
      return respondToInteraction(interaction, { content: "Nachricht gespeichert. [User] pingt das Mitglied.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("setup:rp_gif_modal:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const action = interaction.customId.split(":")[2];
      const fieldId = action === "start_gif" ? "rp_start_gif" : action === "stop_gif" ? "rp_stop_gif" : null;
      if (!fieldId) return respondToInteraction(interaction, { content: "Unbekannte GIF-Auswahl.", flags: MessageFlags.Ephemeral });
      const file = interaction.fields.getUploadedFiles(fieldId)?.first();
      if (!file || !file.contentType?.startsWith("image/")) return respondToInteraction(interaction, { content: "Bitte lade eine GIF-Bilddatei hoch.", flags: MessageFlags.Ephemeral });
      if (!file.name?.toLowerCase().endsWith(".gif")) return respondToInteraction(interaction, { content: "Bitte lade eine Datei mit der Endung .gif hoch.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).rp[action === "start_gif" ? "startGifUrl" : "stopGifUrl"] = file.url;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, action === "start_gif" ? "RP-Start-GIF" : "RP-Stop-GIF", "GIF aktualisiert");
      return respondToInteraction(interaction, { content: action === "start_gif" ? "RP-Start-GIF gespeichert." : "RP-Stop-GIF gespeichert.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith("setup:rp_text_modal:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const field = interaction.customId.split(":")[2];
      if (!["startText", "stopText"].includes(field)) return respondToInteraction(interaction, { content: "Unbekannte RP-Text-Einstellung.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).rp[field] = interaction.fields.getTextInputValue("rp_text");
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, field === "startText" ? "RP-Start-Text" : "RP-Stop-Text", "Text geändert");
      return respondToInteraction(interaction, { content: "RP-Status-Text gespeichert.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("setup:welcome_leave_image_modal:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const type = interaction.customId.split(":")[2];
      if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
      const uploadedFiles = interaction.fields.getUploadedFiles("welcome_leave_image_file");
      const image = uploadedFiles?.first();
      if (!image) return respondToInteraction(interaction, { content: "Du hast keine Bilddatei ausgewählt.", flags: MessageFlags.Ephemeral });
      if (!image.contentType?.startsWith("image/")) return respondToInteraction(interaction, { content: "Bitte wähle eine Bilddatei aus.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).welcomeLeave[type].imageUrl = image.url;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, type === "welcome" ? "Willkommensbild" : "Verlassensbild", "Bild aktualisiert");
      return respondToInteraction(interaction, { content: "Bild gespeichert. Es wird unten im Embed angezeigt.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId === "setup:verification_modal_text_submit") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId).verification;
      config.modalTitle = interaction.fields.getTextInputValue("modal_title").trim();
      config.modalInputLabel = interaction.fields.getTextInputValue("modal_label").trim();
      config.modalPlaceholder = interaction.fields.getTextInputValue("modal_placeholder").trim();
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Code-Eingabefenster", "Überschrift, Feldtext und Platzhalter angepasst");
      return respondToInteraction(interaction, { content: "Die Texte im Code-Eingabefenster wurden gespeichert. Die Änderung gilt ab sofort für neue Verifizierungen.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.isModalSubmit() && interaction.customId === "setup:verification_success_message_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId).verification;
      config.successMessage = interaction.fields.getTextInputValue("success_message");
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Verifizierungs-Erfolgsnachricht", "Text angepasst");
      return respondToInteraction(interaction, { content: "Die Erfolgsnachricht wurde gespeichert. Sie wird Mitgliedern nach erfolgreicher Verifizierung nur privat angezeigt.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.isModalSubmit() && interaction.customId === "setup:verification_text_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).verification.message = interaction.fields.getTextInputValue("message");
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Verifizierungstext", "Text geändert");
      return respondToInteraction(interaction, { content: "Der Verifizierungstext wurde gespeichert. Veröffentliche die Nachricht erneut, damit die Änderung sichtbar wird.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.isModalSubmit() && interaction.customId === "setup:moderation_templates_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId);
      for (const key of ["kick", "softkick", "ban", "timeout", "timeout_end"]) config.moderationMessages[key] = interaction.fields.getTextInputValue(key);
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Moderations-DM-Vorlagen", "Vorlagen geändert");
      return respondToInteraction(interaction, { content: "DM-Vorlagen gespeichert. Platzhalter: {user}, {server}, {grund}, {dauer}, {ende}, {invite}, {status}.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.isModalSubmit() && interaction.customId === "setup:invite_url_modal") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const invite = interaction.fields.getTextInputValue("invite").trim();
      if (invite && !/^https:\/\/(discord\.gg\/|discord\.com\/invite\/)[A-Za-z0-9-]+$/.test(invite)) return respondToInteraction(interaction, { content: "Bitte einen gültigen Discord-Einladungslink eingeben.", flags: MessageFlags.Ephemeral });
      if (invite) getGuildConfig(interaction.guildId).inviteUrl = invite;
      else delete getGuildConfig(interaction.guildId).inviteUrl;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Server-Einladungslink", invite || "entfernt");
      return respondToInteraction(interaction, { content: invite ? "Einladungslink gespeichert." : "Einladungslink entfernt.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith("setup:welcome_leave_channel_select:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const type = interaction.customId.split(":")[2];
      if (!["welcome", "leave"].includes(type)) return respondToInteraction(interaction, { content: "Unbekannte Einstellung.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).welcomeLeave[type].channelId = interaction.values[0];
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, type === "welcome" ? "Willkommenskanal" : "Verlassenskanal", `<#${interaction.values[0]}>`);
      return interaction.update({ content: (type === "welcome" ? "Willkommenskanal" : "Verlassenskanal") + " gespeichert: <#" + interaction.values[0] + ">", embeds: [], components: [] });
    }

    if (interaction.isChannelSelectMenu() && interaction.customId === "setup:verification_channel_select") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).verification.channelId = interaction.values[0];
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Verifizierungskanal", `<#${interaction.values[0]}>`);
      const channel = interaction.guild.channels.cache.get(interaction.values[0]);
      return interaction.update({ content: `Verifizierungskanal gespeichert: ${channel || `<#${interaction.values[0]}>`}. Klicke anschließend in /setup auf „Nachricht veröffentlichen“.`, components: [] });
    }

    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith("setup:rp_channel_select:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const action = interaction.customId.split(":")[2];
      const field = action === "panel_channel" ? "panelChannelId" : action === "status_channel" ? "statusChannelId" : null;
      if (!field) return respondToInteraction(interaction, { content: "Unbekannte RP-Kanal-Auswahl.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).rp[field] = interaction.values[0];
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, field === "panelChannelId" ? "RP-Button-Kanal" : "RP-Status-Kanal", `<#${interaction.values[0]}>`);
      return interaction.update({ content: (field === "panelChannelId" ? "RP-Button-Kanal" : "RP-Status-Kanal") + " gespeichert: <#" + interaction.values[0] + ">", embeds: [], components: [] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "teamlist:roles_page_select") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const draftKey = `${interaction.guildId}:${interaction.user.id}`;
      const draft = new Set(teamListRoleDrafts.get(draftKey) || []);
      const allRoles = [...interaction.guild.roles.cache.values()].filter(role => role.id !== interaction.guildId).sort((a, b) => b.position - a.position || a.name.localeCompare(b.name, "de"));
      const page = Number(interaction.message.embeds[0]?.description?.match(/Seite (\d+)\//)?.[1] || 1) - 1;
      const pageRoleIds = allRoles.slice(page * 25, (page + 1) * 25).map(role => role.id);
      for (const id of pageRoleIds) draft.delete(id);
      for (const id of interaction.values) draft.add(id);
      teamListRoleDrafts.set(draftKey, [...draft]);
      return interaction.update(teamListRolePicker(interaction.guild, interaction.user.id, page));
    }
    if (interaction.isRoleSelectMenu() && interaction.customId === "teamlist:common_role") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId).teamList;
      config.commonRoleId = interaction.values[0] || null;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Teamliste: allgemeine Teamrolle", config.commonRoleId ? `<@&${config.commonRoleId}>` : "Entfernt");
      return interaction.update(setupSubmenu("Teamliste – Einstellungen", "Die allgemeine Teamrolle wurde gespeichert.", [new ButtonBuilder().setCustomId("setup:teamlist:configure").setLabel("Teamrollen zuordnen").setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId("setup:teamlist:commonrole").setLabel("Allgemeine Teamrolle").setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId("setup:teamlist:appearance").setLabel("Aussehen bearbeiten").setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId("setup:teamlist:publish").setLabel("Teamliste veröffentlichen").setStyle(ButtonStyle.Success)]));
    }
    if (interaction.isButton() && interaction.customId === "teamlist:image") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const modal = new ModalBuilder().setCustomId("teamlist:image_modal").setTitle("Bild oder GIF festlegen");
      const input = new TextInputBuilder().setCustomId("image_url").setLabel("Direkter Bild-/GIF-Link (https://...)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(1000).setPlaceholder("https://...");
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      return interaction.showModal(modal);
    }
    if (interaction.isButton() && interaction.customId === "teamlist:remove") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const position = interaction.message.embeds[0]?.description?.match(/\*\*Position:\*\* ([^\n]+)/)?.[1];
      if (position && TEAM_LIST_POSITIONS.includes(position)) { delete getGuildConfig(interaction.guildId).teamList.roles[position]; saveConfig(); }
      return interaction.update(teamListRolePicker(interaction.guild, position || TEAM_LIST_POSITIONS[0]));
    }
    if (interaction.isRoleSelectMenu() && interaction.customId.startsWith("setup:role_draft:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const commandName = interaction.customId.split(":")[2];
      if (!commands.some(command => command.name === commandName) || commandName === "setup") return respondToInteraction(interaction, { content: "Unbekannter oder nicht bearbeitbarer Befehl.", flags: MessageFlags.Ephemeral });
      const key = `${interaction.guildId}:${interaction.user.id}:${commandName}`;
      setupRoleDrafts.set(key, [...interaction.values]);
      return interaction.update(roleSettingsPanel(interaction.guild, commandName, interaction.values));
    }
    if (interaction.isRoleSelectMenu() && interaction.customId.startsWith("setup:rp_role_select:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const action = interaction.customId.split(":")[2];
      const field = action === "role_one" ? "startRoleOneId" : action === "role_two" ? "startRoleTwoId" : null;
      if (!field) return respondToInteraction(interaction, { content: "Unbekannte RP-Rollenauswahl.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).rp[field] = interaction.values[0];
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, field === "startRoleOneId" ? "RP-Start-Ping-Rolle 1" : "RP-Start-Ping-Rolle 2", `<@&${interaction.values[0]}>`);
      return interaction.update({ content: (field === "startRoleOneId" ? "Erste RP-Start-Ping-Rolle" : "Zweite RP-Start-Ping-Rolle") + " gespeichert: <@&" + interaction.values[0] + ">", components: [] });
    }

    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith("setup:log_channel_select:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen Log-Kanäle ändern.", flags: MessageFlags.Ephemeral });
      const category = interaction.customId.split(":")[2];
      const allowed = ["verification", "commands", "moderation", "members", "rp", "setup", "general"];
      if (!allowed.includes(category)) return respondToInteraction(interaction, { content: "Unbekannte Log-Kategorie.", flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId);
      if (!config.logChannels) config.logChannels = {};
      config.logChannels[category] = interaction.values[0];
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, `Log-Kanal: ${category}`, `<#${interaction.values[0]}>`);
      const names = { verification: "Verifizierungslogs", commands: "Command-Logs", moderation: "Moderationslogs", members: "Join-/Leave-Logs", rp: "Stop/Start Logs", setup: "Setup-Änderungslogs", general: "Allgemeine Logs" };
      return interaction.update({ content: `Kanal für **${names[category]}** gespeichert: <#${interaction.values[0]}>`, embeds: [], components: [] });
    }

    if (interaction.isChannelSelectMenu() && interaction.customId === "setup:log_channel") {
      if (!interaction.guild || !isServerAdmin(interaction)) {
        return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen den Log-Kanal ändern.", flags: MessageFlags.Ephemeral });
      }
      const logConfig = getGuildConfig(interaction.guildId);
      logConfig.logChannelId = interaction.values[0];
      if (!logConfig.logChannels) logConfig.logChannels = {};
      logConfig.logChannels.general = interaction.values[0];
      saveConfig();
      const selectedChannel = interaction.guild.channels.cache.get(interaction.values[0]);
      await interaction.update({
        content: `Der Log-Kanal wurde gespeichert: ${selectedChannel || "<#"+interaction.values[0]+">"}\nAb jetzt werden Command-Nutzungen und erkannte Kicks durch den Bot dort protokolliert.`,
        components: []
      });
      await sendLog(interaction.guild, logEmbed("Log-System aktiviert", `Der Log-Kanal wurde von ${interaction.user} eingerichtet.`, 0x2ECC71));
      return;
    }

    if (interaction.isRoleSelectMenu() && interaction.customId === "setup:verification_role_select") {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen das ändern.", flags: MessageFlags.Ephemeral });
      const roleIds = [...new Set(interaction.values)];
      const roles = roleIds.map(roleId => interaction.guild.roles.cache.get(roleId)).filter(Boolean);
      if (roles.length !== roleIds.length) return respondToInteraction(interaction, { content: "Mindestens eine ausgewählte Rolle wurde nicht gefunden.", flags: MessageFlags.Ephemeral });
      const verification = getGuildConfig(interaction.guildId).verification;
      verification.roleIds = roleIds;
      delete verification.roleId;
      saveConfig();
      await logSetupChange(interaction.guild, interaction.user, "Verifizierungsrollen", roles.map(role => `<@&${role.id}>`).join(", "));
      return interaction.update({ content: `Verifizierungsrollen gespeichert:\n${roles.map(role => `• **${role.name}**`).join("\n")}\n\nDer Bot benötigt „Rollen verwalten“ und muss in der Rollenliste über allen ausgewählten Rollen stehen.`, components: [] });
    }

    if (interaction.isRoleSelectMenu() && interaction.customId.startsWith("setup:role_draft:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen diese Einstellung ändern.", flags: MessageFlags.Ephemeral });
      const commandName = interaction.customId.split(":")[2];
      if (!commands.some(command => command.name === commandName) || commandName === "setup") return respondToInteraction(interaction, { content: "Unbekannter oder nicht bearbeitbarer Befehl.", flags: MessageFlags.Ephemeral });
      const key = `${interaction.guildId}:${interaction.user.id}:${commandName}`;
      setupRoleDrafts.set(key, [...interaction.values]);
      return interaction.update(roleSettingsPanel(interaction.guild, commandName, interaction.values));
    }

    if (interaction.isRoleSelectMenu() && interaction.customId.startsWith("setup:roles:")) {
      if (!interaction.guild || !isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen diese Einstellung ändern.", flags: MessageFlags.Ephemeral });
      const commandName = interaction.customId.split(":")[2];
      if (!commands.some(command => command.name === commandName) || commandName === "setup") return respondToInteraction(interaction, { content: "Unbekannter oder nicht bearbeitbarer Befehl.", flags: MessageFlags.Ephemeral });
      getGuildConfig(interaction.guildId).commandRoles[commandName] = interaction.values;
      saveConfig();
      return interaction.update({ content: `Die erlaubten Rollen für **/${commandName}** wurden gespeichert.`, components: [] });
    }

    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === "teamliste") {
      if (!isServerAdmin(interaction)) return respondToInteraction(interaction, { content: "Nur Server-Administratoren dürfen die Teamliste veröffentlichen.", flags: MessageFlags.Ephemeral });
      if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const config = getGuildConfig(interaction.guildId).teamList;
      const channel = interaction.options.getChannel("kanal") || interaction.channel;
      if (!channel?.isTextBased() || !channel.isSendable()) return interaction.editReply("Der Kanal kann keine Nachrichten empfangen.");
      const embed = await buildTeamListEmbed(interaction.guild);
      let previous = null;
      if (config.channelId && config.messageId) {
        const oldChannel = await interaction.guild.channels.fetch(config.channelId).catch(() => null);
        if (oldChannel?.isTextBased()) previous = await oldChannel.messages.fetch(config.messageId).catch(() => null);
      }
      if (previous && config.channelId === channel.id) await previous.edit({ embeds: [embed] });
      else { if (previous) await previous.delete().catch(() => null); previous = await channel.send({ embeds: [embed] }); }
      config.channelId = channel.id; config.messageId = previous.id; saveConfig();
      return interaction.editReply(`Teamliste wurde in ${channel} veröffentlicht und wird alle 10 Minuten aktualisiert.`);
    }

    // Einheitliche Rollenprüfung für alle ausführbaren Slash-Commands.
    // /setup selbst bleibt zusätzlich auf Server-Administratoren beschränkt.
    if (interaction.commandName !== "setup" && !hasCommandAccess(interaction, interaction.commandName)) {
      await logCommandResult(interaction, "VERWEIGERT", `Keine freigegebene Rolle für /${interaction.commandName}.`, 0xE74C3C);
      return respondToInteraction(interaction, { content: `Du hast keine Berechtigung, **/${interaction.commandName}** zu verwenden. Bitte wende dich an einen Server-Administrator.`, flags: MessageFlags.Ephemeral });
    }

    if (["giverole", "removerole"].includes(interaction.commandName)) {
      const adding = interaction.commandName === "giverole";
      const role = interaction.options.getRole("rolle", true);
      const targetUser = interaction.options.getUser("person");
      const allMembers = interaction.options.getBoolean("alle") === true;
      const actorMember = await interaction.guild.members.fetch(interaction.user.id);
      const botMember = interaction.guild.members.me;

      if (Boolean(targetUser) === allMembers) {
        return respondToInteraction(interaction, {
          content: "Wähle genau ein Ziel: entweder **person** für ein einzelnes Mitglied oder **alle: Ja** für @everyone.",
          flags: MessageFlags.Ephemeral
        });
      }
      if (role.id === interaction.guild.id) {
        return respondToInteraction(interaction, { content: "Die @everyone-Rolle selbst kann nicht vergeben oder entfernt werden. Wähle bitte eine andere Rolle.", flags: MessageFlags.Ephemeral });
      }
      if (!actorMember.permissions.has(PermissionFlagsBits.ManageRoles) && !actorMember.permissions.has(PermissionFlagsBits.Administrator)) {
        return respondToInteraction(interaction, { content: "Dir fehlt die Discord-Berechtigung **Rollen verwalten**.", flags: MessageFlags.Ephemeral });
      }
      if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return respondToInteraction(interaction, { content: "Dem Bot fehlt die Discord-Berechtigung **Rollen verwalten**.", flags: MessageFlags.Ephemeral });
      }
      if (!role.editable) {
        return respondToInteraction(interaction, { content: "Der Bot kann diese Rolle wegen seiner Rollen-Hierarchie nicht verwalten. Verschiebe seine Bot-Rolle über die gewünschte Rolle.", flags: MessageFlags.Ephemeral });
      }
      if (!actorMember.permissions.has(PermissionFlagsBits.Administrator) && actorMember.roles.highest.comparePositionTo(role) <= 0) {
        return respondToInteraction(interaction, { content: "Du kannst nur Rollen verwalten, die unter deiner höchsten Serverrolle liegen.", flags: MessageFlags.Ephemeral });
      }

      if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      if (!allMembers) {
        const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
        if (!member) return interaction.editReply("Dieses Mitglied wurde auf dem Server nicht gefunden.");
        if (adding) await member.roles.add(role, `/${interaction.commandName} durch ${interaction.user.tag}`);
        else await member.roles.remove(role, `/${interaction.commandName} durch ${interaction.user.tag}`);
        await logCommandResult(interaction, "ERFOLGREICH", `**Ziel:** ${member.user.tag}\n**Rolle:** ${role.name}\n**Aktion:** ${adding ? "vergeben" : "entfernt"}`, 0x2ECC71);
        return interaction.editReply(`Die Rolle **${role.name}** wurde ${adding ? "an" : "bei"} **${member.user.tag}** ${adding ? "vergeben" : "entfernt"}.`);
      }

      const members = await interaction.guild.members.fetch();
      let success = 0;
      let skipped = 0;
      let failed = 0;
      for (const member of members.values()) {
        if (member.user.bot || (adding ? member.roles.cache.has(role.id) : !member.roles.cache.has(role.id))) {
          skipped++;
          continue;
        }
        try {
          if (adding) await member.roles.add(role, `/${interaction.commandName} (@everyone) durch ${interaction.user.tag}`);
          else await member.roles.remove(role, `/${interaction.commandName} (@everyone) durch ${interaction.user.tag}`);
          success++;
        } catch (error) {
          failed++;
          console.error(`Rollenänderung für ${member.user.tag} fehlgeschlagen:`, error.message || error);
        }
      }
      await logCommandResult(interaction, failed ? "TEILWEISE ERFOLGREICH" : "ERFOLGREICH", `**Ziel:** @everyone (Bots ausgelassen)\n**Rolle:** ${role.name}\n**Erfolgreich:** ${success}\n**Übersprungen:** ${skipped}\n**Fehlgeschlagen:** ${failed}`, failed ? 0xF1C40F : 0x2ECC71);
      return interaction.editReply(`**@everyone – ${adding ? "Rolle vergeben" : "Rolle entfernt"}**\nRolle: **${role.name}**\nErfolgreich: **${success}**\nÜbersprungen: **${skipped}**\nFehlgeschlagen: **${failed}**\n\nBot-Konten wurden ausgelassen.`);
    }

    const moderationPermissions = {
      kick: PermissionFlagsBits.KickMembers,
      softkick: PermissionFlagsBits.KickMembers,
      ban: PermissionFlagsBits.BanMembers,
      timeout: PermissionFlagsBits.ModerateMembers,
      untimeout: PermissionFlagsBits.ModerateMembers
    };
    if (moderationPermissions[interaction.commandName]) {
      const commandName = interaction.commandName;
      const requiredPermission = moderationPermissions[commandName];
      // Die erlaubten Rollen werden zentral über /setup > Befehle geprüft.
      const targetUser = interaction.options.getUser("person");
      const reason = interaction.options.getString("grund") || "Kein Grund angegeben";
      if (targetUser.id === interaction.user.id || targetUser.id === client.user.id) {
        await logCommandResult(interaction, "VERWEIGERT", "Selbstmoderation oder Moderation des Bots ist nicht erlaubt.", 0xE74C3C);
        return respondToInteraction(interaction, { content: "Du kannst dich selbst oder den Bot nicht moderieren.", flags: MessageFlags.Ephemeral });
      }

      let targetMember;
      if (commandName !== "ban") {
        targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
        if (!targetMember) {
          await logCommandResult(interaction, "VERWEIGERT", "Das Zielmitglied ist nicht auf dem Server.", 0xE74C3C);
          return respondToInteraction(interaction, { content: "Dieses Mitglied wurde auf dem Server nicht gefunden.", flags: MessageFlags.Ephemeral });
        }
        if (!targetMember.moderatable && commandName !== "kick" && commandName !== "softkick") {
          await logCommandResult(interaction, "VERWEIGERT", "Das Zielmitglied kann aufgrund der Rollen-Hierarchie nicht moderiert werden.", 0xE74C3C);
          return respondToInteraction(interaction, { content: "Dieses Mitglied steht in der Rollen-Hierarchie über dem Bot oder kann nicht moderiert werden.", flags: MessageFlags.Ephemeral });
        }
        if ((commandName === "kick" || commandName === "softkick") && !targetMember.kickable) {
          await logCommandResult(interaction, "VERWEIGERT", "Das Zielmitglied kann aufgrund der Rollen-Hierarchie nicht gekickt werden.", 0xE74C3C);
          return respondToInteraction(interaction, { content: "Dieses Mitglied kann der Bot nicht kicken. Prüfe die Rollen-Hierarchie.", flags: MessageFlags.Ephemeral });
        }
      }

      try {
        if (commandName === "kick") {
          await sendModerationDM(targetUser, interaction.guild, "kick", { grund: reason });
          await targetMember.kick(reason);
        } else if (commandName === "softkick") {
          await sendModerationDM(targetUser, interaction.guild, "softkick", { grund: reason });
          await targetMember.kick(reason);
        } else if (commandName === "ban") {
          if (!interaction.guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers)) throw new Error("Dem Bot fehlt die Berechtigung Mitglieder bannen.");
          const banDuration = interaction.options.getString("dauer") || "permanent";
          const banDurations = {
            permanent: { label: "Permanent", milliseconds: null },
            "1d": { label: "1 Tag", milliseconds: 24 * 60 * 60 * 1000 },
            "7d": { label: "7 Tage", milliseconds: 7 * 24 * 60 * 60 * 1000 },
            "30d": { label: "30 Tage", milliseconds: 30 * 24 * 60 * 60 * 1000 }
          };
          const selectedDuration = banDurations[banDuration] || banDurations.permanent;
          await sendModerationDM(targetUser, interaction.guild, "ban", { grund: reason, dauer: selectedDuration.label });
          await interaction.guild.members.ban(targetUser.id, { reason });
          const config = getGuildConfig(interaction.guildId);
          if (!config.temporaryBans) config.temporaryBans = {};
          if (selectedDuration.milliseconds) {
            config.temporaryBans[targetUser.id] = {
              endAt: Date.now() + selectedDuration.milliseconds,
              durationLabel: selectedDuration.label
            };
          } else {
            delete config.temporaryBans[targetUser.id];
          }
          saveConfig();
        } else if (commandName === "timeout") {
          if (!targetMember.moderatable) throw new Error("Das Mitglied kann nicht in Timeout gesetzt werden (Rollen-Hierarchie).");
          const minutes = interaction.options.getInteger("minuten", true);
          const endAt = Date.now() + minutes * 60 * 1000;
          await targetMember.timeout(minutes * 60 * 1000, reason);
          const config = getGuildConfig(interaction.guildId);
          if (!config.timeoutNotifications) config.timeoutNotifications = {};
          config.timeoutNotifications[targetUser.id] = { endAt };
          saveConfig();
          await sendModerationDM(targetUser, interaction.guild, "timeout", { grund: reason, dauer: `${minutes} Minute(n)`, ende: new Date(endAt).toLocaleString("de-DE", { timeZone: "Europe/Berlin" }) });
        } else if (commandName === "untimeout") {
          if (!targetMember.moderatable) throw new Error("Der Timeout kann wegen der Rollen-Hierarchie nicht aufgehoben werden.");
          await targetMember.timeout(null, reason);
          await finishTimeoutNotification(interaction.guildId, targetUser.id, "von der Moderation aufgehoben");
        }
        await logCommandResult(interaction, "ERFOLGREICH", `**Ziel:** ${targetUser.tag} (${targetUser.id})\n**Grund:** ${reason}${commandName === "timeout" ? `\n**Dauer:** ${interaction.options.getInteger("minuten")} Minuten` : commandName === "ban" ? `\n**Dauer:** ${({ permanent: "Permanent", "1d": "1 Tag", "7d": "7 Tage", "30d": "30 Tage" })[interaction.options.getString("dauer") || "permanent"]}` : ""}`, 0x2ECC71);
        return respondToInteraction(interaction, { content: `/${commandName} wurde für **${targetUser.tag}** erfolgreich ausgeführt.`, flags: MessageFlags.Ephemeral });
      } catch (error) {
        await logCommandResult(interaction, "FEHLGESCHLAGEN", `**Ziel:** ${targetUser.tag} (${targetUser.id})\n**Fehler:** ${error.message || "Unbekannter Fehler"}`, 0xE74C3C);
        return respondToInteraction(interaction, { content: `Der Befehl konnte nicht ausgeführt werden: ${error.message || "Unbekannter Fehler"}`, flags: MessageFlags.Ephemeral });
      }
    }

    if (interaction.commandName === "dm") {
      if (!hasCommandAccess(interaction, "dm")) {
        await logCommandResult(interaction, "VERWEIGERT", "Keine Berechtigung für /dm.", 0xE74C3C);
        return respondToInteraction(interaction, {
          content: "Du hast keine Berechtigung, **/dm** zu verwenden. Bitte wende dich an einen Server-Administrator.",
          flags: MessageFlags.Ephemeral
        });
      }

      const selectedUser = interaction.options.getUser("person");
      const userId = interaction.options.getString("benutzer_id");
      if ((!selectedUser && !userId) || (selectedUser && userId)) {
        await logCommandResult(interaction, "VERWEIGERT", "Es muss genau ein Empfänger angegeben werden.", 0xE74C3C);
        return respondToInteraction(interaction, {
          content: "Bitte gib entweder **person** oder **benutzer_id** an – nicht beides.",
          flags: MessageFlags.Ephemeral
        });
      }

      if (userId && !/^\\d{17,20}$/.test(userId)) {
        await logCommandResult(interaction, "VERWEIGERT", "Ungültige Benutzer-ID.", 0xE74C3C);
        return respondToInteraction(interaction, {
          content: "Die Benutzer-ID ist ungültig. Bitte kopiere die numerische Discord-ID.",
          flags: MessageFlags.Ephemeral
        });
      }

      let recipient;
      try {
        recipient = selectedUser || await client.users.fetch(userId);
      } catch {
        await logCommandResult(interaction, "VERWEIGERT", "Die angegebene Benutzer-ID wurde nicht gefunden.", 0xE74C3C);
        return respondToInteraction(interaction, {
          content: "Diese Discord-Benutzer-ID konnte nicht gefunden werden.",
          flags: MessageFlags.Ephemeral
        });
      }

      const title = interaction.options.getString("titel");
      const description = interaction.options.getString("beschreibung");
      const plainText = interaction.options.getString("text");
      const colorInput = interaction.options.getString("farbe");
      const footer = interaction.options.getString("footer");

      if (!plainText && !title && !description && !footer && !colorInput) {
        await logCommandResult(interaction, "VERWEIGERT", "Es wurde kein Nachrichteninhalt angegeben.", 0xE74C3C);
        return respondToInteraction(interaction, {
          content: "Bitte gib mindestens **text**, **titel**, **beschreibung**, **farbe** oder **footer** an.",
          flags: MessageFlags.Ephemeral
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
          return respondToInteraction(interaction, {
            content: "Ungültige Farbe. Bitte nutze einen Hex-Code wie **#2ECC71**.",
            flags: MessageFlags.Ephemeral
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
        return respondToInteraction(interaction, {
          content: `Die Direktnachricht an **${recipient.tag}** konnte nicht gesendet werden. Möglicherweise sind DMs deaktiviert oder der Bot wurde blockiert.`,
          flags: MessageFlags.Ephemeral
        });
      }

      await logCommandResult(interaction, "ERFOLGREICH", `DM erfolgreich an ${recipient.tag} (${recipient.id}) gesendet.`, 0x2ECC71);
      return respondToInteraction(interaction, {
        content: `Die Direktnachricht wurde an **${recipient.tag}** gesendet. Der Command und Empfänger wurden im Log-Kanal protokolliert.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (interaction.commandName === "embed") {
      if (!hasCommandAccess(interaction, "embed")) {
        await logCommandResult(interaction, "VERWEIGERT", "Keine Berechtigung für /embed.", 0xE74C3C);
        return respondToInteraction(interaction, {
          content: "Du hast keine Berechtigung, **/embed** zu verwenden. Bitte wende dich an einen Server-Administrator.",
          flags: MessageFlags.Ephemeral
        });
      }

      const title = interaction.options.getString("titel");
      const description = interaction.options.getString("beschreibung");
      const plainText = interaction.options.getString("text");
      const colorInput = interaction.options.getString("farbe");
      const footer = interaction.options.getString("footer");
      const target = interaction.options.getChannel("kanal") || interaction.channel;

      if (!plainText && !title && !description && !footer && !colorInput) {
        return respondToInteraction(interaction, {
          content: "Bitte gib mindestens **text**, **titel**, **beschreibung**, **farbe** oder **footer** an.",
          flags: MessageFlags.Ephemeral
        });
      }

      if (!target || !target.isTextBased() || !target.isSendable()) {
        await logCommandResult(interaction, "VERWEIGERT", "Zielkanal ist nicht beschreibbar.", 0xE74C3C);
        return respondToInteraction(interaction, { content: "In diesen Kanal kann ich keine Nachricht senden.", flags: MessageFlags.Ephemeral });
      }

      const embed = new EmbedBuilder();
      let hasEmbed = false;

      if (title) { embed.setTitle(title); hasEmbed = true; }
      if (description) { embed.setDescription(description); hasEmbed = true; }
      if (footer) { embed.setFooter({ text: footer }); hasEmbed = true; }

      if (colorInput) {
        const normalized = colorInput.startsWith("#") ? colorInput.slice(1) : colorInput;
        if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
          return respondToInteraction(interaction, {
            content: "Ungültige Farbe. Bitte nutze einen Hex-Code wie **#2ECC71**.",
            flags: MessageFlags.Ephemeral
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
        return respondToInteraction(interaction, { content: "Die Nachricht konnte nicht gesendet werden. Prüfe die Bot-Berechtigungen.", flags: MessageFlags.Ephemeral });
      }
      await logCommandResult(interaction, "ERFOLGREICH", `Nachricht wurde in ${target} gesendet.`, 0x2ECC71);
      return respondToInteraction(interaction, { content: `Deine Nachricht wurde in ${target} gesendet.`, flags: MessageFlags.Ephemeral });
    }
  } catch (error) {
    console.error("Fehler bei einer Interaktion:", error);
    const message = { content: "Die Aktion ist fehlgeschlagen. Prüfe die Bot- und Kanalberechtigungen.", flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.followUp(message).catch(() => {});
    else await respondToInteraction(interaction, message).catch(() => {});
  }
});

client.login(token).catch(error => {
  console.error("Discord-Login fehlgeschlagen. Prüfe, ob DISCORD_TOKEN korrekt und aktuell ist.");
  console.error(error.message || error);
  process.exit(1);
});
