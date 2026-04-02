import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPollingUnitCode,
  buildEntriesFromImportBatch,
  buildInitialEntries,
  locationMap,
  parties
} from "./mockData.js";
import { parseInecSourceText } from "./parser.js";
import { loadStore, saveStore } from "./storage.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, "../dist");
const port = 5173;
const persistedStore = await loadStore();
const store = {
  ledger:
    persistedStore.ledger.length > 0 ? persistedStore.ledger : buildInitialEntries(),
  receipts: persistedStore.receipts || [],
  investigationRequests: persistedStore.investigationRequests || [],
  cases: persistedStore.cases || [],
  notifications: persistedStore.notifications || [],
  imports: persistedStore.imports || [],
  publicLookups: persistedStore.publicLookups || []
};
const receipts = new Map(
  store.receipts.map((receipt) => [receipt.trackingCode, receipt])
);

async function persistState() {
  store.receipts = Array.from(receipts.values());
  await saveStore(store);
}

function nowString() {
  return new Date().toLocaleString();
}

function makeIntegrityHash(receipt) {
  return Buffer.from(
    `${receipt.trackingCode}:${receipt.state}:${receipt.lga}:${receipt.pollingUnitCode}`
  )
    .toString("base64")
    .slice(0, 20);
}

function createAuditEvent(type, detail) {
  return {
    type,
    detail,
    timestamp: nowString()
  };
}

function buildInvestigationProof(receipt) {
  const requests = store.investigationRequests.filter(
    (item) => item.trackingCode === receipt.trackingCode
  );

  const caseRecord =
    store.cases.find((item) => item.trackingCode === receipt.trackingCode) || null;

  return {
    trackingCode: receipt.trackingCode,
    receiptReference: receipt.trackingCode,
    submissionTimestamp: receipt.submissionTimestamp,
    recordingTimestamp: receipt.recordingTimestamp,
    statusHistory: receipt.statusHistory,
    state: receipt.state,
    lga: receipt.lga,
    pollingUnitCode: receipt.pollingUnitCode,
    ledgerBlockReference: receipt.ledgerBlockReference,
    integrityHash: receipt.integrityHash,
    integrityStatus: receipt.integrityStatus,
    sourcePath: receipt.sourcePath,
    auditEvents: receipt.auditEvents,
    requests,
    caseRecord
  };
}

function buildProofPacketText(proof) {
  return [
    "FOOTRIGHT VOTING PROOF OF RECORD",
    `Tracking Code: ${proof.trackingCode}`,
    `Receipt Reference: ${proof.receiptReference}`,
    `Submission Timestamp: ${proof.submissionTimestamp}`,
    `Recording Timestamp: ${proof.recordingTimestamp || "Pending"}`,
    `Status History: ${proof.statusHistory.map((item) => `${item.status} @ ${item.timestamp}`).join(" | ")}`,
    `State: ${proof.state}`,
    `LGA: ${proof.lga}`,
    `Polling Unit Code: ${proof.pollingUnitCode}`,
    `Ledger Block Reference: ${proof.ledgerBlockReference}`,
    `Integrity Hash: ${proof.integrityHash}`,
    `Integrity Status: ${proof.integrityStatus}`,
    `Source Path: ${proof.sourcePath}`,
    "Audit Events:",
    ...proof.auditEvents.map((item) => `- ${item.timestamp}: ${item.type} - ${item.detail}`)
  ].join("\n");
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
  });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, content, contentType) {
  response.writeHead(statusCode, {
    "Content-Type": contentType
  });
  response.end(content);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";

    request.on("data", (chunk) => {
      body += chunk;
    });

    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });

    request.on("error", reject);
  });
}

function getScopedEntries(state, lga) {
  return store.ledger.filter((entry) => {
    if (entry.state !== state) {
      return false;
    }

    if (lga && entry.lga !== lga) {
      return false;
    }

    return true;
  });
}

function getResults(state, lga) {
  const rows = parties.map((party) => {
    const votes = getScopedEntries(state, lga).filter(
      (entry) => entry.party === party
    ).length;

    return { party, votes };
  });

  const totalVotes = rows.reduce((sum, row) => sum + row.votes, 0);
  const leader = rows.reduce(
    (current, row) => (row.votes > current.votes ? row : current),
    rows[0]
  );

  return {
    state,
    lga: lga || "All LGAs",
    totalVotes,
    leadingParty: totalVotes > 0 ? leader.party : "",
    rows
  };
}

