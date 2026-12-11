/** Entry point: loads the catalog, builds the player bar and the story's sections. */
import { createAttacks } from "./attack-controller.js";
import { decodeDatabase } from "./engine/index.js";
import { createPlayer } from "./player.js";
import { SECTIONS } from "./sections.js";
import { mountPlayerBar } from "./views/player-bar.js";

const catalog = await (await fetch("data/catalog.json")).json();
const database = fetch("data/fingerprints.bin").then(async (r) => decodeDatabase(await r.arrayBuffer()));
const playable = catalog.filter((song) => song.playable);
const player = createPlayer();
const attacks = createAttacks(player, playable);

const story = document.querySelector("#story");
const bar = document.createElement("div");
story.before(bar);
mountPlayerBar(bar, player, playable, attacks);

for (const { id, title, text, mount } of SECTIONS) {
  const section = document.createElement("section");
  section.id = id;

  const heading = document.createElement("h2");
  heading.textContent = title;

  const view = document.createElement("div");
  view.className = "view";

  section.append(heading);
  if (text) section.append(Object.assign(document.createElement("p"), { textContent: text }));
  section.append(view);
  story.append(section);
  mount(view, { player, attacks, catalog, database });
}

// Credit every playable song, with its license, in the page footer.
const credits = document.querySelector("#credits");
for (const song of playable) {
  const item = document.createElement("li");
  const link = Object.assign(document.createElement("a"), { href: song.url, textContent: song.title });
  const license = Object.assign(document.createElement("a"), { href: song.license_url, textContent: song.license });
  item.append(link, ` by ${song.artist} (${song.genre}). License: `, license, ".");
  credits.append(item);
}

player.select(playable[0]);
