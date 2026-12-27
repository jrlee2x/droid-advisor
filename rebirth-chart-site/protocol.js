// v1.43 Protocol station bonuses and companion perks. Keep percentage points
// separate until formatting. The income catalog contains only working rates.
(() => {
  const variants = [
    ["DEFAULT", "Default", 1], ["GOLD", "Gold", 2], ["DIAMOND", "Diamond", 3],
    ["RAINBOW", "Rainbow", 4], ["BESKAR", "Beskar", 5], ["GALACTIC", "Galactic", 6],
    ["STELLAR", "Stellar", 7], ["SCOURGE", "Scourge", 7], ["KYBER", "Kyber (inactive)", 8],
    ["KYBER_GREEN", "Kyber Green", 8], ["KYBER_BLUE", "Kyber Blue", 8],
    ["KYBER_PURPLE", "Kyber Purple", 8], ["KYBER_YELLOW", "Kyber Yellow", 9],
    ["KYBER_RED", "Kyber Red", 9],
  ];
  const droids = [
    {name: "SA-5", rarity: "Rare", credits: 8, craft: 120, companion: 400},
    {name: "LOM", rarity: "Epic", credits: 12, craft: 180, companion: 600},
    {name: "PZ", rarity: "Legendary", credits: 16, craft: 240, companion: 800},
    {name: "TDA", rarity: "Mythic", credits: 20, craft: 300, companion: 1000},
    {name: "KL-NK", rarity: "Mythic", credits: 25, craft: 375, companion: 1200},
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
  const linkedCredit = droids.find(d => d.name === "KL-NK").credits * variants.find(v => v[0] === "KYBER_YELLOW")[2];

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

  function bayBonus(droid, power, hasLink = false) {
    if (droid.rarity !== "Iconic") return droid.credits * power;
    // Only a stronger, active credits station raises an Iconic credits bonus.
    return hasLink && linkedCredit > droid.credits ? linkedCredit * 1.2 : droid.credits;
  }

  function bayMultiplier(bonus) {
    return "×" + (1 + bonus / 100).toFixed(2);
  }

  function paint(cells, droid, power, base) {
    const iconic = droid.rarity === "Iconic";
    const income = bayBonus(droid, power, linked.checked);
    const craft = droid.craft * (iconic ? 1 : power);
    cells.credit.textContent = bayMultiplier(income);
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

  function protocolPortrait(droid) {
    const image = document.createElement("img");
    const file = (droid.rarity === "Iconic" ? "iconic-" : "") + droid.name.toLowerCase().replaceAll(" ", "-");
    image.src = "/assets/portraits/" + file + ".webp?v=protocol-20261223";
    image.loading = "lazy";
    image.alt = "";
    return image;
  }

  function stationRow(droid) {
    const iconic = droid.rarity === "Iconic";
    const row = document.createElement("details");
    row.className = "protocol-row rarity-" + droid.rarity.toLowerCase();
    row.dataset.droid = droid.name;
    const header = document.createElement("summary");
    const identity = document.createElement("span");
    const label = makeTextElement("span", "", droid.name);
    const tier = document.createElement("small");
    label.append(tier);
    identity.append(protocolPortrait(droid), label);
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

  function creditGrid(table, companion) {
    const columns = droids.filter(d => d.rarity !== "Iconic");
    const head = table.createTHead().insertRow();
    const first = makeTextElement("th", "", "Variant");
    first.scope = "col";
    head.append(first);
    for (const droid of columns) {
      const th = makeTextElement("th", "rarity-" + droid.rarity.toLowerCase(), droid.name);
      th.scope = "col";
      th.prepend(protocolPortrait(droid));
      head.append(th);
    }
    const body = table.createTBody();
    for (const [key, name, power] of variants) {
      const row = body.insertRow();
      row.dataset.variant = key;
      const marked = companion && (key === "KYBER" || key === "SCOURGE");
      const label = makeTextElement("th", "quality-" + key.toLowerCase(), name + (marked ? "*" : ""));
      label.scope = "row";
      row.append(label);
      for (const droid of columns) {
        const cell = row.insertCell();
        if (companion && key === "KYBER") {
          cell.textContent = "None";
          continue;
        }
        // Companion perks go up by 200 percentage points per tier. Scourge
        // shares Stellar's tier. See the community-source caveat on the chart.
        const bonus = companion ? droid.companion + 200 * (power - 1) : bayBonus(droid, power);
        const value = companion ? "+" + bonus / 100 + "×" : bayMultiplier(bonus);
        cell.append(makeTextElement("strong", "", value),
          makeTextElement("small", "", (companion ? "" : "+") + bonus + "%"));
      }
    }
  }

  function iconicCredits(droid) {
    const item = document.createElement("div");
    const text = makeTextElement("span", "", droid.name);
    const normal = bayMultiplier(bayBonus(droid, 1));
    const boosted = bayMultiplier(bayBonus(droid, 1, true));
    text.append(makeTextElement("small", "", normal + " in a bay · " + boosted + " with KL-NK"));
    item.append(protocolPortrait(droid), text);
    return item;
  }

  creditGrid(document.querySelector("#companion-grid"), true);
  creditGrid(document.querySelector("#bay-grid"), false);
  document.querySelector(".credit-iconic-list").append(...droids.filter(d => d.rarity === "Iconic").map(iconicCredits));
  for (const [key, name] of variants) picker.add(new Option(name, key));
  container.replaceChildren(...droids.map(stationRow));
  picker.addEventListener("change", render);
  level.addEventListener("input", render);
  linked.addEventListener("change", render);
  render();
})();
