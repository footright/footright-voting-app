import { useEffect, useMemo, useState } from "react";

const SAMPLE_IMPORT = {
  results: [
    {
      party: "All Progressives Congress (APC)",
      state: "Lagos",
      lga: "Ikeja",
      votes: 18,
      pollingUnitCode: "PU-LAG-IKE-0001"
    },
    {
      party: "Labour Party (LP)",
      state: "Lagos",
      lga: "Eti-Osa",
      votes: 12,
      pollingUnitCode: "PU-LAG-ETI-0004"
    },
    {
      party: "African Democratic Congress (ADC)",
      state: "Federal Capital Territory",
      lga: "Bwari",
      votes: 7,
      pollingUnitCode: "PU-FED-BWA-0002"
    }
  ]
};

const SAMPLE_SOURCE = `party,state,lga,votes,pollingUnitCode
APC,Lagos,Ikeja,18,PU-LAG-IKE-0001
LP,Lagos,Eti-Osa,12,PU-LAG-ETI-0004
ADC,Federal Capital Territory,Bwari,7,PU-FED-BWA-0002`;

const USER_CREDENTIALS = {
  email: "voter@footright.demo",
  password: "vote123"
};

const ADMIN_CREDENTIALS = {
  email: "admin@footright.demo",
  password: "admin123"
};

function formatNumber(value) {
  return new Intl.NumberFormat().format(value ?? 0);
}

function createImportRow(parties, locationMap, fallbackState) {
  const state = fallbackState || Object.keys(locationMap)[0] || "";
  const lga = state && locationMap[state] ? locationMap[state][0] : "";

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    party: parties[0] || "",
    state,
    lga,
    votes: 10,
    pollingUnitCode: ""
  };
}

async function readJson(url, options) {
  const response = await fetch(url, options);

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  return response.json();
}

