/** Entry point: builds the story's sections and mounts each section's view. */
import { SECTIONS } from "./sections.js";

const story = document.querySelector("#story");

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
  mount(view);
}
