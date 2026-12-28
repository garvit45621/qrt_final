// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openTrackingSocket, staffRequest } from "../../api/client";
import { QRTResponderDashboard } from "./QRTResponderDashboard";
import { useQrtTracking } from "./useQrtTracking";
vi.mock("../../api/client", () => ({
  openTrackingSocket: vi.fn(),
  staffRequest: vi.fn(),
}));
vi.mock("./RescueMap", () => ({
  RescueMap: ({ location }: { location: { latitude: number } }) => (
    <div role="region" aria-label="SOS map">
      GPS {location.latitude}
    </div>
  ),
}));
let status: string, ended: boolean, latitude: number;
const route = {
  id: "route-1",
  coordinates: [
    [77, 12],
    [77, 12.001],
  ],
  distanceMeters: 200,
  durationSeconds: 100,
  hazardIds: [],
  mappedHazardScore: 100,
  instructions: [],
};
const plan = () => ({
  id: "plan",
  sosId: "sos-1",
  generatedAt: new Date().toISOString(),
  reviewStatus: "pending",
  guidance: "Review",
  severity: "SOS · unconfirmed",
  location: {
    latitude,
    longitude: 77,
    accuracy: 5,
    received_at: new Date().toISOString(),
  },
  routes: [route],
  warnings: [],
  hazards: [],
  safeZones: [],
  availableResponders: [],
  ai: {
    status: "unavailable",
    guidance: null,
    reason: "Agnes AI is not configured.",
  },
  routeMode: "driving",
  scoreExplanation: "Mapped reports only.",
});
beforeEach(() => {
  status = "assigned";
  ended = false;
  latitude = 12.001;
  vi.mocked(openTrackingSocket).mockImplementation((_event, connected) => {
    connected(true);
    return { close: vi.fn() } as unknown as WebSocket;
  });
  vi.mocked(staffRequest).mockImplementation(async (path, init) => {
    if (path === "/assignments")
      return {
        assignments:
          status === "resolved"
            ? []
            : [
                {
                  id: "a-1",
                  emergency_id: "sos-1",
                  status,
                  sos_status: "RESPONDER_ON_THE_WAY",
                  created_at: new Date().toISOString(),
                  emergency: {
                    user_name: "Person One",
                    user_id: "person-1",
                    location_name: "North Gate",
                  },
                  history: [],
                },
              ],
      };
    if (path === "/tracking/sos-1/latest") {
      if (ended) throw Object.assign(new Error("Ended"), { status: 404 });
      return {
        sosId: "sos-1",
        name: "Person One",
        userId: "person-1",
        emergencyStatus: "RESPONDER_ON_THE_WAY",
        location: {
          latitude,
          longitude: 77,
          accuracy: 5,
          received_at: new Date().toISOString(),
        },
      };
    }
    if (path === "/agnes/rescue-plan/config")
      return {
        routingProvider: "routing.example",
        routeMode: "driving",
        aiConfigured: false,
      };
    if (path === "/agnes/rescue-plan") return { plan: plan() };
    if (path.endsWith("/review")) return { reviewStatus: "accepted" };
    if (path.endsWith("/status")) {
      status = JSON.parse(String(init?.body)).status;
      return {};
    }
    return { success: true };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("opens the assigned live map and requests a plan only after explicit action", async () => {
  render(<QRTResponderDashboard />);
  await screen.findByRole("region", { name: "SOS map" });
  expect(screen.getByText("LIVE")).toBeTruthy();
  expect(staffRequest).not.toHaveBeenCalledWith(
    "/agnes/rescue-plan",
    expect.anything(),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Open Agnes Rescue Plan" }),
  );
  await screen.findByLabelText(/Send my GPS/);
  fireEvent.click(screen.getByRole("button", { name: "Generate rescue plan" }));
  await screen.findByText("Agnes AI unavailable");
  const request = vi
    .mocked(staffRequest)
    .mock.calls.find(([path]) => path === "/agnes/rescue-plan");
  expect(JSON.parse(String(request?.[1]?.body))).toEqual({
    sosId: "sos-1",
    origin: null,
    routingConsent: false,
    aiConsent: false,
  });
  fireEvent.click(screen.getByRole("button", { name: "Accept plan" }));
  await screen.findByText(/Plan accepted/);
  expect(
    vi
      .mocked(staffRequest)
      .mock.calls.some(([path]) => path.endsWith("/status")),
  ).toBe(false);
});

it("keeps assignment transitions and responder notes in the existing APIs", async () => {
  render(<QRTResponderDashboard />);
  await screen.findByRole("region", { name: "SOS map" });
  fireEvent.change(screen.getByLabelText("Response note"), {
    target: { value: "Gate confirmed with dispatch." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save response note" }));
  await screen.findByText("Response note saved.");
  expect(staffRequest).toHaveBeenCalledWith(
    "/assignments/a-1/notes",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ note: "Gate confirmed with dispatch." }),
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Accept assignment" }));
  await screen.findByRole("button", { name: "Start en route" });
  fireEvent.click(screen.getByRole("button", { name: "Start en route" }));
  await screen.findByRole("button", { name: "Mark arrived" });
  fireEvent.click(screen.getByRole("button", { name: "Mark arrived" }));
  await screen.findByRole("button", { name: "Resolve SOS" });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: "Resolve SOS" }));
  await screen.findByText("No active assignments");
  expect(screen.queryByRole("region", { name: "SOS map" })).toBeNull();
});

it("flags a moved destination and clears the map and planner when assignment access ends", async () => {
  render(<QRTResponderDashboard />);
  await screen.findByRole("region", { name: "SOS map" });
  fireEvent.click(
    screen.getByRole("button", { name: "Open Agnes Rescue Plan" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate rescue plan" }));
  await screen.findByText("Agnes AI unavailable");
  latitude = 12.002;
  await act(async () => {
    vi.mocked(openTrackingSocket).mock.calls[0][0]({
      type: "tracking_changed",
      sosId: "sos-1",
    });
  });
  await screen.findByText(/The person has moved/);
  expect(
    (screen.getByRole("button", { name: "Accept plan" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  ended = true;
  await act(async () => {
    vi.mocked(openTrackingSocket).mock.calls[0][0]({
      type: "tracking_changed",
      sosId: "sos-1",
    });
  });
  await screen.findByText("Assignment access ended");
  expect(screen.queryByRole("region", { name: "SOS map" })).toBeNull();
  expect(screen.queryByText("Agnes AI unavailable")).toBeNull();
});

it("explains denied responder GPS and does not send invented origin coordinates", async () => {
  const watchPosition = vi.fn((_ok, fail) => {
      fail({ code: 1 });
      return 5;
    }),
    clearWatch = vi.fn();
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(navigator), {
      geolocation: { watchPosition, clearWatch },
    }),
  );
  render(<QRTResponderDashboard />);
  await screen.findByRole("region", { name: "SOS map" });
  expect(watchPosition).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Enable responder GPS" }));
  await screen.findByText(/GPS permission denied/);
  fireEvent.click(screen.getByRole("button", { name: "Stop sharing GPS" }));
  await waitFor(() => expect(clearWatch).toHaveBeenCalledWith(5));
  vi.unstubAllGlobals();
});

it("requests routes with real responder GPS only after the routing checkbox is selected", async () => {
  const watchPosition = vi.fn((ok) => {
    ok({ coords: { latitude: 12, longitude: 77, accuracy: 4 } });
    return 6;
  });
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(navigator), {
      geolocation: { watchPosition, clearWatch: vi.fn() },
    }),
  );
  render(<QRTResponderDashboard />);
  await screen.findByRole("region", { name: "SOS map" });
  fireEvent.click(screen.getByRole("button", { name: "Enable responder GPS" }));
  await waitFor(() =>
    expect(staffRequest).toHaveBeenCalledWith(
      "/assignments/position",
      expect.objectContaining({ method: "PUT" }),
    ),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Open Agnes Rescue Plan" }),
  );
  const consent = await screen.findByLabelText(/Send my GPS/);
  fireEvent.click(consent);
  fireEvent.click(screen.getByRole("button", { name: "Generate rescue plan" }));
  await screen.findByText("Agnes AI unavailable");
  const request = vi
    .mocked(staffRequest)
    .mock.calls.find(([path]) => path === "/agnes/rescue-plan");
  expect(JSON.parse(String(request?.[1]?.body))).toEqual({
    sosId: "sos-1",
    origin: { latitude: 12, longitude: 77, accuracy: 4 },
    routingConsent: true,
    aiConsent: false,
  });
});

it("ages the last fix, reconnects WebSockets and retains only authorized last known data", async () => {
  vi.useFakeTimers();
  const fix = {
    sosId: "sos-1",
    name: "Person",
    userId: "person",
    emergencyStatus: "ACTIVE_DISPATCH",
    location: {
      latitude: 12,
      longitude: 77,
      accuracy: 5,
      received_at: new Date().toISOString(),
    },
  };
  vi.mocked(staffRequest).mockResolvedValue(fix);
  const { result } = renderHook(() => useQrtTracking("sos-1"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(result.current.status).toBe("LIVE");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(31000);
  });
  expect(result.current.status).toBe("STALE");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(result.current.status).toBe("OFFLINE");
  act(() => vi.mocked(openTrackingSocket).mock.calls[0][1](false));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(openTrackingSocket).toHaveBeenCalledTimes(2);
  vi.mocked(staffRequest).mockRejectedValue(new Error("Network unavailable"));
  await act(async () => {
    vi.mocked(openTrackingSocket).mock.calls[1][0]({
      type: "tracking_changed",
      sosId: "sos-1",
    });
  });
  expect(result.current.data?.location?.latitude).toBe(12);
  expect(result.current.error).toMatch(/Connection lost/);
  vi.mocked(staffRequest).mockRejectedValue({ status: 404 });
  await act(async () => {
    vi.mocked(openTrackingSocket).mock.calls[1][0]({
      type: "tracking_changed",
      sosId: "sos-1",
    });
  });
  expect(result.current.data).toBeNull();
  expect(result.current.ended).toBe(true);
});
