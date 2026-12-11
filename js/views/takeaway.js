/** The closing section: what the reader learned, in four short points. */
const POINTS = [
  ["Sound becomes a picture.", "A spectrogram shows how loud every pitch is at every moment."],
  ["The picture becomes a few hundred stars.", "Only points louder than everything near them are kept: about 1 in 750."],
  ["Pairs of stars become fingerprints.", "Two pitches and the gap between them, packed into one number that can be looked up instantly."],
  ["The right song's matches agree.", "Chance matches scatter; the right song's line up on one start time. That is why it often survives noise as loud as the music, even with most of its stars gone."],
];

export function mountTakeaway(view) {
  view.classList.add("takeaway");
  const list = document.createElement("ol");
  for (const [lead, rest] of POINTS) {
    const item = document.createElement("li");
    const strong = document.createElement("strong");
    strong.textContent = lead;
    item.append(strong, ` ${rest}`);
    list.append(item);
  }
  const close = document.createElement("p");
  close.textContent = "The same exactness is its weak spot. Fingerprints record exact pitches and exact gaps, so a song sped up by just 1% is recognized only about 15% of the time. Recognizing sped-up remixes or DJ sets needs fingerprints that don't depend on exact pitch and timing, which is a harder problem than the one this method was built for.";
  view.append(list, close);
}
