import { drawMap, MapType } from '@erlcjs/map';
import { createCommand } from '@ishaaq/scaffoldjs';
import { getErlcServer } from '@ishaaq/scaffoldjs/erlc';

export default createCommand('erlc-map')
  .setDescription('Draws a live map of the ER:LC server')
  .setCooldown('30s')
  .addParam('season', 'string', { description: 'Which map to use', choices: ['spring', 'summer', 'fall', 'snow'] })
  .setExecute(async (interaction, { season = 'summer' }) => {
    const { players, emergencyCalls } = getErlcServer();

    await interaction.deferReply();
    const image = await drawMap({ map: MapType[season], players, emergencyCalls });
    await interaction.editReply({ files: [{ attachment: image, name: 'map.png' }] });
  });
