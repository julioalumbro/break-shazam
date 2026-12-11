/** The story, in reading order. Swap each placeholder for its real view as it is built. */
import { placeholder } from "./views/placeholder.js";

export const SECTIONS = [
  {
    id: "see",
    title: "See the sound",
    text: "A spectrogram turns sound into a picture: time runs left to right, and pitch runs bottom to top.",
    mount: placeholder("Spectrogram"),
  },
  {
    id: "stars",
    title: "Find the stars",
    text: "The algorithm throws away almost everything and keeps only the loudest points.",
    mount: placeholder("Star map"),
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
