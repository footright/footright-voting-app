export const parties = [
  "All Progressives Congress (APC)",
  "People's Democratic Party (PDP)",
  "Labour Party (LP)",
  "New Nigeria Peoples Party (NNPP)",
  "All Progressives Grand Alliance (APGA)",
  "African Democratic Congress (ADC)"
];
import { locationMap } from "./nigeriaLocations.js";

export { locationMap };

function hashString(value) {
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return hash;
}

function getSeedVoteCount(state, lga, partyIndex) {
  const hash = hashString(`${state}:${lga}:${partyIndex}`);
  const band = hash % 9;

  if (partyIndex === 0) {
    return 8 + band;
  }

  if (partyIndex === 1) {
    return 6 + (band % 8);
  }

  if (partyIndex === 2) {
    return 4 + (band % 7);
  }

  if (partyIndex === 3) {
    return 2 + (band % 5);
  }

  return 1 + (band % 3);
}

export function buildPollingUnitCode(state, lga, sequence = 1) {
  const stateCode = state.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3);
  const lgaCode = lga.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3);
  return `PU-${stateCode}-${lgaCode}-${String(sequence).padStart(4, "0")}`;
}

export function buildInitialEntries() {
  const entries = [];
  let sequence = 1;

  Object.entries(locationMap).forEach(([state, lgas]) => {
    lgas.forEach((lga) => {
      parties.forEach((party, partyIndex) => {
        const count = getSeedVoteCount(state, lga, partyIndex);

        for (let iteration = 0; iteration < count; iteration += 1) {
          entries.push({
            trackingCode: `seed-${sequence.toString().padStart(7, "0")}`,
            party,
            state,
            lga,
            pollingUnitCode: buildPollingUnitCode(state, lga, iteration + 1),
            recordedAt: new Date(
              Date.now() - (sequence % 720) * 60000
            ).toLocaleString()
          });
          sequence += 1;
        }
      });
    });
  });

  return entries.reverse();
}

export function buildEntriesFromImportBatch(batch) {
  const entries = [];

  batch.forEach((item, batchIndex) => {
    const { party, state, lga, votes, pollingUnitCode, recordedAt } = item;

    for (let iteration = 0; iteration < votes; iteration += 1) {
      entries.push({
        trackingCode: `import-${batchIndex + 1}-${iteration + 1}-${Date.now()}`,
        party,
        state,
        lga,
        pollingUnitCode:
          pollingUnitCode || buildPollingUnitCode(state, lga, iteration + 1),
        recordedAt: recordedAt || new Date().toLocaleString()
      });
    }
  });

  return entries;
}
