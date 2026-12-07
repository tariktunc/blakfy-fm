import type { VoiceBasedChannel } from "discord.js";
import type { Lavamusic } from "../structures/index";
import logger from "../structures/Logger";
import { RADIO_STATIONS, type RadioKey } from "./radio";

/**
 * Local admin API for the Blakfy FM panel / operator.
 * Listens INSIDE the container only (port not published to the host):
 *   docker exec lavamusic wget -qO- --post-data='{...}' --header='Content-Type: application/json' http://127.0.0.1:8090/radio
 *
 * POST /radio
 *   { station: RadioKey, guildId?, voiceChannelId?, followUserId?, textChannelId?, message?, mentionUserIds?: string[], everyone?: boolean }
 * Joins the voice channel (followUserId's current channel if set and present,
 * else voiceChannelId), plays the station, then optionally posts a message.
 */
const PORT = 8090;
const DEFAULT_GUILD = "420151446290563082";
const DEFAULT_VOICE = "1113567491088719872"; // voice: Blakfy
const DEFAULT_TEXT = "1439982697593176337"; // text: #music

interface RadioRequest {
	station: RadioKey;
	guildId?: string;
	voiceChannelId?: string;
	followUserId?: string;
	textChannelId?: string;
	message?: string;
	mentionUserIds?: string[];
	everyone?: boolean;
}

async function handleRadio(client: Lavamusic, req: RadioRequest): Promise<Record<string, unknown>> {
	const station = RADIO_STATIONS[req.station];
	if (!station) return { ok: false, error: `unknown station ${req.station}` };
	const guildId = req.guildId ?? DEFAULT_GUILD;
	const guild = client.guilds.cache.get(guildId);
	if (!guild || !client.user) return { ok: false, error: "guild not ready" };

	// Voice channel: where followUserId is right now, else the given/default channel.
	let voiceId = req.voiceChannelId ?? DEFAULT_VOICE;
	if (req.followUserId) {
		const vs = guild.voiceStates.cache.get(req.followUserId);
		if (vs?.channelId) voiceId = vs.channelId;
	}
	const vc = (await guild.channels.fetch(voiceId).catch(() => null)) as VoiceBasedChannel | null;
	if (!vc) return { ok: false, error: `voice channel ${voiceId} not found` };

	let player = client.manager.getPlayer(guildId);
	if (player && player.voiceChannelId !== voiceId) {
		await player.destroy();
		player = undefined;
	}
	if (!player)
		player = client.manager.createPlayer({
			guildId,
			voiceChannelId: voiceId,
			textChannelId: req.textChannelId ?? DEFAULT_TEXT,
			selfMute: false,
			selfDeaf: true,
			vcRegion: vc.rtcRegion ?? undefined,
		});
	if (!player.connected) await player.connect();

	const res = await player.search({ query: station.url }, client.user);
	const track = res?.tracks?.[0];
	if (!track) return { ok: false, error: `${station.name} stream not reachable` };
	(track.info as any).title = station.name;
	(track.info as any).author = "Canlı yayın";
	(track.info as any).uri = station.site;
	player.set("autoplay", false);
	player.queue.tracks.splice(0, player.queue.tracks.length);
	await player.play({ clientTrack: track, paused: false });
	logger.info(`[ADMIN] ${station.name} açıldı, kanal ${vc.name}.`);

	let messageSent = false;
	if (req.message) {
		const ch = await client.channels.fetch(req.textChannelId ?? DEFAULT_TEXT).catch(() => null);
		if (ch?.isSendable()) {
			const prefix = [req.everyone ? "@everyone" : "", ...(req.mentionUserIds ?? []).map((id) => `<@${id}>`)]
				.filter(Boolean)
				.join(" ");
			await ch.send({
				content: prefix ? `${prefix}\n${req.message}` : req.message,
				allowedMentions: { parse: req.everyone ? ["everyone"] : [], users: req.mentionUserIds ?? [] },
			});
			messageSent = true;
			logger.info("[ADMIN] Duyuru mesajı gönderildi.");
		}
	}
	return { ok: true, station: station.name, voiceChannel: vc.name, messageSent };
}

export function startAdminApi(client: Lavamusic): void {
	try {
		Bun.serve({
			port: PORT,
			hostname: "127.0.0.1",
			async fetch(request) {
				const url = new URL(request.url);
				if (request.method === "POST" && url.pathname === "/radio") {
					try {
						const body = (await request.json()) as RadioRequest;
						return Response.json(await handleRadio(client, body));
					} catch (error) {
						logger.error(`[ADMIN] /radio hatası: ${error}`);
						return Response.json({ ok: false, error: String(error) }, { status: 500 });
					}
				}
				return new Response("not found", { status: 404 });
			},
		});
		logger.info(`[ADMIN] Yerel yönetim API'si açık (127.0.0.1:${PORT}, sadece konteyner içi).`);
	} catch (error) {
		logger.warn(`[ADMIN] Yönetim API'si açılamadı: ${error}`);
	}
}
