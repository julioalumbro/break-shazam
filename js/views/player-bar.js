/** The sticky bar shared by every section: song picker, play button, time, and song credit. */
import { formatTime } from "./chart.js";

export function mountPlayerBar(bar, player, songs) {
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

  bar.append(button, picker, clock, listen, credit);

  function renderCredit(song) {
    const songLink = Object.assign(document.createElement("a"), { href: song.url, textContent: song.title });
    const licenseLink = Object.assign(document.createElement("a"), { href: song.license_url, textContent: song.license });
    credit.replaceChildren("Song: ", songLink, ` by ${song.artist}, via the Free Music Archive. License: `, licenseLink);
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
