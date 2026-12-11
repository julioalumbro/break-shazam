/** Returns a mount function that labels a view which has not been built yet. */
export const placeholder = (name) => (container) => {
  container.classList.add("placeholder");
  container.textContent = `${name} goes here`;
};
