/** The story, in reading order. Each mount(view, context) builds one section's visualization. */
import { placeholder } from "./views/placeholder.js";
import { mountSpectrogram } from "./views/spectrogram.js";
import { mountStarmap } from "./views/starmap.js";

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
    text: "Add noise, erase parts of the song, or talk over it. Which stars survive?",
    mount: placeholder("Attack controls"),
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
