import { useState, useMemo, useEffect, useCallback } from "react";
import {
  ApolloClient,
  InMemoryCache,
  gql,
  HttpLink,
  split,
} from "@apollo/client";
import {
  ApolloProvider,
  useMutation,
  useSubscription,
} from "@apollo/client/react";
import { GraphQLWsLink } from "@apollo/client/link/subscriptions";
import { createClient } from "graphql-ws";
import { getMainDefinition } from "@apollo/client/utilities";
import "./App.css";

type Screen = "ip" | "login" | "status" | "settings";

const LOGIN_MUTATION = gql`
  mutation ($username: String!, $password: String!) {
    auth {
      login(username: $username, password: $password) {
        ... on Error {
          message
          __typename
        }
        __typename
      }
      __typename
    }
  }
`;

const BOSMINER_INFO_SUBSCRIPTION = gql`
  subscription {
    bosminerInfo {
      ... on BosminerInfoSample {
        fans {
          name
          rpm
          speed
        }
        poolGroups {
          name
          pools {
            active
            status
            url
            user
          }
        }
        summary {
          bestShare
          foundBlocks
          poolStatus
          tunerStatus
          power {
            approxConsumptionW
            efficiencyWMhs
            limitW
          }
          realHashrate {
            mhs15M
            mhs1M
            mhs24H
            mhs5M
            mhs5S
            mhsAv
          }
          temperature {
            degreesC
            name
          }
        }
        tempCtrl {
          dangerousC
          hotC
          targetC
        }
        timestamp
        workSolver {
          name
          realHashrate {
            mhs5S
            mhsAv
          }
          childSolvers {
            name
            realHashrate {
              mhs5S
              mhsAv
            }
          }
        }
      }
    }
  }
`;

const UPDATE_AUTOTUNING_MUTATION = gql`
  mutation ($tuneInput: AutotuningIn!, $apply: Boolean!) {
    bosminer {
      config {
        updateAutotuning(input: $tuneInput, apply: $apply) {
          ... on AttributeError {
            message
            __typename
          }
          ... on AutotuningError {
            mode
            message
            performanceScaling {
              powerStep
              shutdownDuration
              minPowerTarget
              hashrateStep
              minHashrateTarget
              __typename
            }
            powerTarget
            hashrateTarget
            __typename
          }
          ... on AutotuningOut {
            __typename
          }
          __typename
        }
        __typename
      }
      __typename
    }
  }
`;

const UPDATE_TEMP_FANS_MUTATION = gql`
  mutation ($input: TempAndFansIn!, $apply: Boolean!) {
    bosminer {
      config {
        updateTempAndFans(input: $input, apply: $apply) {
          ... on AttributeError {
            message
            __typename
          }
          ... on TempAndFansError {
            message
            targetTemp
            hotTemp
            dangerousTemp
            speed
            minFans
            immersionModeEnabled
            __typename
          }
          ... on TempAndFansOut {
            __typename
          }
          __typename
        }
        __typename
      }
      __typename
    }
  }
`;

