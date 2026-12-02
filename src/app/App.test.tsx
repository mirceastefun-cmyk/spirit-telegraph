import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "./storage-adapter";
import { useAppStore } from "./store";
import App from "./App";
import en from "@/i18n/en.json";
import ro from "@/i18n/ro.json";

// jsdom here has no usable localStorage; install one before the store module loads.
vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if ((globalThis as { storageBroken?: boolean }).storageBroken)
          throw new Error("full");
        data.set(k, v);
      },
    },
  });
});

beforeEach(() => {
  act(() => {
    useAppStore.setState({
      settings: { ...DEFAULT_SETTINGS },
      persistenceDegraded: false,
    });
  });
});

describe("App shell", () => {
  it("renders the heading and three tabs plus a Settings button", () => {
    render(<App />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Spirit Telegraph" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Spell",
      "Yes/No",
      "Phrases",
    ]);
    expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
  });

  it("activates a tab by click, Enter and Space", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("tab", { name: "Yes/No" }));
    expect(
      screen.getByRole("tab", { name: "Yes/No" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toContain(
      "One signal means YES",
    );

    screen.getByRole("tab", { name: "Phrases" }).focus();
    await user.keyboard("{Enter}");
    expect(
      screen
        .getByRole("tab", { name: "Phrases" })
        .getAttribute("aria-selected"),
    ).toBe("true");

    screen.getByRole("tab", { name: "Spell" }).focus();
    await user.keyboard(" ");
    expect(
      screen.getByRole("tab", { name: "Spell" }).getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("moves focus with Left and Right arrows and wraps", async () => {
    const user = userEvent.setup();
    render(<App />);
    screen.getByRole("tab", { name: "Spell" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Yes/No" }),
    );
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Phrases" }),
    );
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Spell" }),
    );
  });

  it("switches UI language from the store", () => {
    render(<App />);
    act(() => useAppStore.getState().updateSettings({ uiLanguage: "ro" }));
    expect(screen.getByRole("tab", { name: "Da/Nu" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Setări" })).toBeTruthy();
    expect(document.documentElement.lang).toBe("ro");
  });

  it("shows the persistence notice only when degraded", () => {
    render(<App />);
    expect(screen.queryByRole("status")).toBeNull();
    (globalThis as { storageBroken?: boolean }).storageBroken = true;
    act(() => useAppStore.getState().updateSettings({ largeText: true }));
    expect(screen.getByRole("status").textContent).toContain("cannot be saved");
  });

  it("applies theme and large text to the root element", () => {
    render(<App />);
    expect(document.documentElement.getAttribute("data-theme")).toBe("seance");
    act(() =>
      useAppStore
        .getState()
        .updateSettings({ theme: "daylight", largeText: true }),
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe(
      "daylight",
    );
    expect(document.documentElement.getAttribute("data-large-text")).toBe(
      "true",
    );
  });

  it("has the same keys in en.json and ro.json", () => {
    expect(Object.keys(ro).sort()).toEqual(Object.keys(en).sort());
  });

  it("sets a minimum 48x48 px target size in CSS", async () => {
    // Vitest stubs CSS imports, so read the file directly (no @types/node in the app project).
    // @ts-expect-error node:fs has no type declarations here
    const fs = (await import("node:fs")) as {
      readFileSync(p: string, enc: string): string;
    };
    const css = fs.readFileSync("src/app/app.css", "utf8");
    expect(css).toMatch(/\.app-button\s*{[^}]*min-width:\s*48px/);
    expect(css).toMatch(/\.app-button\s*{[^}]*min-height:\s*48px/);
  });
});

describe("Caregiver view keeps the switch live (R6.10)", () => {
  it("keeps focus on the Telegraph_Key; close stays reachable by Tab, Escape and pointer", async () => {
    const user = userEvent.setup();
    render(<App />);
    const key = screen.getByRole("button", { name: en["key.label"] });
    await user.click(screen.getByRole("button", { name: "Caregiver view" }));
    expect(document.activeElement).toBe(key);
    // The Telegraph_Key precedes the screen content in the DOM (speak-fixes R5.10).
    await user.keyboard("{Tab}");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Close caregiver view" }),
    );
    key.focus();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("button", { name: "Close caregiver view" }),
    ).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Caregiver view" }),
    );
    await user.click(screen.getByRole("button", { name: "Caregiver view" }));
    await user.click(
      screen.getByRole("button", { name: "Close caregiver view" }),
    );
    expect(screen.getByRole("button", { name: "Caregiver view" })).toBeTruthy();
  });
});
describe("Calibration flow (speak-fixes R1.13-R1.16, R1.19-R1.22, R1.24)", () => {
  function pressKey(downAt: number, durationMs: number) {
    const key = screen.getByRole("button", { name: en["key.label"] });
    const fire = (type: "keydown" | "keyup", t: number) => {
      const e = new KeyboardEvent(type, {
        key: " ",
        code: "Space",
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(e, "timeStamp", { value: t });
      act(() => {
        key.dispatchEvent(e);
      });
    };
    fire("keydown", downAt);
    fire("keyup", downAt + durationMs);
  }
  // Median is 180; the 5000 ms press would trigger Help if it reached the Long_Hold_Detector.
  const DURATIONS = [120, 5000, 200, 180, 160];
  const pressAll = () => {
    DURATIONS.forEach((d, i) => pressKey(1000 + i * 10000, d));
  };

  it("Spell Calibrate_Button: five presses set the median, announce it and return focus", async () => {
    const user = userEvent.setup();
    render(<App />);
    const opener = screen.getByRole("button", { name: en["calibration.open"] });
    await user.click(opener);
    expect(screen.getByText(en["calibration.instruction"])).toBeTruthy();
    pressAll();
    expect(document.querySelector(".calibration-announcer")?.textContent).toBe(
      "Your dot is 180 ms",
    );
    expect(useAppStore.getState().settings.typingSpeedMs).toBe(180);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const key = screen.getByRole("button", { name: en["key.label"] });
    await waitFor(
      () => expect(screen.queryByText(en["calibration.instruction"])).toBeNull(),
      { timeout: 4000 },
    );
    expect(document.activeElement).toBe(key);
    expect(document.activeElement).not.toBe(opener);
  });

  it('announces "Your dot is N ms" on the fifth press', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole("button", { name: en["calibration.open"] }),
    );
    DURATIONS.slice(0, 4).forEach((d, i) => pressKey(1000 + i * 10000, d));
    expect(document.querySelector(".calibration-announcer")?.textContent).toBe(
      `${en["calibration.progressPrefix"]} 4 / 5`,
    );
    pressKey(100000, 160);
    expect(useAppStore.getState().settings.typingSpeedMs).toBe(180);
  });

  it("presses made during calibration are not decoded into the message", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole("button", { name: en["calibration.open"] }),
    );
    pressAll();
    await new Promise((r) => setTimeout(r, 150));
    expect(document.body.textContent).not.toMatch(/EEEEE|TTTTT/);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Escape leaves the speed unchanged and returns focus to the Telegraph_Key", async () => {
    const user = userEvent.setup();
    render(<App />);
    const opener = screen.getByRole("button", { name: en["calibration.open"] });
    await user.click(opener);
    pressKey(1000, 300);
    await user.keyboard("{Escape}");
    expect(useAppStore.getState().settings.typingSpeedMs).toBe(
      DEFAULT_SETTINGS.typingSpeedMs,
    );
    expect(screen.queryByText(en["calibration.instruction"])).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: en["key.label"] }),
      ),
    );
    expect(document.activeElement).not.toBe(opener);
  });

  it("Cancel leaves the speed unchanged and returns focus to the Telegraph_Key", async () => {
    const user = userEvent.setup();
    render(<App />);
    const opener = screen.getByRole("button", { name: en["calibration.open"] });
    await user.click(opener);
    await user.click(
      screen.getByRole("button", { name: en["calibration.cancel"] }),
    );
    expect(useAppStore.getState().settings.typingSpeedMs).toBe(
      DEFAULT_SETTINGS.typingSpeedMs,
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: en["key.label"] }),
      ),
    );
    expect(document.activeElement).not.toBe(opener);
  });

  it("shows the plain calibration instruction in English and Romanian", () => {
    expect(en["calibration.instruction"]).toBe(
      "Press the key 5 times with short presses, like dots, at a speed that feels comfortable.",
    );
    expect(ro["calibration.instruction"]).toBe(
      "Apas\u0103 cheia de 5 ori, scurt, ca pentru puncte, \u00eentr-un ritm comod.",
    );
  });

  it("works from the Settings panel and focus returns to its Calibrate_Button", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const settings = screen.getByRole("region", { name: en["settings.title"] });
    const opener = within(settings).getByRole("button", {
      name: en["calibration.open"],
    });
    await user.click(opener);
    expect(screen.getByText(en["calibration.instruction"])).toBeTruthy();
    pressAll();
    expect(useAppStore.getState().settings.typingSpeedMs).toBe(180);
    await waitFor(() => expect(document.activeElement).toBe(opener), {
      timeout: 4000,
    });
    expect(within(settings).getByText("180 ms")).toBeTruthy();
  });
});
