import { locationMap, parties } from "./mockData.js";

const partyAliases = new Map([
  ["APC", "All Progressives Congress (APC)"],
  ["ALL PROGRESSIVES CONGRESS", "All Progressives Congress (APC)"],
  ["PDP", "People's Democratic Party (PDP)"],
  ["PEOPLES DEMOCRATIC PARTY", "People's Democratic Party (PDP)"],
  ["PEOPLE'S DEMOCRATIC PARTY", "People's Democratic Party (PDP)"],
  ["LP", "Labour Party (LP)"],
  ["LABOUR PARTY", "Labour Party (LP)"],
  ["NNPP", "New Nigeria Peoples Party (NNPP)"],
  ["NEW NIGERIA PEOPLES PARTY", "New Nigeria Peoples Party (NNPP)"],
  ["APGA", "All Progressives Grand Alliance (APGA)"],
  ["ALL PROGRESSIVES GRAND ALLIANCE", "All Progressives Grand Alliance (APGA)"],
  ["ADC", "African Democratic Congress (ADC)"],
  ["AFRICAN DEMOCRATIC CONGRESS", "African Democratic Congress (ADC)"]
]);

const stateAliases = new Map(
  Object.keys(locationMap).map((state) => [normalizeToken(state), state])
);

const lgaAliases = new Map();

Object.entries(locationMap).forEach(([state, lgas]) => {
  lgas.forEach((lga) => {
    lgaAliases.set(`${normalizeToken(state)}::${normalizeToken(lga)}`, lga);
  });
});

function normalizeToken(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/&/g, "AND")
    .replace(/[.'"]/g, "")
    .replace(/[|]/g, "/")
    .replace(/[^A-Z0-9/ -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeParty(value) {
  const token = normalizeToken(value);
  return (
    partyAliases.get(token) ||
    parties.find((party) => normalizeToken(party) === token) ||
    ""
  );
}

function normalizeState(value) {
  return stateAliases.get(normalizeToken(value)) || "";
}

function normalizeLga(state, value) {
  return (
    lgaAliases.get(`${normalizeToken(state)}::${normalizeToken(value)}`) || ""
  );
}

function parseDelimitedLine(line) {
  const separator = line.includes("|") ? "|" : ",";
  const parts = line.split(separator).map((part) => part.trim());

  if (parts.length < 4) {
    return null;
  }

  return {
    party: parts[0],
    state: parts[1],
    lga: parts[2],
    votes: parts[3],
    pollingUnitCode: parts[4] || ""
  };
}

function parseColonLine(line) {
  const fields = {};

  line.split(";").forEach((segment) => {
    const [key, ...rest] = segment.split(":");
    if (!key || rest.length === 0) {
      return;
    }

    fields[key.trim().toLowerCase()] = rest.join(":").trim();
  });

  if (!fields.party || !fields.state || !fields.lga || !fields.votes) {
    return null;
  }

  return {
    party: fields.party,
    state: fields.state,
    lga: fields.lga,
    votes: fields.votes,
    pollingUnitCode:
      fields.pollingunitcode ||
      fields.pollingunit ||
      fields.pollingboothcode ||
      fields.pollingbooth ||
      ""
  };
}

export function parseInecSourceText(sourceText) {
  const lines = String(sourceText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^party\s*[,|]/i.test(line))
    .filter((line) => !/^#/.test(line));

  const results = [];
  const errors = [];

  lines.forEach((line, index) => {
    const entry =
      line.includes(":") && line.includes(";")
        ? parseColonLine(line)
        : parseDelimitedLine(line);

    if (!entry) {
      errors.push(`Line ${index + 1}: unsupported format.`);
      return;
    }

    const party = normalizeParty(entry.party);
    const state = normalizeState(entry.state);
    const lga = state ? normalizeLga(state, entry.lga) : "";
    const votes = Number.parseInt(String(entry.votes).replace(/,/g, ""), 10);

    if (!party) {
      errors.push(`Line ${index + 1}: unknown party "${entry.party}".`);
      return;
    }

    if (!state) {
      errors.push(`Line ${index + 1}: unknown state "${entry.state}".`);
      return;
    }

    if (!lga) {
      errors.push(`Line ${index + 1}: unknown LGA "${entry.lga}" for ${state}.`);
      return;
    }

    if (!Number.isInteger(votes) || votes < 0) {
      errors.push(`Line ${index + 1}: invalid vote count "${entry.votes}".`);
      return;
    }

    results.push({
      party,
      state,
      lga,
      votes,
      pollingUnitCode: String(entry.pollingUnitCode || "").trim()
    });
  });

  return { results, errors };
}