function AppContent({
  ip,
  setIp,
  setScreen,
  screen,
  onSessionChange,
}: {
  ip: string;
  setIp: (ip: string) => void;
  setScreen: (s: Screen) => void;
  screen: Screen;
  onSessionChange: (session: string | null) => void;
}) {
  const [username, setUsername] = useState("root");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [powerTarget, setPowerTarget] = useState<number>(651);
  const [hotTemp, setHotTemp] = useState<number>(79);
  const [dangerousTemp, setDangerousTemp] = useState<number>(88);
  const [fanSpeed, setFanSpeed] = useState<number>(77);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [login, { loading: loginLoading }] = useMutation<{
    auth: { login: { __typename: string; message?: string } };
  }>(LOGIN_MUTATION);

  const [updateAutotuning, { loading: tuningLoading }] = useMutation<{
    bosminer: {
      config: {
        updateAutotuning: {
          __typename: string;
          message?: string;
        };
      };
    };
  }>(UPDATE_AUTOTUNING_MUTATION);

  const [updateTempAndFans, { loading: tempFansLoading }] = useMutation<{
    bosminer: {
      config: {
        updateTempAndFans: {
          __typename: string;
          message?: string;
          hotTemp?: string | null;
          dangerousTemp?: string | null;
          targetTemp?: string | null;
          speed?: string | null;
          minFans?: string | null;
          immersionModeEnabled?: string | null;
        };
      };
    };
  }>(UPDATE_TEMP_FANS_MUTATION);

  const { data: subscriptionData } = useSubscription<any>(
    BOSMINER_INFO_SUBSCRIPTION
  );

  const minerInfo = subscriptionData?.bosminerInfo;
  const summary = minerInfo?.summary;
  const realHashrate = summary?.realHashrate?.mhs5S;
  const powerUsage = summary?.power?.approxConsumptionW;
  const powerLimit = summary?.power?.limitW;
  const efficiency = summary?.power?.efficiencyWMhs;
  const temperature = summary?.temperature?.degreesC;
  const fans = minerInfo?.fans || [];

  const handleIpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (ip) {
      setError(null);
      setScreen("login");
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const { data } = await login({ variables: { username, password } });
      const loginResult = data?.auth?.login;

      if (loginResult?.__typename === "Error") {
        setError(loginResult.message || "Unknown login error");
      } else {
        // Extract session_id from cookies after successful login
        const cookies = document.cookie.split(";");
        const sessionCookie = cookies.find((c) =>
          c.trim().startsWith("session_id=")
        );
        const sessionId = sessionCookie?.split("=")[1]?.trim() || null;
        console.log("Session ID captured:", sessionId);
        onSessionChange(sessionId);
        setScreen("status");
      }
    } catch (err: any) {
      setError(err.message || "Login failed");
    }
  };

  const handleTuningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const errors: string[] = [];
    let success = true;

    // Submit power target
    try {
      const { data } = await updateAutotuning({
        variables: {
          tuneInput: { powerTarget: Number(powerTarget) },
          apply: true,
        },
      });

      const result = data?.bosminer?.config?.updateAutotuning;
      if (
        result?.__typename === "AutotuningError" ||
        result?.__typename === "AttributeError"
      ) {
        errors.push(result.message || "Failed to update power target");
        success = false;
      }
    } catch (err: any) {
      errors.push(err.message || "Failed to update power target");
      success = false;
    }

    // Submit temp and fans
    try {
      const { data } = await updateTempAndFans({
        variables: {
          input: {
            hotTemp: Number(hotTemp),
            dangerousTemp: Number(dangerousTemp),
            speed: Number(fanSpeed),
          },
          apply: true,
        },
      });

      const result = data?.bosminer?.config?.updateTempAndFans;
      if (
        result?.__typename === "TempAndFansError" ||
        result?.__typename === "AttributeError"
      ) {
        errors.push(result.message || "Failed to update temperature/fans");
        success = false;
      }
    } catch (err: any) {
      errors.push(err.message || "Failed to update temperature/fans");
      success = false;
    }

    if (errors.length > 0) {
      setError(errors.join(" | "));
    }
    if (success) {
      setSuccessMsg("All settings applied successfully!");
    }
  };

  return (
    <div className="container">
      {screen === "ip" && (
        <div className="card">
          <h1>Miner IP</h1>
          <form onSubmit={handleIpSubmit}>
            <input
              type="text"
              placeholder="e.g. 192.168.1.27"
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              required
            />
            <button type="submit">Connect</button>
          </form>
        </div>
      )}

      {screen === "login" && (
        <div className="card">
          <h1>Login</h1>
          <p>Connected to: {ip}</p>
          <form onSubmit={handleLoginSubmit}>
            <input
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error && (
              <p style={{ color: "#ff6b6b", fontSize: "0.8rem" }}>{error}</p>
            )}
            <button type="submit" disabled={loginLoading}>
              {loginLoading ? "Logging in..." : "Login"}
            </button>
          </form>
          <button
            onClick={() => setScreen("ip")}
            style={{
              backgroundColor: "transparent",
              fontSize: "0.8rem",
              border: "none",
              color: "#888",
            }}
          >
            Back
          </button>
        </div>
      )}

      {screen === "status" && (
        <div className="card">
          <h1>Miner Status</h1>
          <p>{ip}</p>
          <div className="status-grid">
            <div className="status-item">
              <div className="status-label">Real Hashrate</div>
              <div className="status-value">
                {realHashrate
                  ? `${(realHashrate / 1000000).toFixed(2)} TH/s`
                  : "---"}
              </div>
            </div>
            <div className="status-item">
              <div className="status-label">Power Usage</div>
              <div className="status-value">
                {powerUsage ? `${powerUsage} W` : "---"} /{" "}
                {powerLimit ? `${powerLimit} W` : "---"}
              </div>
            </div>
            <div className="status-item">
              <div className="status-label">Est. Efficiency</div>
              <div className="status-value">
                {efficiency
                  ? `${(efficiency * 1000000).toFixed(2)} W/TH`
                  : "---"}
              </div>
            </div>
            <div className="status-item">
              <div className="status-label">Temperature</div>
              <div className="status-value">
                {temperature ? `${temperature.toFixed(1)}°C` : "---"}
              </div>
            </div>
            <div className="status-item">
              <div className="status-label">Fan Monitor</div>
              <div className="status-value" style={{ fontSize: "0.8rem" }}>
                {fans.length > 0
                  ? fans.slice(0, 2).map((f: any, i: number) => (
                      <div key={i}>
                        Fan{f.name}: {f.rpm}rpm ({f.speed}%)
                      </div>
                    ))
                  : "No fans detected"}
              </div>
            </div>
          </div>
          <button onClick={() => setScreen("settings")}>Configuration</button>
          <button
            onClick={() => setScreen("ip")}
            style={{
              backgroundColor: "transparent",
              fontSize: "0.8rem",
              border: "none",
              color: "#888",
            }}
          >
            Disconnect
          </button>
        </div>
      )}

      {screen === "settings" && (
        <div className="card">
          <h1>Configuration</h1>
          <form onSubmit={handleTuningSubmit}>
            <div>
              <div style={{ textAlign: "left", marginBottom: "0.5rem" }}>
                <label style={{ fontSize: "0.8rem" }}>
                  Power Target (Watts)
                </label>
                <input
                  type="number"
                  placeholder="e.g. 651"
                  value={powerTarget}
                  onChange={(e) => setPowerTarget(Number(e.target.value))}
                  required
                />
              </div>
              <div style={{ textAlign: "left", marginBottom: "0.5rem" }}>
                <label style={{ fontSize: "0.8rem" }}>Fan Speed (%)</label>
                <input
                  type="number"
                  placeholder="e.g. 77"
                  value={fanSpeed}
                  onChange={(e) => setFanSpeed(Number(e.target.value))}
                  required
                />
              </div>
              <div style={{ textAlign: "left", marginBottom: "0.5rem" }}>
                <label style={{ fontSize: "0.8rem" }}>
                  Hot Temp (°C) <i>Force fans to 100% if above</i>
                </label>
                <input
                  type="number"
                  placeholder="e.g. 79"
                  value={hotTemp}
                  onChange={(e) => setHotTemp(Number(e.target.value))}
                  required
                />
              </div>
              <div style={{ textAlign: "left", marginBottom: "0.5rem" }}>
                <label style={{ fontSize: "0.8rem" }}>
                  Dangerous Temp (°C) <i>Restart miner if above</i>
                </label>
                <input
                  type="number"
                  placeholder="e.g. 88"
                  value={dangerousTemp}
                  onChange={(e) => setDangerousTemp(Number(e.target.value))}
                  required
                />
              </div>
            </div>

            {error && (
              <p
                style={{
                  color: "#ff6b6b",
                  fontSize: "0.8rem",
                  marginTop: "1rem",
                }}
              >
                {error}
              </p>
            )}
            {successMsg && (
              <p
                style={{
                  color: "#4caf50",
                  fontSize: "0.8rem",
                  marginTop: "1rem",
                }}
              >
                {successMsg}
              </p>
            )}

            <button type="submit" disabled={tuningLoading || tempFansLoading}>
              {tuningLoading || tempFansLoading
                ? "Applying..."
                : "Save All Settings"}
            </button>
          </form>

          <button
            onClick={() => {
              setScreen("status");
              setError(null);
              setSuccessMsg(null);
            }}
            style={{
              backgroundColor: "transparent",
              fontSize: "0.8rem",
              border: "none",
              color: "#888",
              marginTop: "1rem",
            }}
          >
            Back to Status
          </button>
        </div>
      )}
    </div>
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>("ip");
  const [ip, setIp] = useState("192.168.1.27");
  const [session, setSession] = useState<string | null>(null);

  // Create Apollo Client dynamically
  const client = useMemo(() => {
    const isProxied = ip === "192.168.1.27";

    // Use the proxy for both HTTP and WS when connected to the target IP
    const httpUri = isProxied ? "/graphql" : `http://${ip}/graphql`;
    const wsUri = isProxied
      ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${
          window.location.host
        }/graphql`
      : `ws://${ip}/graphql`;

    const httpLink = new HttpLink({ uri: httpUri });

    const wsLink = new GraphQLWsLink(
      createClient({
        url: wsUri,
        webSocketImpl: class extends WebSocket {
          constructor(url: string) {
            super(url, "graphql-transport-ws");
          }
        },
        connectionParams: () => {
          // Server expects standard HTTP headers in the init payload
          const headers: Record<string, string> = {
            "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8",
            "Accept-Encoding": "gzip, deflate",
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
          };
          if (session) {
            headers["Cookie"] = `session_id=${session}`;
          }
          return { headers };
        },
        on: {
          connected: () => console.log("WebSocket connected"),
          closed: (event) => console.log("WebSocket closed", event),
          error: (error) => console.log("WebSocket error", error),
        },
      })
    );

    const splitLink = split(
      ({ query }) => {
        const definition = getMainDefinition(query);
        return (
          definition.kind === "OperationDefinition" &&
          definition.operation === "subscription"
        );
      },
      wsLink,
      httpLink
    );

    return new ApolloClient({
      link: splitLink,
      cache: new InMemoryCache(),
    });
  }, [ip, session]);

  const handleSessionChange = useCallback((newSession: string | null) => {
    console.log("Session updated:", newSession);
    setSession(newSession);
  }, []);

  return (
    <ApolloProvider client={client}>
      <AppContent
        ip={ip}
        setIp={setIp}
        setScreen={setScreen}
        screen={screen}
        onSessionChange={handleSessionChange}
      />
    </ApolloProvider>
  );
}

export default App;
