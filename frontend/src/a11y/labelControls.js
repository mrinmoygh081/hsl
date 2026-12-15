/**
 * Gives screen-reader names to form fields whose <label> is not linked to them, and marks table headings.
 * Runs on the rendered page because most forms here put the label next to the field without htmlFor/id.
 */
const CONTROLS = "input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea";
let counter = 0;

function nearbyLabel(control) {
  let box = control.parentElement;
  for (let level = 0; box && level < 4; level++, box = box.parentElement) {
    if (box.querySelectorAll(CONTROLS).length > 1) return null;
    const labels = [...box.querySelectorAll("label")].filter((label) => !label.htmlFor && label.textContent.trim());
    if (labels.length === 1) return labels[0];
  }
  return null;
}

function cellHeading(control) {
  const cell = control.closest("td");
  if (!cell) return null;
  const column = cell.closest("table").querySelector("thead tr")?.cells[cell.cellIndex];
  const rowStart = cell.parentElement.cells[0];
  const heading = column || (rowStart !== cell ? rowStart : null);
  return heading?.textContent.trim() ? heading : null;
}

function labelAll() {
  document.querySelectorAll(CONTROLS).forEach((control) => {
    if (control.labels?.length || control.hasAttribute("aria-label")) return;
    const labelledBy = control.getAttribute("aria-labelledby");
    if (labelledBy && document.getElementById(labelledBy.split(" ")[0])) return;
    const source = nearbyLabel(control) || cellHeading(control);
    if (!source) return; // the placeholder or title is used
    if (!source.id) source.id = `a11y-label-${++counter}`;
    control.setAttribute("aria-labelledby", source.id);
  });
  document.querySelectorAll("thead th:not([scope])").forEach((th) => th.setAttribute("scope", "col"));
}

export function watchControls() {
  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(labelAll, 250);
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
}
