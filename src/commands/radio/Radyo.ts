import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { Command, type Context, type Lavamusic } from "../../structures/index";
import { Connect, EmbedLinks, ReadMessageHistory, SendMessages, Speak, ViewChannel } from "../../utils/Permissions";
import { MUSIC_STATIONS, playRadio, RADIO_STATIONS, type RadioKey, TURKISH_STATIONS } from "../../utils/radio";

type Lang = "tr" | "en";

const LISTS: Record<Lang, RadioKey[]> = { tr: TURKISH_STATIONS, en: MUSIC_STATIONS };

export default class Radyo extends Command {
	constructor(client: Lavamusic) {
		super(client, {
			name: "radyo",
			description: {
				content: "Radyo seçer: önce Türkçe / English sorar, sonra numaralı listeden istediğini çalar",
				examples: ["radyo", "radyo paradise"],
				usage: "radyo [istasyon]",
			},
			category: "radio",
			aliases: ["radio"],
			cooldown: 3,
			args: false,
			vote: false,
			player: { voice: true, dj: false, active: false, djPerm: null },
			permissions: {
				dev: false,
				client: [SendMessages, ReadMessageHistory, ViewChannel, EmbedLinks, Connect, Speak],
				user: [],
			},
			slashCommand: true,
			options: [
				{
					name: "istasyon",
					description: "Çalınacak radyo (boş bırakırsan liste açılır)",
					type: 3,
					required: false,
					choices: [...TURKISH_STATIONS, ...MUSIC_STATIONS].map((k) => ({ name: RADIO_STATIONS[k].name, value: k })),
				},
			],
		});
	}

	public async run(client: Lavamusic, ctx: Context, args: string[]): Promise<any> {
		// Direct use: !radyo paradise
		const key = (args[0] ?? "").toLowerCase() as RadioKey;
		if (key && key in RADIO_STATIONS) return await playRadio(client, ctx, key);

		// Step 1: language question.
		const langRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId("radyo-tr").setLabel("Türkçe").setStyle(ButtonStyle.Primary),
			new ButtonBuilder().setCustomId("radyo-en").setLabel("English").setStyle(ButtonStyle.Primary),
		);
		const sent: any = await ctx.sendMessage({
			embeds: [
				client
					.embed()
					.setColor(client.color.main)
					.setTitle("📻 Radyo / Radio")
					.setDescription("Türkçe mi, yabancı (English) radyo mu?\nTurkish or international (English) radio?"),
			],
			components: [langRow],
		} as any);

		const buttons = sent.createMessageComponentCollector({
			filter: (i: any) => i.user.id === ctx.author?.id,
			time: 60_000,
			max: 1,
		});

		buttons.on("collect", async (int: any) => {
			const lang: Lang = int.customId === "radyo-tr" ? "tr" : "en";
			const keys = LISTS[lang];
			const list = keys.map((k, i) => `**${i + 1}.** ${RADIO_STATIONS[k].name}`).join("\n");
			const prompt =
				lang === "tr"
					? `Çalmak istediğin radyonun **numarasını** yaz (1-${keys.length}):`
					: `Type the **number** of the station you want to play (1-${keys.length}):`;

			await int.update({
				embeds: [
					client
						.embed()
						.setColor(client.color.main)
						.setTitle(lang === "tr" ? "📻 Türkçe Radyolar" : "📻 International Radios")
						.setDescription(`${list}\n\n${prompt}`),
				],
				components: [],
			});

			// Step 2: the user types a number in the channel.
			const numbers = (ctx.channel as any).createMessageCollector({
				filter: (m: any) => m.author.id === ctx.author?.id,
				time: 60_000,
			});
			numbers.on("collect", async (m: any) => {
				const n = Number.parseInt(m.content.trim(), 10);
				if (!Number.isInteger(n) || n < 1 || n > keys.length) {
					await m.reply(lang === "tr" ? `1 ile ${keys.length} arasında bir numara yaz.` : `Type a number between 1 and ${keys.length}.`);
					return;
				}
				numbers.stop("picked");
				await playRadio(client, ctx, keys[n - 1]);
			});
		});

		buttons.on("end", async (collected: any, reason: string) => {
			if (reason === "time" && collected.size === 0) {
				await sent.edit({ components: [] }).catch(() => {});
			}
		});
	}
}