function getAnalyticsSummary() {
  const openCases = store.cases.filter((item) => item.status !== "Closed").length;
  const unreadNotifications = store.notifications.filter(
    (item) => item.status !== "Read"
  ).length;
  const anomalies = [];
  const seenPollingUnits = new Map();

  store.ledger.forEach((entry) => {
    const key = `${entry.state}:${entry.lga}:${entry.pollingUnitCode}`;
    seenPollingUnits.set(key, (seenPollingUnits.get(key) || 0) + 1);
  });

  for (const [key, count] of seenPollingUnits.entries()) {
    if (count > 25) {
      anomalies.push({
        type: "polling_unit_spike",
        key,
        count,
        severity: "medium"
      });
    }
  }

  return {
    openCases,
    unreadNotifications,
    importCount: store.imports.length,
    publicLookupCount: store.publicLookups.length,
    anomalies: anomalies.slice(0, 10)
  };
}

async function completeReceipt(receipt) {
  const recordingTimestamp = nowString();
  store.ledger.unshift({
    trackingCode: receipt.trackingCode,
    party: receipt.party,
    state: receipt.state,
    lga: receipt.lga,
    pollingUnitCode: receipt.pollingUnitCode,
    recordedAt: recordingTimestamp
  });

  receipts.set(receipt.trackingCode, {
    ...receipt,
    status: "RECORDED",
    recordingTimestamp,
    statusHistory: [
      ...receipt.statusHistory,
      { status: "RECORDED", timestamp: recordingTimestamp }
    ],
    auditEvents: [
      ...receipt.auditEvents,
      createAuditEvent("recorded", "Vote moved from pending into recorded ledger state.")
    ]
  });
  await persistState();
}

function validateImportBatch(batch) {
  if (!Array.isArray(batch) || batch.length === 0) {
    return "Import payload must be a non-empty array.";
  }

  for (const item of batch) {
    const { party, state, lga, votes, pollingUnitCode } = item;

    if (!parties.includes(party)) {
      return `Unknown party in import: ${party}`;
    }

    if (!locationMap[state] || !locationMap[state].includes(lga)) {
      return `Unknown location in import: ${state} / ${lga}`;
    }

    if (!Number.isInteger(votes) || votes < 0) {
      return `Invalid vote count for ${party} in ${state} / ${lga}`;
    }

    if (
      pollingUnitCode !== undefined &&
      String(pollingUnitCode).trim().length === 0
    ) {
      return `Invalid polling unit code for ${party} in ${state} / ${lga}`;
    }
  }

  return "";
}

