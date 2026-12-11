/** The story, in reading order. Each mount(view, context) builds one section's visualization. */
import { placeholder } from "./views/placeholder.js";
import { mountSpectrogram } from "./views/spectrogram.js";
import { mountStarmap } from "./views/starmap.js";
import { mountAttack } from "./views/attack.js";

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
    text: "When the stars line up with a song in the catalog, its score spikes.",
    mount: placeholder("Match race"),
  },
  {
    id: "twist",
    title: "The weak spot",
    text: "What is the smallest change that fools it?",
    mount: placeholder("Speed and pitch challenge"),
  },
];
