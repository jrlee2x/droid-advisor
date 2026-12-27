// Keep the trait guide independent of the rank data and load its portraits only on demand.
const selectTraitView = (() => {
  const section = document.querySelector("#iconic-traits");
  const tabs = [...section.querySelectorAll('[role="tab"]')];
  const search = section.querySelector("#trait-search");
  const slot = section.querySelector("#trait-slot");
  const eligible = section.querySelector("#iconic-eligible");
  const status = section.querySelector("#trait-loading");
  const grid = section.querySelector("#iconic-grid");
  const slots = {work: "Working", companion: "Companion", mission: "Astromech mission"};
  const tiers = ["Common", "Gold", "Diamond", "Rainbow"];
  let catalog;
  let loading = false;

  function select(guide) {
    closePortrait();
    tabs.forEach((button, index) => {
      const selected = index === Number(guide);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      document.getElementById(button.getAttribute("aria-controls")).hidden = !selected;
    });
  }

  function iconicCard(droid) {
    const card = document.createElement("article");
    card.className = "iconic-card rarity-iconic";
    const title = document.createElement("header");
    const info = document.createElement("div");
    info.append(
      makeTextElement("h3", "iconic-name", droid.name),
      makeTextElement("strong", "iconic-trait", droid.trait),
      makeTextElement("span", "trait-slot slot-" + droid.slot, slots[droid.slot]),
    );
    title.append(portrait(droid.name, "output-portrait", droid), info);
    const perk = document.createElement("details");
    perk.className = "base-perk";
    perk.append(makeTextElement("summary", "", "Base perk"), makeTextElement("p", "", droid.perk));
    card.append(title, makeTextElement("p", "trait-effect", droid.effect), perk);
    return card;
  }

  function filterIconics() {
    if (!catalog) return;
    closePortrait();
    const query = canonical(search.value);
    const exactName = catalog.iconics.some(droid => canonical(droid.name) === query);
    let total = 0;
    catalog.iconics.forEach((droid, index) => {
      const matches = exactName ? canonical(droid.name) === query :
        [droid.name, droid.trait, droid.effect, droid.perk].some(text => canonical(text).includes(query));
      const visible = matches && (slot.value === "all" || droid.slot === slot.value);
      grid.children[index].hidden = !visible;
      if (visible) total++;
    });
    section.querySelector("#trait-count").textContent = `${total} of ${catalog.iconics.length} Iconics`;
    section.querySelector("#trait-empty").hidden = total !== 0;
  }

  function guideRow(row) {
    const item = document.createElement("article");
    item.className = row.values ? "tier-trait" : "rainbow-trait";
    const title = makeTextElement("h4", "", row.trait);
    const meta = makeTextElement("span", "trait-meta", row.slot);
    if (!row.iconic) meta.append(makeTextElement("span", "trait-restriction", "Non-Iconic only"));
    const description = document.createElement("div");
    description.append(title, meta, makeTextElement("p", "", row.stat || row.effect));
    item.append(description);
    if (row.values) {
      const bonuses = document.createElement("dl");
      tiers.forEach((tier, index) => {
        const bonus = document.createElement("div");
        bonus.className = "tier-" + tier.toLowerCase();
        bonus.append(makeTextElement("dt", "", tier), makeTextElement("dd", "", row.values[index]));
        bonuses.append(bonus);
      });
      item.append(bonuses);
    }
    return item;
  }

  function renderGuide() {
    if (!catalog) return;
    for (const [key, rows] of [["tier", catalog.tiered], ["rainbow", catalog.rainbow]]) {
      const visible = rows.filter(row => !eligible.checked || row.iconic);
      section.querySelector(`#${key}-traits`).replaceChildren(...visible.map(guideRow));
      section.querySelector(`#${key}-count`).textContent = visible.length;
    }
  }

  async function load() {
    if (catalog || loading) return;
    loading = true;
    status.textContent = "Loading droid traits…";
    try {
      const response = await fetch("/assets/droid-traits.json?v=traits-20261223");
      if (!response.ok) throw new Error(`Trait data returned ${response.status}`);
      const data = await response.json();
      grid.replaceChildren(...data.iconics.map(iconicCard));
      catalog = data;
      filterIconics();
      renderGuide();
      status.hidden = true;
    } catch (error) {
      catalog = null;
      const retry = makeTextElement("button", "", "Try again");
      retry.type = "button";
      retry.addEventListener("click", load);
      status.replaceChildren("Couldn’t load droid traits. ", retry);
      console.error(error);
    } finally {
      loading = false;
    }
  }

  section.addEventListener("toggle", () => {
    if (section.open) load();
    else closePortrait();
  });
  function showMatches() {
    section.querySelector("#iconic-results").open = true;
    filterIconics();
  }
  search.addEventListener("input", showMatches);
  slot.addEventListener("change", showMatches);
  eligible.addEventListener("change", () => {
    section.querySelectorAll("#trait-guide .sub-reference").forEach(group => { group.open = true; });
    renderGuide();
  });
  section.querySelector("#trait-reset").addEventListener("click", () => {
    search.value = "";
    slot.value = "all";
    filterIconics();
    search.focus();
  });
  tabs.forEach((button, index) => {
    button.addEventListener("click", () => {
      const pinned = section.getBoundingClientRect().top < 0;
      select(index === 1);
      history.replaceState(history.state, "", index ? "#trait-guide" : "#iconic-traits");
      if (pinned) section.scrollIntoView({behavior: "instant"});
    });
    button.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index;
      tabs[next].click();
      tabs[next].focus();
    });
  });
  return select;
})();
