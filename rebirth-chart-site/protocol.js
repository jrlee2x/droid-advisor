// v1.43 station bonuses from Droid Archives. Keep the two bonuses in integer
// percentage points until formatting. Companion perks and raw income are separate.
(() => {
  const variants = [
    ["DEFAULT", "Default", 1], ["GOLD", "Gold", 2], ["DIAMOND", "Diamond", 3],
    ["RAINBOW", "Rainbow", 4], ["BESKAR", "Beskar", 5], ["GALACTIC", "Galactic", 6],
    ["STELLAR", "Stellar", 7], ["SCOURGE", "Scourge", 7], ["KYBER", "Kyber (inactive)", 8],
    ["KYBER_GREEN", "Kyber Green", 8], ["KYBER_BLUE", "Kyber Blue", 8],
    ["KYBER_PURPLE", "Kyber Purple", 8], ["KYBER_YELLOW", "Kyber Yellow", 9],
  ];
  const droids = [
    {name: "SA-5", rarity: "Rare", credits: 8, craft: 120},
    {name: "LOM", rarity: "Epic", credits: 12, craft: 180},
    {name: "PZ", rarity: "Legendary", credits: 16, craft: 240},
    {name: "TDA", rarity: "Mythic", credits: 20, craft: 300},
    {name: "KL-NK", rarity: "Mythic", credits: 25, craft: 375},
    {name: "C-3PO", rarity: "Iconic", credits: 200, craft: 4000,
      note: "C-3PO only has a Default variant. His companion perk doubles droid sale credits, a separate effect from either station bonus."},
    {name: "Scourge Prime", rarity: "Iconic", credits: 200, craft: 4000,
      note: "Scourge Prime only has a Default variant. Its credits slot also brings non-Iconic droids in that bay into Hive Mind. The figures here exclude the extra Hive Mind earnings."},
  ];
  const picker = document.querySelector("#protocol-variant");
  const level = document.querySelector("#protocol-level");
  const linked = document.querySelector("#protocol-linked");
  const baseline = document.querySelector("#protocol-baseline");
  const container = document.querySelector("#protocol-rows");
  const format = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  const summaries = [];
  const breakdowns = [];
  const yellowCredit = droids.find(d => d.name === "KL-NK").credits * variants.find(v => v[0] === "KYBER_YELLOW")[2];

  function bonusCells(parent, tag) {
    const income = document.createElement(tag);
    const crafting = document.createElement(tag);
    const credit = makeTextElement("strong", "protocol-credit", "");
    const percent = document.createElement("small");
    const boost = makeTextElement("strong", "protocol-craft", "");
    const total = makeTextElement("small", "protocol-total", "");
    income.append(credit, percent);
    crafting.append(boost, total);
    parent.append(income, crafting);
    return {credit, percent, boost, total};
  }

  function paint(cells, droid, power, base) {
    const iconic = droid.rarity === "Iconic";
    // Only a stronger, active credits station raises an Iconic credits bonus.
    const income = iconic && linked.checked && yellowCredit > droid.credits
      ? yellowCredit * 1.2 : droid.credits * (iconic ? 1 : power);
    const craft = droid.craft * (iconic ? 1 : power);
    cells.credit.textContent = "×" + (1 + income / 100).toFixed(2);
    cells.percent.textContent = "+" + income + "%";
    cells.boost.textContent = "+" + format.format(craft / 100) + "/s";
    cells.total.textContent = base === null ? "Check level" : format.format((base + craft) / 100) + "/s total";
  }

  function render() {
    const [selected, , power] = variants[picker.selectedIndex];
    const n = level.valueAsNumber;
    const valid = n >= 0 && Number.isSafeInteger(n) && Number.isSafeInteger(n * 10 + 4100);
    const base = valid ? 100 + 10 * n : null;
    level.setAttribute("aria-invalid", String(!valid));
    baseline.textContent = valid
      ? format.format(base / 100) + "/s before Protocol"
      : "Enter a whole level of 0 or more.";
    for (const {cells, droid, header, tier} of summaries) {
      paint(cells, droid, power, base);
      const variant = droid.rarity === "Iconic" ? "Default" : variants[picker.selectedIndex][1];
      tier.textContent = droid.rarity + " · " + variant;
      header.setAttribute("aria-label", `${droid.name}, ${tier.textContent}. Bay credits ${cells.credit.textContent}. Crafting table ${cells.boost.textContent}, ${cells.total.textContent}.`);
    }
    for (const {cells, droid, variant, row} of breakdowns) {
      paint(cells, droid, variant[2], base);
      if (variant[0] === selected) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    }
  }

  function levelsTable(droid) {
    const table = document.createElement("table");
    table.setAttribute("aria-label", droid.name + " station bonuses by variant");
    const head = table.createTHead().insertRow();
    for (const label of ["Variant", "Bay credits", "Crafting table"]) {
      const th = makeTextElement("th", "", label);
      th.scope = "col";
      head.append(th);
    }
    const body = table.createTBody();
    for (const variant of variants) {
      const row = body.insertRow();
      row.dataset.variant = variant[0];
      const label = makeTextElement("th", "quality-" + variant[0].toLowerCase(), variant[1]);
      label.scope = "row";
      row.append(label);
      breakdowns.push({droid, variant, row, cells: bonusCells(row, "td")});
    }
    return table;
  }

  function stationRow(droid) {
    const iconic = droid.rarity === "Iconic";
    const row = document.createElement("details");
    row.className = "protocol-row rarity-" + droid.rarity.toLowerCase();
    row.dataset.droid = droid.name;
    const header = document.createElement("summary");
    const identity = document.createElement("span");
    const image = document.createElement("img");
    const file = (iconic ? "iconic-" : "") + droid.name.toLowerCase().replaceAll(" ", "-");
    image.src = "/assets/portraits/" + file + ".webp?v=protocol-20261223";
    image.loading = "lazy";
    image.alt = "";
    const label = makeTextElement("span", "", droid.name);
    const tier = document.createElement("small");
    label.append(tier);
    identity.append(image, label);
    header.append(identity);
    summaries.push({droid, header, tier, cells: bonusCells(header, "span")});
    row.append(header, iconic ? makeTextElement("p", "", droid.note) : levelsTable(droid));
    header.addEventListener("click", () => {
      const pinned = header.getBoundingClientRect().top > row.getBoundingClientRect().top + 2;
      if (row.open ? pinned : header.getBoundingClientRect().bottom > innerHeight - 180) {
        requestAnimationFrame(() => row.scrollIntoView({behavior: "instant"}));
      }
    });
    return row;
  }

  for (const [key, name] of variants) picker.add(new Option(name, key));
  container.replaceChildren(...droids.map(stationRow));
  picker.addEventListener("change", render);
  level.addEventListener("input", render);
  linked.addEventListener("change", render);
  render();
})();
