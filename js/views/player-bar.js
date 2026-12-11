/** The sticky bar shared by every section: song picker, play button, time, and song credit. */
import { formatTime } from "./chart.js";
import { describeSnr } from "./attack.js";
import { describeSpeed } from "./weak-spot.js";

export function mountPlayerBar(bar, player, songs, attacks) {
  bar.className = "player-bar";

  const picker = document.createElement("select");
  picker.setAttribute("aria-label", "Song");
  for (const song of songs) {
    const option = document.createElement("option");
    option.value = song.id;
    option.textContent = `${song.title} — ${song.artist} (${song.genre})`;
    picker.append(option);
  }
  picker.addEventListener("change", () => player.select(songs.find((s) => String(s.id) === picker.value)));

  const button = document.createElement("button");
  button.type = "button";
  button.className = "play";
  button.addEventListener("click", () => player.toggle());

  const clock = document.createElement("span");
  clock.className = "clock";

  // Which version plays, once the reader has attacked the song.
  const listen = document.createElement("div");
  listen.className = "segmented";
  listen.setAttribute("role", "group");
  listen.setAttribute("aria-label", "Version to hear");
  const listenButtons = ["original", "attacked"].map((mode) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = mode === "original" ? "Original" : "Attacked";
    b.addEventListener("click", () => player.setListen(mode));
    listen.append(b);
    return [mode, b];
  });

  const credit = document.createElement("p");
  credit.className = "credit";

  // Which attacks are on right now (state visibility), and one button to undo them all.
  const state = document.createElement("p");
  state.className = "attack-state";
  state.setAttribute("aria-live", "polite");
  const stateText = document.createElement("span");
  const reset = Object.assign(document.createElement("button"), { type: "button", className: "ghost small", textContent: "Reset all" });
  reset.addEventListener("click", () => attacks.resetAll());
  state.append(stateText, reset);

  bar.append(button, picker, clock, listen, credit, state);

  attacks.on((settings) => {
    const active = [];
    if (settings.snrDb !== null) active.push(`${settings.noise === "crowd" ? "crowded bar" : "hiss"}: ${describeSnr(settings.snrDb).toLowerCase()}`);
    if (settings.mask?.count) active.push(`erased ${((100 * settings.mask.count) / settings.mask.cells.length).toFixed(1)}% of the picture`);
    if (settings.speed !== 1) active.push(`speed ${describeSpeed(settings.speed).toLowerCase()}`);
    stateText.textContent = active.length ? `Attacks on: ${active.join(" · ")}` : "No attacks: this is the original song.";
    state.classList.toggle("active", active.length > 0);
    reset.hidden = active.length === 0;
  });

  function renderCredit(song) {
    const songLink = Object.assign(document.createElement("a"), { href: song.url, textContent: song.title });
    const licenseLink = Object.assign(document.createElement("a"), { href: song.license_url, textContent: song.license });
    credit.replaceChildren(songLink, ` by ${song.artist} · `, licenseLink);
  }

  player.on((state, event) => {
    const ready = Boolean(state.buffer) && !state.error;
    button.disabled = !ready || event === "loading";
    button.textContent = state.playing ? "Pause" : "Play";
    button.setAttribute("aria-label", state.playing ? "Pause" : "Play");
    const total = Math.round(state.buffer?.duration ?? 0);
    clock.textContent = event === "loading" ? "Loading…" : `${formatTime(state.time)} / ${formatTime(total)}`;
    if (state.error) clock.textContent = "Couldn't load this song";
    for (const [mode, b] of listenButtons) {
      b.setAttribute("aria-pressed", String(state.listen === mode));
      b.disabled = mode === "attacked" && !state.attacked;
    }
    if (event === "loading") {
      picker.value = String(state.song.id);
      renderCredit(state.song);
    }
  });
}