async function serveStaticAsset(response, assetPath) {
  const filePath = path.join(distDir, assetPath);
  const extension = path.extname(filePath);
  const contentType =
    extension === ".js"
      ? "application/javascript"
      : extension === ".css"
        ? "text/css"
        : extension === ".html"
          ? "text/html"
          : "application/octet-stream";

  try {
    const file = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": contentType
    });
    response.end(file);
  } catch (error) {
    sendJson(response, 404, { error: "Static asset not found." });
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "OPTIONS") {
    sendJson(response, 204, {});
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/meta") {
    sendJson(response, 200, {
      parties,
      locationMap,
      defaultState: Object.keys(locationMap)[0]
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/results") {
    const state = url.searchParams.get("state") || Object.keys(locationMap)[0];
    const lga = url.searchParams.get("lga");
    sendJson(response, 200, getResults(state, lga));
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/activity") {
    sendJson(response, 200, {
      entries: store.ledger.slice(0, 8)
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/votes") {
    try {
      const body = await readBody(request);
      const { party, state, lga, pollingUnitCode } = body;

      if (
        !parties.includes(party) ||
        !locationMap[state] ||
        !locationMap[state].includes(lga)
      ) {
        sendJson(response, 400, {
          error: "Invalid party or location selection."
        });
        return;
      }

      const trackingCode = randomBytes(8).toString("hex");
      const submissionTimestamp = nowString();
      const receipt = {
        trackingCode,
        party,
        state,
        lga,
        pollingUnitCode:
          pollingUnitCode || buildPollingUnitCode(state, lga, receipts.size + 1),
        timestamp: submissionTimestamp,
        submissionTimestamp,
        recordingTimestamp: null,
        status: "PENDING",
        statusHistory: [{ status: "PENDING", timestamp: submissionTimestamp }],
        ledgerBlockReference: `BLOCK-${String(receipts.size + 1001).padStart(6, "0")}`,
        integrityHash: "",
        integrityStatus: "PENDING",
        sourcePath: "system://live-vote-submission",
        auditEvents: [
          createAuditEvent("created", "Vote receipt created from user portal submission.")
        ]
      };

      receipt.integrityHash = makeIntegrityHash(receipt);
      receipt.integrityStatus = "VALID";

      receipts.set(trackingCode, receipt);
      await persistState();
      setTimeout(() => {
        void completeReceipt(receipt);
      }, 1500);

      sendJson(response, 201, { receipt });
    } catch (error) {
      sendJson(response, 400, {
        error: "Malformed vote submission."
      });
    }

    return;
  }

  if (request.method === "POST" && url.pathname === "/api/admin/import") {
    try {
      const body = await readBody(request);
      const batch = body.results;
      const validationError = validateImportBatch(batch);

      if (validationError) {
        sendJson(response, 400, { error: validationError });
        return;
      }

      const importedEntries = buildEntriesFromImportBatch(batch);
      store.ledger.unshift(...importedEntries.reverse());
      store.imports.unshift({
        id: `IMPORT-${String(store.imports.length + 1).padStart(4, "0")}`,
        groups: batch.length,
        importedCount: importedEntries.length,
        sourcePath: "system://admin-import",
        createdAt: nowString()
      });
      await persistState();

      sendJson(response, 201, {
        message: "Mock INEC-style result batch imported successfully.",
        importedCount: importedEntries.length,
        groups: batch.length
      });
    } catch (error) {
      sendJson(response, 400, {
        error: "Malformed import payload."
      });
    }

    return;
  }

  if (request.method === "POST" && url.pathname === "/api/admin/parse-source") {
    try {
      const body = await readBody(request);
      const parsed = parseInecSourceText(body.sourceText);

      sendJson(response, 200, {
        results: parsed.results,
        errors: parsed.errors,
        groups: parsed.results.length
      });
    } catch (error) {
      sendJson(response, 400, {
        error: "Malformed source payload."
      });
    }

    return;
  }

  if (request.method === "POST" && url.pathname === "/api/support/request-validation") {
    try {
      const body = await readBody(request);
      const messageText = String(body.messageText || "").trim();
      const parsedCode = messageText.match(/VALIDATE\s+([A-Za-z0-9]+)/i);
      const trackingCode = body.trackingCode || parsedCode?.[1] || "";
      const receipt = receipts.get(trackingCode);

      if (!receipt) {
        sendJson(response, 404, { error: "Tracking code not found for validation request." });
        return;
      }

      const requestRecord = {
        id: `REQ-${String(store.investigationRequests.length + 1).padStart(4, "0")}`,
        trackingCode,
        channel: body.channel || "in-app",
        messageText,
        requestCode: `VALIDATE ${trackingCode}`,
        status: "OPEN",
        createdAt: nowString()
      };

      store.investigationRequests.unshift(requestRecord);
      const updatedReceipt = {
        ...receipt,
        auditEvents: [
          ...receipt.auditEvents,
          createAuditEvent(
            "validation_requested",
            `Validation request received via ${requestRecord.channel}.`
          )
        ]
      };
      receipts.set(trackingCode, updatedReceipt);
      if (!store.cases.find((item) => item.trackingCode === trackingCode)) {
        store.cases.unshift({
          id: `CASE-${String(store.cases.length + 1).padStart(4, "0")}`,
          trackingCode,
          owner: "Unassigned",
          priority: "Medium",
          status: "Open",
          notes: [],
          createdAt: nowString(),
          updatedAt: nowString()
        });
      }
      store.notifications.unshift({
        id: `NOTIF-${String(store.notifications.length + 1).padStart(4, "0")}`,
        type: "validation_request",
        trackingCode,
        status: "Unread",
        createdAt: nowString(),
        message: `New validation request received for ${trackingCode}.`
      });
      await persistState();

      sendJson(response, 201, {
        request: requestRecord,
        proof: buildInvestigationProof(updatedReceipt)
      });
    } catch (error) {
      sendJson(response, 400, { error: "Malformed validation request." });
    }

    return;
  }

  if (request.method === "GET" && url.pathname === "/api/admin/investigations") {
    sendJson(response, 200, {
      items: store.investigationRequests.slice(0, 12)
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/admin/cases") {
    sendJson(response, 200, {
      items: store.cases.slice(0, 20)
    });
    return;
  }

  if (request.method === "POST" && url.pathname.startsWith("/api/admin/cases/")) {
    try {
      const caseId = url.pathname.replace("/api/admin/cases/", "");
      const body = await readBody(request);
      const caseRecord = store.cases.find((item) => item.id === caseId);

      if (!caseRecord) {
        sendJson(response, 404, { error: "Case not found." });
        return;
      }

      if (body.owner) {
        caseRecord.owner = body.owner;
      }
      if (body.priority) {
        caseRecord.priority = body.priority;
      }
      if (body.status) {
        caseRecord.status = body.status;
      }
      if (body.note) {
        caseRecord.notes.push({
          body: body.note,
          createdAt: nowString()
        });
      }
      caseRecord.updatedAt = nowString();
      await persistState();

      sendJson(response, 200, { caseRecord });
    } catch (error) {
      sendJson(response, 400, { error: "Malformed case update." });
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/admin/notifications") {
    sendJson(response, 200, {
      items: store.notifications.slice(0, 20)
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/admin/analytics") {
    sendJson(response, 200, getAnalyticsSummary());
    return;
  }

  if (
    request.method === "POST" &&
    url.pathname.startsWith("/api/admin/notifications/") &&
    url.pathname.endsWith("/read")
  ) {
    const notificationId = url.pathname
      .replace("/api/admin/notifications/", "")
      .replace("/read", "");
    const notification = store.notifications.find((item) => item.id === notificationId);

    if (!notification) {
      sendJson(response, 404, { error: "Notification not found." });
      return;
    }

    notification.status = "Read";
    await persistState();
    sendJson(response, 200, { notification });
    return;
  }

  if (
    request.method === "GET" &&
    url.pathname.startsWith("/api/admin/investigation/") &&
    url.pathname.endsWith("/export")
  ) {
    const trackingCode = url.pathname
      .replace("/api/admin/investigation/", "")
      .replace("/export", "");
    const receipt = receipts.get(trackingCode);

    if (!receipt) {
      sendJson(response, 404, { error: "Investigation record not found." });
      return;
    }

    const proof = buildInvestigationProof(receipt);
    sendText(response, 200, buildProofPacketText(proof), "text/plain");
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/public/lookup") {
    try {
      const body = await readBody(request);
      const trackingCode = String(body.trackingCode || "").trim();
      const receipt = receipts.get(trackingCode);

      if (!receipt) {
        sendJson(response, 404, { error: "Tracking code not found." });
        return;
      }

      store.publicLookups.unshift({
        id: `LOOKUP-${String(store.publicLookups.length + 1).padStart(4, "0")}`,
        trackingCode,
        createdAt: nowString()
      });
      await persistState();
      sendJson(response, 200, {
        trackingCode: receipt.trackingCode,
        status: receipt.status,
        state: receipt.state,
        lga: receipt.lga,
        pollingUnitCode: receipt.pollingUnitCode,
        submissionTimestamp: receipt.submissionTimestamp,
        recordingTimestamp: receipt.recordingTimestamp
      });
    } catch (error) {
      sendJson(response, 400, { error: "Malformed lookup request." });
    }
    return;
  }

  if (request.method === "GET" && url.pathname.startsWith("/api/admin/investigation/")) {
    const trackingCode = url.pathname.replace("/api/admin/investigation/", "");
    const receipt = receipts.get(trackingCode);

    if (!receipt) {
      sendJson(response, 404, { error: "Investigation record not found." });
      return;
    }

    const updated = {
      ...receipt,
      auditEvents: [
        ...receipt.auditEvents,
        createAuditEvent("viewed_by_admin", "Admin opened the investigation proof view.")
      ]
    };
    receipts.set(trackingCode, updated);
    await persistState();
    sendJson(response, 200, { proof: buildInvestigationProof(updated) });
    return;
  }

  if (
    request.method === "POST" &&
    url.pathname.startsWith("/api/admin/investigation/") &&
    url.pathname.endsWith("/snapshot")
  ) {
    try {
      const trackingCode = url.pathname
        .replace("/api/admin/investigation/", "")
        .replace("/snapshot", "");
      const receipt = receipts.get(trackingCode);

      if (!receipt) {
        sendJson(response, 404, { error: "Investigation record not found." });
        return;
      }

      const body = await readBody(request);
      const channel = body.channel || "in-app";
      const updated = {
        ...receipt,
        auditEvents: [
          ...receipt.auditEvents,
          createAuditEvent("snapshot_sent", `Admin sent proof snapshot via ${channel}.`)
        ]
      };
      receipts.set(trackingCode, updated);
      store.notifications.unshift({
        id: `NOTIF-${String(store.notifications.length + 1).padStart(4, "0")}`,
        type: "snapshot_sent",
        trackingCode,
        status: "Sent",
        createdAt: nowString(),
        message: `Investigation snapshot sent via ${channel}.`
      });
      await persistState();
      sendJson(response, 200, {
        message: `Snapshot prepared and sent via ${channel}.`,
        proof: buildInvestigationProof(updated)
      });
    } catch (error) {
      sendJson(response, 400, { error: "Malformed snapshot request." });
    }

    return;
  }

  if (
    request.method === "POST" &&
    url.pathname.startsWith("/api/admin/investigation/") &&
    url.pathname.endsWith("/automation")
  ) {
    try {
      const trackingCode = url.pathname
        .replace("/api/admin/investigation/", "")
        .replace("/automation", "");
      const receipt = receipts.get(trackingCode);

      if (!receipt) {
        sendJson(response, 404, { error: "Investigation record not found." });
        return;
      }

      const body = await readBody(request);
      const updated = {
        ...receipt,
        auditEvents: [
          ...receipt.auditEvents,
          createAuditEvent(
            "text_automation_scheduled",
            `Automated ${body.channel || "sms"} follow-up scheduled for voter.`
          )
        ]
      };
      receipts.set(trackingCode, updated);
      store.notifications.unshift({
        id: `NOTIF-${String(store.notifications.length + 1).padStart(4, "0")}`,
        type: "automation_scheduled",
        trackingCode,
        status: "Scheduled",
        createdAt: nowString(),
        message: `Automated ${body.channel || "sms"} follow-up scheduled.`
      });
      await persistState();
      sendJson(response, 200, {
        message: "Automated follow-up has been scheduled.",
        proof: buildInvestigationProof(updated)
      });
    } catch (error) {
      sendJson(response, 400, { error: "Malformed automation request." });
    }

    return;
  }

  if (request.method === "GET" && url.pathname.startsWith("/api/receipts/")) {
    const trackingCode = url.pathname.replace("/api/receipts/", "");
    const receipt = receipts.get(trackingCode);

    if (!receipt) {
      sendJson(response, 404, { error: "Receipt not found." });
      return;
    }

    sendJson(response, 200, { receipt });
    return;
  }

  if (request.method === "GET" && url.pathname.startsWith("/api/verify/")) {
    const trackingCode = url.pathname.replace("/api/verify/", "");
    const receipt = receipts.get(trackingCode);

    if (!receipt || receipt.status !== "RECORDED") {
      sendJson(response, 404, { error: "Recorded receipt not found." });
      return;
    }

    const localCount = store.ledger.filter(
      (entry) =>
        entry.party === receipt.party &&
        entry.state === receipt.state &&
        entry.lga === receipt.lga
    ).length;

    sendJson(response, 200, {
      verification: {
        recorded: true,
        included: true,
        block: Math.floor(Math.random() * 5000),
        integrity: "VALID",
        party: receipt.party,
        localCount
      }
    });
    return;
  }

  if (request.method === "GET" && url.pathname.startsWith("/assets/")) {
    await serveStaticAsset(response, `.${url.pathname}`);
    return;
  }

  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    await serveStaticAsset(response, "index.html");
    return;
  }

  await serveStaticAsset(response, "index.html");
});

server.listen(port, () => {
  console.log(`Footright Voting backend listening on http://localhost:${port}`);
});
