/** The story, in reading order. Each mount(view, context) builds one section's visualization. */
import { mountSpectrogram } from "./views/spectrogram.js";
import { mountStarmap } from "./views/starmap.js";
import { mountAttack } from "./views/attack.js";
import { mountMatch } from "./views/match.js";
import { mountWeakSpot } from "./views/weak-spot.js";
import { mountTakeaway } from "./views/takeaway.js";

export const SECTIONS = [
  {
    id: "see",
    title: "See the sound",
    text: "A spectrogram turns sound into a picture. Time runs left to right, pitch runs bottom to top, and brighter means louder. Every beat, note, and voice leaves a shape.",
    mount: mountSpectrogram,
  },
  {
    id: "stars",
    title: "Find the stars",
    text: "Comparing whole pictures would be slow and fragile, so the algorithm throws almost everything away. It keeps only the stars: points louder than everything around them. Drag the slider to fade out the rest.",
    mount: mountStarmap,
  },
  {
    id: "attack",
    title: "Attack it",
    text: "Now try to stop it. Add hiss or the chatter of a crowded bar, or paint over the spectrogram to erase sounds, then press play to hear what's left. Stars that the attack drowns out are lost; some new, fake stars appear in the noise.",
    mount: mountAttack,
  },
  {
    id: "match",
    title: "Watch the match",
    text: "Each fingerprint in the clip looks up every song that shares it. Most of those matches are coincidences. But for the right song, the matches agree on where the clip sits in the song, so they line up on a diagonal and pile into one tall spike. Attack the song above and watch how many votes it takes to stay on top.",
    mount: mountMatch,
  },
  {
    id: "twist",
    title: "The weak spot",
    text: "Noise as loud as the music barely slowed it down. Now try a change you would hardly notice: play the song a little faster or slower, like a record spun at the wrong speed. Every pitch moves up or down and every gap between stars shrinks or grows, so the fingerprints no longer match anything in the database.",
    mount: mountWeakSpot,
  },
  {
    id: "takeaway",
    title: "What you just saw",
    text: "",
    mount: mountTakeaway,
  },
];
