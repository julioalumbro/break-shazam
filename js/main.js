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
mountPlayerBar(bar, player, playable);

for (const { id, title, text, mount } of SECTIONS) {
  const section = document.createElement("section");
  section.id = id;

  const heading = document.createElement("h2");
  heading.textContent = title;

  const body = document.createElement("p");
  body.textContent = text;

  const view = document.createElement("div");
  view.className = "view";

  section.append(heading, body, view);
  story.append(section);
  mount(view, { player, attacks, catalog, database });
}

player.select(playable[0]);