export default function App() {
  const [meta, setMeta] = useState(null);
  const [vote, setVote] = useState(null);
  const [stateName, setStateName] = useState("");
  const [lgaName, setLgaName] = useState("");
  const [pollingUnitCode, setPollingUnitCode] = useState("");
  const [resultsState, setResultsState] = useState("");
  const [resultsLga, setResultsLga] = useState("All LGAs");
  const [results, setResults] = useState(null);
  const [activity, setActivity] = useState([]);
  const [receipt, setReceipt] = useState(null);
  const [verification, setVerification] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [importRows, setImportRows] = useState([]);
  const [importJson, setImportJson] = useState(
    JSON.stringify(SAMPLE_IMPORT, null, 2)
  );
  const [sourceText, setSourceText] = useState(SAMPLE_SOURCE);
  const [parsedRows, setParsedRows] = useState([]);
  const [parseErrors, setParseErrors] = useState([]);
  const [importStatus, setImportStatus] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [activeMode, setActiveMode] = useState("landing");
  const [sessionRole, setSessionRole] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [selfServiceStatus, setSelfServiceStatus] = useState("");
  const [selfServiceLookup, setSelfServiceLookup] = useState(null);
  const [investigations, setInvestigations] = useState([]);
  const [selectedInvestigation, setSelectedInvestigation] = useState(null);
  const [cases, setCases] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [publicLookupCode, setPublicLookupCode] = useState("");
  const [publicLookupResult, setPublicLookupResult] = useState(null);

  async function loadResultsSnapshot(selectedState, selectedLga) {
    const query = new URLSearchParams({ state: selectedState });

    if (selectedLga && selectedLga !== "All LGAs") {
      query.set("lga", selectedLga);
    }

    const [resultsResponse, activityResponse] = await Promise.all([
      readJson(`/api/results?${query.toString()}`),
      readJson("/api/activity")
    ]);

    setResults(resultsResponse);
    setActivity(activityResponse.entries);
  }

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const metaResponse = await readJson("/api/meta");

        if (!active) {
          return;
        }

        const defaultState = metaResponse.defaultState;
        const defaultLga = metaResponse.locationMap[defaultState][0];

        setMeta(metaResponse);
        setStateName(defaultState);
        setLgaName(defaultLga);
        setResultsState(defaultState);
        setImportRows([
          createImportRow(
            metaResponse.parties,
            metaResponse.locationMap,
            defaultState
          )
        ]);
        await loadResultsSnapshot(defaultState, "All LGAs");
      } catch {
        if (active) {
          setError("Unable to load demo election data from the internal API.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    bootstrap();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!resultsState) {
      return;
    }

    let active = true;

    async function pollResults() {
      try {
        const query = new URLSearchParams({ state: resultsState });

        if (resultsLga !== "All LGAs") {
          query.set("lga", resultsLga);
        }

        const [resultsResponse, activityResponse] = await Promise.all([
          readJson(`/api/results?${query.toString()}`),
          readJson("/api/activity")
        ]);

        if (!active) {
          return;
        }

        setResults(resultsResponse);
        setActivity(activityResponse.entries);
        setError("");
      } catch {
        if (active) {
          setError("The demo backend is not responding right now.");
        }
      }
    }

    pollResults();
    const timer = window.setInterval(pollResults, 3000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [resultsState, resultsLga]);

  useEffect(() => {
    if (sessionRole !== "admin") {
      return;
    }

    let active = true;

    async function loadInvestigations() {
      try {
        const [investigationResponse, caseResponse, notificationResponse, analyticsResponse] =
          await Promise.all([
            readJson("/api/admin/investigations"),
            readJson("/api/admin/cases"),
            readJson("/api/admin/notifications"),
            readJson("/api/admin/analytics")
          ]);
        if (!active) {
          return;
        }
        setInvestigations(investigationResponse.items || []);
        setCases(caseResponse.items || []);
        setNotifications(notificationResponse.items || []);
        setAnalytics(analyticsResponse);
      } catch {
        if (active) {
          setError("Unable to load admin investigation requests.");
        }
      }
    }

    loadInvestigations();
    const timer = window.setInterval(loadInvestigations, 5000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [sessionRole]);

  useEffect(() => {
    if (!receipt || receipt.status === "RECORDED") {
      return;
    }

    let active = true;

    async function pollReceipt() {
      try {
        const receiptResponse = await readJson(
          `/api/receipts/${receipt.trackingCode}`
        );

        if (!active) {
          return;
        }

        setReceipt(receiptResponse.receipt);

        if (receiptResponse.receipt.status === "RECORDED") {
          setIsSubmitting(false);
          setResultsState(receiptResponse.receipt.state);
          setResultsLga(receiptResponse.receipt.lga);
        }
      } catch {
        if (active) {
          setIsSubmitting(false);
          setError("Receipt tracking failed. Please retry the vote submission.");
        }
      }
    }

    pollReceipt();
    const timer = window.setInterval(pollReceipt, 1000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [receipt]);

  useEffect(() => {
    if (receipt?.trackingCode) {
      setSelfServiceStatus("");
      setSelfServiceLookup(null);
    }
  }, [receipt?.trackingCode]);

  const states = meta ? Object.keys(meta.locationMap) : [];
  const lgaOptions = meta && stateName ? meta.locationMap[stateName] : [];
  const resultsLgaOptions =
    meta && resultsState ? meta.locationMap[resultsState] : [];
  const importTotalVotes = useMemo(
    () =>
      importRows.reduce(
        (sum, row) => sum + (Number.parseInt(row.votes, 10) || 0),
        0
      ),
    [importRows]
  );
  const parsedTotalVotes = useMemo(
    () =>
      parsedRows.reduce(
        (sum, row) => sum + (Number.parseInt(row.votes, 10) || 0),
        0
      ),
    [parsedRows]
  );

  function enterMode(mode) {
    setActiveMode(mode);
    setSessionRole("");
    setLoginEmail(
      mode === "admin" ? ADMIN_CREDENTIALS.email : USER_CREDENTIALS.email
    );
    setLoginPassword(
      mode === "admin" ? ADMIN_CREDENTIALS.password : USER_CREDENTIALS.password
    );
    setLoginError("");
  }

  function handleLogin() {
    const credentials =
      activeMode === "admin" ? ADMIN_CREDENTIALS : USER_CREDENTIALS;

    if (
      loginEmail.trim().toLowerCase() === credentials.email &&
      loginPassword === credentials.password
    ) {
      setSessionRole(activeMode);
      setLoginError("");
      return;
    }

    setLoginError("Invalid demo credentials for the selected portal.");
  }

  function signOut() {
    setSessionRole("");
    setActiveMode("landing");
    setLoginError("");
    setReceipt(null);
    setVerification(null);
    setSelfServiceStatus("");
    setSelfServiceLookup(null);
    setSelectedInvestigation(null);
    setPublicLookupCode("");
    setPublicLookupResult(null);
    setError("");
  }

  function updateImportRow(id, field, value) {
    if (!meta) {
      return;
    }

    setImportRows((current) =>
      current.map((row) => {
        if (row.id !== id) {
          return row;
        }

        if (field === "state") {
          return {
            ...row,
            state: value,
            lga: meta.locationMap[value][0]
          };
        }

        return {
          ...row,
          [field]: field === "votes" ? Number.parseInt(value, 10) || 0 : value
        };
      })
    );
  }

  function addImportRow() {
    if (!meta) {
      return;
    }

    setImportRows((current) => [
      ...current,
      createImportRow(
        meta.parties,
        meta.locationMap,
        resultsState || meta.defaultState
      )
    ]);
  }

  function removeImportRow(id) {
    setImportRows((current) =>
      current.length > 1 ? current.filter((row) => row.id !== id) : current
    );
  }

  function loadSampleRows() {
    if (!meta) {
      return;
    }

    setImportRows(
      SAMPLE_IMPORT.results.map((item, index) => ({
        id: `sample-${index + 1}`,
        ...item
      }))
    );
    setImportStatus("");
  }

  async function submitVote() {
    if (!vote || !stateName || !lgaName || isSubmitting) {
      return;
    }

    try {
      setIsSubmitting(true);
      setVerification(null);
      setError("");

      const response = await readJson("/api/votes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          party: vote,
          state: stateName,
          lga: lgaName,
          pollingUnitCode
        })
      });

      setReceipt(response.receipt);
    } catch {
      setIsSubmitting(false);
      setError("Vote submission failed because the backend did not accept it.");
    }
  }

  async function verifyVote() {
    if (!receipt || receipt.status !== "RECORDED") {
      return;
    }

    try {
      const response = await readJson(`/api/verify/${receipt.trackingCode}`);
      setVerification(response.verification);
    } catch {
      setError("Verification lookup failed.");
    }
  }

  async function importBatch(payload, fallbackMessage) {
    const response = await readJson("/api/admin/import", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    setImportStatus(
      `Imported ${formatNumber(response.importedCount)} votes across ${response.groups} result groups.`
    );
    await loadResultsSnapshot(resultsState, resultsLga);
    setError("");

    if (!response.importedCount) {
      setImportStatus(fallbackMessage);
    }
  }

  async function importStructuredResults() {
    try {
      setIsImporting(true);
      setImportStatus("");
      setError("");

      await importBatch(
        {
          results: importRows.map((row) => ({
            party: row.party,
            state: row.state,
            lga: row.lga,
            votes: Number.parseInt(row.votes, 10) || 0,
            pollingUnitCode: row.pollingUnitCode || ""
          }))
        },
        "No prepared rows were imported."
      );
    } catch {
      setImportStatus("Import failed. Check the entries and try again.");
    } finally {
      setIsImporting(false);
    }
  }

  async function importJsonResults() {
    try {
      setIsImporting(true);
      setImportStatus("");
      setError("");
      await importBatch(JSON.parse(importJson), "No JSON rows were imported.");
    } catch {
      setImportStatus(
        "JSON import failed. Check the payload structure and try again."
      );
    } finally {
      setIsImporting(false);
    }
  }

  async function parseSourceResults() {
    try {
      setIsParsing(true);
      setImportStatus("");
      setError("");

      const response = await readJson("/api/admin/parse-source", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          sourceText
        })
      });

      setParsedRows(response.results);
      setParseErrors(response.errors);

      if (response.results.length > 0) {
        setImportStatus(
          `Parsed ${formatNumber(response.results.length)} result groups from source text.`
        );
      } else {
        setImportStatus("No valid result groups were parsed from the source text.");
      }
    } catch {
      setImportStatus("Parser failed. Check the source format and try again.");
    } finally {
      setIsParsing(false);
    }
  }

  async function importParsedResults() {
    if (parsedRows.length === 0) {
      return;
    }

    try {
      setIsImporting(true);
      setImportStatus("");
      setError("");
      await importBatch({ results: parsedRows }, "No parsed rows were imported.");
    } catch {
      setImportStatus("Parsed import failed. Please parse again and retry.");
    } finally {
      setIsImporting(false);
    }
  }

  async function runSelfServiceValidation() {
    if (!receipt) {
      return;
    }

    try {
      const response = await readJson("/api/public/lookup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          trackingCode: receipt.trackingCode
        })
      });

      setSelfServiceLookup(response);
      setSelfServiceStatus("Self-service validation complete.");
    } catch {
      setSelfServiceLookup(null);
      setSelfServiceStatus("Self-service validation failed. Please try again.");
    }
  }

  async function openInvestigation(trackingCode) {
    try {
      const response = await readJson(`/api/admin/investigation/${trackingCode}`);
      setSelectedInvestigation(response.proof);
    } catch {
      setError("Unable to open the selected investigation proof.");
    }
  }

  async function sendSnapshot(channel) {
    if (!selectedInvestigation) {
      return;
    }

    try {
      const response = await readJson(
        `/api/admin/investigation/${selectedInvestigation.trackingCode}/snapshot`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ channel })
        }
      );
      setSelectedInvestigation(response.proof);
      setImportStatus(response.message);
    } catch {
      setError("Unable to send the investigation snapshot.");
    }
  }

  async function scheduleAutomation(channel) {
    if (!selectedInvestigation) {
      return;
    }

    try {
      const response = await readJson(
        `/api/admin/investigation/${selectedInvestigation.trackingCode}/automation`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ channel })
        }
      );
      setSelectedInvestigation(response.proof);
      setImportStatus(response.message);
    } catch {
      setError("Unable to schedule the voter follow-up automation.");
    }
  }

  async function exportProofPacket() {
    if (!selectedInvestigation) {
      return;
    }

    try {
      const response = await fetch(
        `/api/admin/investigation/${selectedInvestigation.trackingCode}/export`
      );
      const content = await response.text();
      const blob = new Blob([content], { type: "text/plain" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${selectedInvestigation.trackingCode}-proof.txt`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("Unable to export the proof packet.");
    }
  }

  async function handleSourceFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const text = await file.text();
    setSourceText(text);
    setImportStatus(`Loaded source file: ${file.name}`);
  }

  async function markNotificationRead(notificationId) {
    try {
      await readJson(`/api/admin/notifications/${notificationId}/read`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        }
      });
      setNotifications((current) =>
        current.map((item) =>
          item.id === notificationId ? { ...item, status: "Read" } : item
        )
      );
    } catch {
      setError("Unable to mark the notification as read.");
    }
  }

  async function updateCase(caseId, status) {
    try {
      const response = await readJson(`/api/admin/cases/${caseId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status,
          note: `Status changed to ${status} from admin console.`
        })
      });

      setCases((current) =>
        current.map((item) =>
          item.id === caseId ? response.caseRecord : item
        )
      );
    } catch {
      setError("Unable to update the investigation case.");
    }
  }

  async function runPublicLookup() {
    try {
      const response = await readJson("/api/public/lookup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          trackingCode: publicLookupCode
        })
      });
      setPublicLookupResult(response);
    } catch {
      setPublicLookupResult(null);
      setError("Public lookup failed for the requested tracking code.");
    }
  }

  if (loading) {
    return (
      <div className="auth-shell">
        <div className="auth-panel">
          <h2>Loading Footright Voting</h2>
          <p className="hint">
            Connecting to the internal demo API and loading normalized election
            data.
          </p>
        </div>
      </div>
    );
  }

  if (activeMode === "landing" || !sessionRole) {
    return (
      <div className="auth-shell">
        <div className="auth-hero">
          <div className="hero-badge-row">
            <p className="eyebrow">Footright Voting</p>
            <span className="hero-chip">Trusted Demo Environment</span>
          </div>

          <h1>Nigeria Election Experience Platform</h1>
          <p className="intro">
            A modern civic interface for secure voter participation and election
            operations oversight, designed to separate citizen actions from
            administrative workflows.
          </p>

          <div className="hero-stat-grid">
            <div className="hero-stat">
              <span>Coverage</span>
              <strong>37 States + FCT</strong>
            </div>
            <div className="hero-stat">
              <span>Geography</span>
              <strong>774 LGAs</strong>
            </div>
            <div className="hero-stat">
              <span>Traceability</span>
              <strong>Polling Unit Codes</strong>
            </div>
          </div>

          <div className="portal-grid">
            <button
              type="button"
              className={`portal-card ${activeMode === "user" ? "active" : ""}`}
              onClick={() => enterMode("user")}
            >
              <div className="portal-icon">U</div>
              <span className="portal-badge">User Portal</span>
              <strong>Voter Login</strong>
              <p>Cast a ballot, track your receipt, and verify your vote.</p>
            </button>

            <button
              type="button"
              className={`portal-card ${activeMode === "admin" ? "active" : ""}`}
              onClick={() => enterMode("admin")}
            >
              <div className="portal-icon admin">A</div>
              <span className="portal-badge">Admin Console</span>
              <strong>Election Operations</strong>
              <p>Import results, parse source files, and monitor live tallies.</p>
            </button>
          </div>
        </div>

        {activeMode !== "landing" && (
          <div className="auth-panel">
            <h2>{activeMode === "admin" ? "Admin Login" : "User Login"}</h2>
            <p className="hint">
              Demo credentials are prefilled so you can move quickly.
            </p>

            <label className="field">
              <span>Email</span>
              <input
                className="number-input"
                type="email"
                value={loginEmail}
                onChange={(event) => setLoginEmail(event.target.value)}
              />
            </label>

            <label className="field">
              <span>Password</span>
              <input
                className="number-input"
                type="password"
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
              />
            </label>

            <button type="button" className="submit" onClick={handleLogin}>
              Continue to {activeMode === "admin" ? "Admin Console" : "User Portal"}
            </button>

            {loginError && <p className="hint error-text">{loginError}</p>}

            <div className="credential-box">
              <strong>Demo credentials</strong>
              <p>
                {activeMode === "admin"
                  ? `${ADMIN_CREDENTIALS.email} / ${ADMIN_CREDENTIALS.password}`
                  : `${USER_CREDENTIALS.email} / ${USER_CREDENTIALS.password}`}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (sessionRole === "user") {
    return (
      <div className="user-shell">
        <div className="user-hero-card">
          <div>
            <p className="eyebrow">User Portal</p>
            <h1>Secure Voter Experience</h1>
            <p className="intro">
              Cast a ballot, attach a polling unit code, receive a receipt, and
              verify that your vote reached the ledger.
            </p>
          </div>
          <button type="button" className="secondary-button" onClick={signOut}>
            Sign Out
          </button>
        </div>

        {error && (
          <div className="card alert-card">
            <h2>Connection Notice</h2>
            <p className="hint">{error}</p>
          </div>
        )}

        <div className="user-grid">
          <div className="card glass-card">
            <h2>Cast Your Vote</h2>

            <div className="selectors">
              <label className="field">
                <span>State</span>
                <select
                  value={stateName}
                  onChange={(event) => {
                    const nextState = event.target.value;
                    setStateName(nextState);
                    setLgaName(meta.locationMap[nextState][0]);
                  }}
                  disabled={isSubmitting}
                >
                  {states.map((stateOption) => (
                    <option key={stateOption} value={stateOption}>
                      {stateOption}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Local Government Area</span>
                <select
                  value={lgaName}
                  onChange={(event) => setLgaName(event.target.value)}
                  disabled={isSubmitting}
                >
                  {lgaOptions.map((lgaOption) => (
                    <option key={lgaOption} value={lgaOption}>
                      {lgaOption}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Polling Unit Code</span>
                <input
                  className="number-input"
                  type="text"
                  value={pollingUnitCode}
                  onChange={(event) => setPollingUnitCode(event.target.value)}
                  disabled={isSubmitting}
                  placeholder="Optional booth code"
                />
              </label>
            </div>

            <div className="options">
              {meta.parties.map((party) => (
                <button
                  key={party}
                  type="button"
                  className={`option ${vote === party ? "selected" : ""}`}
                  onClick={() => setVote(party)}
                  disabled={isSubmitting}
                >
                  {party}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="submit"
              onClick={submitVote}
              disabled={!vote || !stateName || !lgaName || isSubmitting}
            >
              {isSubmitting ? "Submitting..." : "Submit Vote"}
            </button>
          </div>

          <div className="card info-card">
            <h2>Voter Guidance</h2>
            <p className="hint compact-hint">
              Follow the full voter path from ballot selection to ledger confirmation.
            </p>
            <div className="journey-list">
              <div className="journey-step">
                <span className="journey-number">1</span>
                <div>
                  <strong>Choose your party</strong>
                  <p>Pick a party and submit from your selected state and LGA.</p>
                </div>
              </div>
              <div className="journey-step">
                <span className="journey-number">2</span>
                <div>
                  <strong>Keep your receipt</strong>
                  <p>The receipt contains your tracking code and polling unit reference.</p>
                </div>
              </div>
              <div className="journey-step">
                <span className="journey-number">3</span>
                <div>
                  <strong>Verify after recording</strong>
                  <p>Your ledger verification unlocks once the backend marks the vote as recorded.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid-two">
          <div className="card">
            <h2>Keep Your Receipt</h2>
            {!receipt && (
              <p className="hint">
                Submit a vote to generate your tracking code, polling unit reference,
                and status timeline.
              </p>
            )}
            {receipt && (
              <>
                <p><strong>Tracking Code:</strong> {receipt.trackingCode}</p>
                <p><strong>Party:</strong> {receipt.party}</p>
                <p><strong>State:</strong> {receipt.state}</p>
                <p><strong>LGA:</strong> {receipt.lga}</p>
                <p><strong>Polling Unit Code:</strong> {receipt.pollingUnitCode}</p>
                <p><strong>Time:</strong> {receipt.timestamp}</p>
                <p>
                  <strong>Status:</strong>{" "}
                  <span className={`status ${receipt.status.toLowerCase()}`}>
                    {receipt.status}
                  </span>
                </p>
              </>
            )}
          </div>

          <div className="card">
            <h2>Verify After Recording</h2>
            <button
              type="button"
              className="verify"
              onClick={verifyVote}
              disabled={!receipt || receipt.status !== "RECORDED"}
            >
              Check Ledger
            </button>

            {!receipt && (
              <p className="hint">
                Verification becomes available after you submit a vote and receive a
                tracking code.
              </p>
            )}

            {receipt && receipt.status !== "RECORDED" && (
              <p className="hint">
                Verification unlocks once the backend marks your vote as recorded.
              </p>
            )}

            {verification && (
              <div className="verification">
                <p>Recorded: {verification.recorded ? "Yes" : "No"}</p>
                <p>Included in Batch: #{verification.block}</p>
                <p>Integrity: {verification.integrity}</p>
                <p>
                  Votes for {verification.party || receipt?.party} in this LGA:{" "}
                  {formatNumber(verification.localCount)}
                </p>
              </div>
            )}
          </div>
        </div>

        {receipt && (
          <div className="card">
            <h2>Self-Service Validation</h2>
            <p className="hint">
              Validate your receipt directly using your tracking code without waiting
              for an admin handoff.
            </p>

            <div className="investigation-proof">
              <p><strong>Tracking Code:</strong> {receipt.trackingCode}</p>
              <p><strong>Receipt Status:</strong> {receipt.status}</p>
              <p><strong>Polling Unit Code:</strong> {receipt.pollingUnitCode}</p>
            </div>

            <button type="button" className="submit" onClick={runSelfServiceValidation}>
              Run Self-Service Check
            </button>

            {selfServiceStatus && <p className="hint success-text">{selfServiceStatus}</p>}

            {selfServiceLookup && (
              <div className="investigation-proof">
                <p><strong>Status:</strong> {selfServiceLookup.status}</p>
                <p><strong>State:</strong> {selfServiceLookup.state}</p>
                <p><strong>LGA:</strong> {selfServiceLookup.lga}</p>
                <p><strong>Polling Unit Code:</strong> {selfServiceLookup.pollingUnitCode}</p>
                <p><strong>Submission:</strong> {selfServiceLookup.submissionTimestamp}</p>
                <p><strong>Recorded:</strong> {selfServiceLookup.recordingTimestamp || "Pending"}</p>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <p className="brand-kicker">Footright Voting</p>
          <h1>Election Ops</h1>
          <p className="sidebar-copy">
            Admin-style control room for mock INEC result intake, ballot tracing,
            and live national tallies.
          </p>
        </div>

        <div className="sidebar-panel">
          <span className="sidebar-label">Current View</span>
          <strong>{resultsState || "Nigeria"}</strong>
          <p>{resultsLga !== "All LGAs" ? resultsLga : "All LGAs"}</p>
        </div>

        <div className="sidebar-panel">
          <span className="sidebar-label">System Status</span>
          <strong>{error ? "Attention Needed" : "Operational"}</strong>
          <p>{error || "Parser, imports, and live tally pipeline are active."}</p>
        </div>

        <div className="sidebar-panel">
          <span className="sidebar-label">Data Scope</span>
          <strong>37 States + FCT</strong>
          <p>774 LGAs, polling unit codes, parser-assisted imports.</p>
        </div>

        <button type="button" className="secondary-button sidebar-signout" onClick={signOut}>
          Sign Out
        </button>
      </aside>

      <main className="dashboard-main">
        <div className="topbar">
          <div>
            <p className="eyebrow">Admin Console</p>
            <h2>Nigeria Ballot Tracking Dashboard</h2>
            <p className="intro">
              A more intentional control surface for election operations, source
              parsing, booth-level imports, and live tally monitoring.
            </p>
          </div>
          <div className="topbar-metrics">
            <div className="metric-chip">
              <span>Recorded Votes</span>
              <strong>{formatNumber(results?.totalVotes)}</strong>
            </div>
            <div className="metric-chip">
              <span>Prepared Import Votes</span>
              <strong>{formatNumber(importTotalVotes)}</strong>
            </div>
          </div>
        </div>

        {error && (
          <div className="card alert-card">
            <h2>Connection Notice</h2>
            <p className="hint">{error}</p>
          </div>
        )}

        <div className="card admin-card">
        <h2>Admin Import Dashboard</h2>
        <p className="intro compact">
          Add result groups directly, or parse raw INEC-style source text into the
          normalized backend format before importing.
        </p>

        <div className="admin-summary-grid">
          <div className="summary-card">
            <span className="summary-label">Prepared Groups</span>
            <strong>{formatNumber(importRows.length)}</strong>
          </div>
          <div className="summary-card">
            <span className="summary-label">Prepared Votes</span>
            <strong>{formatNumber(importTotalVotes)}</strong>
          </div>
        </div>

        <div className="admin-toolbar">
          <button type="button" className="secondary-button" onClick={addImportRow}>
            Add Result Group
          </button>
          <button type="button" className="secondary-button" onClick={loadSampleRows}>
            Load Sample Data
          </button>
        </div>

        <div className="import-rows">
          {importRows.map((row, index) => (
            <div className="import-row-card" key={row.id}>
              <div className="import-row-head">
                <strong>Result Group {index + 1}</strong>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => removeImportRow(row.id)}
                  disabled={importRows.length === 1}
                >
                  Remove
                </button>
              </div>

              <div className="selectors import-selectors">
                <label className="field">
                  <span>Party</span>
                  <select
                    value={row.party}
                    onChange={(event) =>
                      updateImportRow(row.id, "party", event.target.value)
                    }
                  >
                    {meta.parties.map((party) => (
                      <option key={party} value={party}>
                        {party}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>State</span>
                  <select
                    value={row.state}
                    onChange={(event) =>
                      updateImportRow(row.id, "state", event.target.value)
                    }
                  >
                    {states.map((stateOption) => (
                      <option key={stateOption} value={stateOption}>
                        {stateOption}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>LGA</span>
                  <select
                    value={row.lga}
                    onChange={(event) =>
                      updateImportRow(row.id, "lga", event.target.value)
                    }
                  >
                    {(meta.locationMap[row.state] || []).map((lgaOption) => (
                      <option key={lgaOption} value={lgaOption}>
                        {lgaOption}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Polling Unit Code</span>
                  <input
                    className="number-input"
                    type="text"
                    value={row.pollingUnitCode}
                    onChange={(event) =>
                      updateImportRow(
                        row.id,
                        "pollingUnitCode",
                        event.target.value
                      )
                    }
                  />
                </label>

                <label className="field">
                  <span>Votes</span>
                  <input
                    className="number-input"
                    type="number"
                    min="0"
                    value={row.votes}
                    onChange={(event) =>
                      updateImportRow(row.id, "votes", event.target.value)
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="submit"
          onClick={importStructuredResults}
          disabled={isImporting}
        >
          {isImporting ? "Importing..." : "Import Prepared Results"}
        </button>

        <div className="advanced-import-panel parser-panel">
          <h3>Source Parser</h3>
          <p className="hint compact-hint">
            Accepted formats: `party,state,lga,votes,pollingUnitCode`,
            `party|state|lga|votes|pollingUnitCode`, or `party: APC; state:
            Lagos; lga: Ikeja; votes: 18; pollingUnitCode: PU-LAG-IKE-0001`.
          </p>

            <label className="field">
              <span>Raw Source Text</span>
              <textarea
                className="import-editor"
                value={sourceText}
                onChange={(event) => setSourceText(event.target.value)}
                spellCheck="false"
              />
            </label>

            <label className="field">
              <span>Upload Source File</span>
              <input
                className="number-input"
                type="file"
                accept=".csv,.txt,.log"
                onChange={handleSourceFileUpload}
              />
            </label>

            <div className="admin-toolbar">
            <button
              type="button"
              className="secondary-button"
              onClick={parseSourceResults}
              disabled={isParsing}
            >
              {isParsing ? "Parsing..." : "Parse Source Text"}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={importParsedResults}
              disabled={isImporting || parsedRows.length === 0}
            >
              Import Parsed Results
            </button>
          </div>

          {(parsedRows.length > 0 || parseErrors.length > 0) && (
            <div className="parser-results">
              <div className="admin-summary-grid">
                <div className="summary-card">
                  <span className="summary-label">Parsed Groups</span>
                  <strong>{formatNumber(parsedRows.length)}</strong>
                </div>
                <div className="summary-card">
                  <span className="summary-label">Parsed Votes</span>
                  <strong>{formatNumber(parsedTotalVotes)}</strong>
                </div>
              </div>

              {parsedRows.length > 0 && (
                <div className="results-table compact-table">
                  <div className="results-table-head">
                    <span>Parsed Result</span>
                    <span>Votes</span>
                  </div>
                  {parsedRows.slice(0, 8).map((row, index) => (
                    <div
                      className="results-row"
                      key={`${row.party}-${row.state}-${row.lga}-${index}`}
                    >
                      <span>{`${row.party} / ${row.state} / ${row.lga} / ${row.pollingUnitCode || "Auto-generated PU code"}`}</span>
                      <strong>{formatNumber(row.votes)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {parseErrors.length > 0 && (
                <div className="parse-error-box">
                  <strong>Parser Warnings</strong>
                  {parseErrors.slice(0, 8).map((item) => (
                    <p key={item}>{item}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className="text-button advanced-toggle"
          onClick={() => setShowJsonImport((current) => !current)}
        >
          {showJsonImport ? "Hide Advanced JSON Import" : "Show Advanced JSON Import"}
        </button>

        {showJsonImport && (
          <div className="advanced-import-panel">
            <label className="field">
              <span>Advanced Import Payload</span>
              <textarea
                className="import-editor"
                value={importJson}
                onChange={(event) => setImportJson(event.target.value)}
                spellCheck="false"
              />
            </label>

            <button
              type="button"
              className="secondary-button full-width"
              onClick={importJsonResults}
              disabled={isImporting}
            >
              Import JSON Payload
            </button>
          </div>
        )}

        {importStatus && <p className="hint success-text">{importStatus}</p>}
      </div>

        <div className="card">
        <div className="results-header">
          <div>
            <h2>Live Party Results</h2>
            <p className="intro compact">
              Real-time totals from the internal normalized API, grouped by state
              and local government area.
            </p>
          </div>

          <div className="selectors selectors-compact">
            <label className="field">
              <span>View State</span>
              <select
                value={resultsState}
                onChange={(event) => {
                  const nextState = event.target.value;
                  setResultsState(nextState);
                  setResultsLga("All LGAs");
                }}
              >
                {states.map((stateOption) => (
                  <option key={stateOption} value={stateOption}>
                    {stateOption}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>View LGA</span>
              <select
                value={resultsLga}
                onChange={(event) => setResultsLga(event.target.value)}
              >
                <option value="All LGAs">All LGAs</option>
                {resultsLgaOptions.map((lgaOption) => (
                  <option key={lgaOption} value={lgaOption}>
                    {lgaOption}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <span className="summary-label">Recorded Votes</span>
            <strong>{formatNumber(results?.totalVotes)}</strong>
          </div>
          <div className="summary-card">
            <span className="summary-label">Leading Party</span>
            <strong>{results?.leadingParty || "No votes yet"}</strong>
          </div>
          <div className="summary-card">
            <span className="summary-label">Coverage</span>
            <strong>
              {resultsState}
              {resultsLga !== "All LGAs" ? ` / ${resultsLga}` : " / All LGAs"}
            </strong>
          </div>
        </div>

        <div className="results-table">
          <div className="results-table-head">
            <span>Political Party</span>
            <span>Recorded Votes</span>
          </div>

          {(results?.rows || []).map((row) => (
            <div className="results-row" key={row.party}>
              <span>{row.party}</span>
              <strong>{formatNumber(row.votes)}</strong>
            </div>
          ))}
        </div>
        </div>

        <div className="grid-two">
          {receipt && (
            <div className="card">
              <h2>Your Receipt</h2>
              <p><strong>Tracking Code:</strong> {receipt.trackingCode}</p>
              <p><strong>Party:</strong> {receipt.party}</p>
              <p><strong>State:</strong> {receipt.state}</p>
              <p><strong>LGA:</strong> {receipt.lga}</p>
              <p><strong>Polling Unit Code:</strong> {receipt.pollingUnitCode}</p>
              <p><strong>Time:</strong> {receipt.timestamp}</p>
              <p>
                <strong>Status:</strong>{" "}
                <span className={`status ${receipt.status.toLowerCase()}`}>
                  {receipt.status}
                </span>
              </p>
            </div>
          )}

          {receipt && (
            <div className="card">
              <h2>Verify Your Vote</h2>
              <button
                type="button"
                className="verify"
                onClick={verifyVote}
                disabled={receipt.status !== "RECORDED"}
              >
                Check Ledger
              </button>

              {receipt.status !== "RECORDED" && (
                <p className="hint">
                  Verification becomes available after the backend records your vote.
                </p>
              )}

              {verification && (
                <div className="verification">
                  <p>Recorded: {verification.recorded ? "Yes" : "No"}</p>
                  <p>Included in Batch: #{verification.block}</p>
                  <p>Integrity: {verification.integrity}</p>
                  <p>
                    Votes for {verification.party || receipt?.party} in this LGA:{" "}
                    {formatNumber(verification.localCount)}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card">
          <h2>Recent Ledger Activity</h2>

          {activity.length === 0 && (
            <p className="hint">
              No recorded votes yet. Submit a vote to extend the live feed.
            </p>
          )}

          {activity.length > 0 && (
            <div className="activity-list">
              {activity.map((entry) => (
                <div className="activity-item" key={entry.trackingCode}>
                  <strong>{entry.party}</strong>
                  <span>{entry.state} / {entry.lga}</span>
                  <span>{entry.pollingUnitCode || "Auto-generated PU code"}</span>
                  <span>{entry.recordedAt}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h2>Validation Investigations</h2>

          {investigations.length === 0 && (
            <p className="hint">
              No voter validation requests have been submitted yet.
            </p>
          )}

          {investigations.length > 0 && (
            <div className="investigation-list">
              {investigations.map((item) => (
                <button
                  type="button"
                  className="investigation-item"
                  key={item.id}
                  onClick={() => openInvestigation(item.trackingCode)}
                >
                  <strong>{item.requestCode}</strong>
                  <span>{item.channel}</span>
                  <span>{item.createdAt}</span>
                </button>
              ))}
            </div>
          )}

          {selectedInvestigation && (
            <div className="investigation-proof">
              <h3>Proof Of Record</h3>
              <p><strong>Tracking Code:</strong> {selectedInvestigation.trackingCode}</p>
              <p><strong>Receipt Reference:</strong> {selectedInvestigation.receiptReference}</p>
              <p><strong>Submission Timestamp:</strong> {selectedInvestigation.submissionTimestamp}</p>
              <p><strong>Recording Timestamp:</strong> {selectedInvestigation.recordingTimestamp || "Pending"}</p>
              <p><strong>State:</strong> {selectedInvestigation.state}</p>
              <p><strong>LGA:</strong> {selectedInvestigation.lga}</p>
              <p><strong>Polling Unit Code:</strong> {selectedInvestigation.pollingUnitCode}</p>
              <p><strong>Ledger Block Reference:</strong> {selectedInvestigation.ledgerBlockReference}</p>
              <p><strong>Integrity Hash:</strong> {selectedInvestigation.integrityHash}</p>
              <p><strong>Integrity Status:</strong> {selectedInvestigation.integrityStatus}</p>
              <p><strong>Source Path:</strong> {selectedInvestigation.sourcePath}</p>

              <div className="proof-section">
                <strong>Status History</strong>
                {selectedInvestigation.statusHistory.map((item) => (
                  <p key={`${item.status}-${item.timestamp}`}>{item.status} {"->"} {item.timestamp}</p>
                ))}
              </div>

              <div className="proof-section">
                <strong>Audit Events</strong>
                {selectedInvestigation.auditEvents.map((item, index) => (
                  <p key={`${item.type}-${index}`}>{item.timestamp}: {item.type} - {item.detail}</p>
                ))}
              </div>

              <div className="admin-toolbar">
                <button type="button" className="secondary-button" onClick={() => sendSnapshot("in-app")}>
                  Send Snapshot In-App
                </button>
                <button type="button" className="secondary-button" onClick={() => sendSnapshot("sms")}>
                  Send Snapshot By Text
                </button>
                <button type="button" className="secondary-button" onClick={() => scheduleAutomation("sms")}>
                  Schedule Text Automation
                </button>
                <button type="button" className="secondary-button" onClick={exportProofPacket}>
                  Export Proof Packet
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="grid-two">
          <div className="card">
            <h2>Operational Analytics</h2>
            <div className="admin-summary-grid">
              <div className="summary-card">
                <span className="summary-label">Open Cases</span>
                <strong>{formatNumber(analytics?.openCases)}</strong>
              </div>
              <div className="summary-card">
                <span className="summary-label">Unread Notifications</span>
                <strong>{formatNumber(analytics?.unreadNotifications)}</strong>
              </div>
              <div className="summary-card">
                <span className="summary-label">Imports</span>
                <strong>{formatNumber(analytics?.importCount)}</strong>
              </div>
              <div className="summary-card">
                <span className="summary-label">Public Lookups</span>
                <strong>{formatNumber(analytics?.publicLookupCount)}</strong>
              </div>
            </div>

            {analytics?.anomalies?.length > 0 && (
              <div className="proof-section">
                <strong>Result Anomalies</strong>
                {analytics.anomalies.map((item) => (
                  <p key={item.key}>{item.type}: {item.key} ({item.count})</p>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h2>Public Self-Service Lookup</h2>
            <label className="field">
              <span>Tracking Code</span>
              <input
                className="number-input"
                type="text"
                value={publicLookupCode}
                onChange={(event) => setPublicLookupCode(event.target.value)}
                placeholder="Enter receipt tracking code"
              />
            </label>
            <button type="button" className="submit" onClick={runPublicLookup}>
              Run Lookup
            </button>

            {publicLookupResult && (
              <div className="investigation-proof">
                <p><strong>Status:</strong> {publicLookupResult.status}</p>
                <p><strong>State:</strong> {publicLookupResult.state}</p>
                <p><strong>LGA:</strong> {publicLookupResult.lga}</p>
                <p><strong>Polling Unit Code:</strong> {publicLookupResult.pollingUnitCode}</p>
                <p><strong>Submission:</strong> {publicLookupResult.submissionTimestamp}</p>
                <p><strong>Recorded:</strong> {publicLookupResult.recordingTimestamp || "Pending"}</p>
              </div>
            )}
          </div>
        </div>

        <div className="grid-two">
          <div className="card">
            <h2>Investigation Cases</h2>
            {cases.length === 0 && <p className="hint">No cases created yet.</p>}
            {cases.length > 0 && (
              <div className="investigation-list">
                {cases.map((item) => (
                  <div className="investigation-item" key={item.id}>
                    <strong>{item.id}</strong>
                    <span>{item.trackingCode}</span>
                    <span>{item.priority} priority · {item.owner}</span>
                    <span>{item.status}</span>
                    <div className="admin-toolbar compact-toolbar">
                      <button type="button" className="secondary-button" onClick={() => updateCase(item.id, "In Review")}>
                        Mark In Review
                      </button>
                      <button type="button" className="secondary-button" onClick={() => updateCase(item.id, "Closed")}>
                        Close Case
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h2>Notification Center</h2>
            {notifications.length === 0 && <p className="hint">No notifications yet.</p>}
            {notifications.length > 0 && (
              <div className="investigation-list">
                {notifications.map((item) => (
                  <div className="investigation-item" key={item.id}>
                    <strong>{item.type}</strong>
                    <span>{item.message}</span>
                    <span>{item.createdAt}</span>
                    <span>{item.status}</span>
                    {item.status !== "Read" && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => markNotificationRead(item.id)}
                      >
                        Mark as Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
