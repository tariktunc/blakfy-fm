import type { ButtonInteraction } from "discord.js";
import { Component, type Lavamusic } from "../../structures";
import { handlePlayerInteraction } from "../../utils/PlayerUIUtils";
import { markScheduledRadioStopped } from "../../utils/radioSchedule";

export default class StopButton extends Component {
	constructor(client: Lavamusic) {
		super(client, {
			name: "stop",
			aliases: ["STOP_BUT"],
		});
	}

	public async run(interaction: ButtonInteraction): Promise<any> {
		const player = await handlePlayerInteraction(this.client, interaction);
		if (!player) return;

		markScheduledRadioStopped(this.client, interaction.guildId!);
		player.stopPlaying(true, false);
		await interaction.deferUpdate();
	}
}
